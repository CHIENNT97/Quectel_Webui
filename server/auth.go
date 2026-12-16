package main

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"
	"unicode"
)

const (
	sessionCookieName = "qm_session"
	indicatorCookie   = "qm_logged_in"
	maxFailedAttempts = 5
	lockoutDuration   = 60 * time.Second
	sessionTTL        = 24 * time.Hour
)

type AppConfig struct {
	PasswordSalt    string       `json:"password_salt"`
	PasswordHash    string       `json:"password_hash"`
	HttpPort        int          `json:"http_port"`
	HttpsPort       int          `json:"https_port"`
	BandFailover    bool         `json:"band_failover"`
	TowerPersist    bool         `json:"tower_persist"`
	TowerPersistLte bool         `json:"tower_persist_lte"`
	TowerPersistNr  bool         `json:"tower_persist_nr"`
	TowerLteCells   []LteCellCfg `json:"tower_lte_cells,omitempty"`
	TowerNrCell     *NrCellCfg   `json:"tower_nr_cell,omitempty"`
	TowerFailover   bool         `json:"tower_failover"`
	TowerThreshold  int          `json:"tower_threshold"`
	TtlEnabled      bool         `json:"ttl_enabled"`
	TtlValue        int          `json:"ttl_value"`
	HlValue         int          `json:"hl_value"`
	MtuEnabled      bool         `json:"mtu_enabled"`
	MtuValue        int          `json:"mtu_value"`
	DnsEnabled      bool         `json:"dns_enabled"`
	DnsIgnoreCarr   bool         `json:"dns_ignore_carrier"`
	DnsServers      []string     `json:"dns_servers,omitempty"`
	BackupImeiOn    bool         `json:"backup_imei_enabled"`
	BackupImei      string       `json:"backup_imei,omitempty"`
	CustomApnOn     bool         `json:"custom_apn_enabled"`
	CustomApn       string       `json:"custom_apn,omitempty"`
	CustomApnPdp    string       `json:"custom_apn_pdp,omitempty"`
	CustomApnCid    int          `json:"custom_apn_cid,omitempty"`
}

type LteCellCfg struct {
	Earfcn int `json:"earfcn"`
	Pci    int `json:"pci"`
}

type NrCellCfg struct {
	Pci   int `json:"pci"`
	Arfcn int `json:"arfcn"`
	Scs   int `json:"scs"`
	Band  int `json:"band"`
}

type ConfigStore struct {
	mu   sync.RWMutex
	path string
	cfg  AppConfig
}

func NewConfigStore(dataDir string) *ConfigStore {
	s := &ConfigStore{
		path: filepath.Join(dataDir, "config.json"),
		cfg: AppConfig{
			HttpPort:       80,
			HttpsPort:      443,
			TowerThreshold: -115,
			MtuValue:       1500,
			CustomApnPdp:   "IPV4V6",
			CustomApnCid:   1,
		},
	}
	s.Load()
	return s
}

func (s *ConfigStore) Load() {
	s.mu.Lock()
	defer s.mu.Unlock()
	b, err := os.ReadFile(s.path)
	if err != nil {
		return
	}
	var loaded AppConfig
	if err := json.Unmarshal(b, &loaded); err == nil {
		if loaded.HttpPort <= 0 {
			loaded.HttpPort = 80
		}
		if loaded.HttpsPort <= 0 {
			loaded.HttpsPort = 443
		}
		if loaded.TowerThreshold == 0 {
			loaded.TowerThreshold = -115
		}
		if loaded.MtuValue == 0 {
			loaded.MtuValue = 1500
		}
		s.cfg = loaded
	}
}

func (s *ConfigStore) Get() AppConfig {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.cfg
}

func (s *ConfigStore) Update(fn func(*AppConfig)) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	fn(&s.cfg)
	if err := os.MkdirAll(filepath.Dir(s.path), 0700); err != nil {
		return err
	}
	b, err := json.MarshalIndent(s.cfg, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.path + ".tmp"
	if err := os.WriteFile(tmp, b, 0600); err != nil {
		return err
	}
	return os.Rename(tmp, s.path)
}

// --- Password Hashing (iterated salted SHA-256, zero external deps) ----------
func randomHex(nBytes int) string {
	b := make([]byte, nBytes)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func hashPassword(salt, password string) string {
	// 50,000 rounds of SHA-256 — strong against brute force, fast (<25ms) on ARMv7
	sum := sha256.Sum256([]byte(salt + ":" + password))
	for i := 0; i < 50000; i++ {
		sum = sha256.Sum256(sum[:])
	}
	return hex.EncodeToString(sum[:])
}

func isStrongPassword(p string) bool {
	if len(p) < 6 {
		return false
	}
	var up, lo, dig bool
	for _, r := range p {
		switch {
		case unicode.IsUpper(r):
			up = true
		case unicode.IsLower(r):
			lo = true
		case unicode.IsDigit(r):
			dig = true
		}
	}
	return up && lo && dig
}

// --- Session & Rate Limit Manager --------------------------------------------
type AuthManager struct {
	mu           sync.Mutex
	store        *ConfigStore
	sessions     map[string]time.Time
	failedCount  int
	lockedUntil  time.Time
}

func NewAuthManager(store *ConfigStore) *AuthManager {
	return &AuthManager{
		store:    store,
		sessions: make(map[string]time.Time),
	}
}

func (a *AuthManager) IsSetupRequired() bool {
	cfg := a.store.Get()
	return cfg.PasswordHash == ""
}

func (a *AuthManager) CheckRequest(r *http.Request) bool {
	c, err := r.Cookie(sessionCookieName)
	if err != nil || c.Value == "" {
		return false
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	exp, ok := a.sessions[c.Value]
	if !ok || time.Now().After(exp) {
		delete(a.sessions, c.Value)
		return false
	}
	// Sliding expiration
	a.sessions[c.Value] = time.Now().Add(sessionTTL)
	return true
}

func (a *AuthManager) createSession(w http.ResponseWriter, r *http.Request) {
	tok := randomHex(24)
	a.mu.Lock()
	a.sessions[tok] = time.Now().Add(sessionTTL)
	a.mu.Unlock()

	secure := r.TLS != nil
	http.SetCookie(w, &http.Cookie{
		Name:     sessionCookieName,
		Value:    tok,
		Path:     "/",
		HttpOnly: true,
		Secure:   secure,
		SameSite: http.SameSiteLaxMode,
		MaxAge:   int(sessionTTL.Seconds()),
	})
	http.SetCookie(w, &http.Cookie{
		Name:     indicatorCookie,
		Value:    "1",
		Path:     "/",
		HttpOnly: false,
		Secure:   secure,
		SameSite: http.SameSiteLaxMode,
		MaxAge:   int(sessionTTL.Seconds()),
	})
}

func (a *AuthManager) destroyAllSessions(w http.ResponseWriter) {
	a.mu.Lock()
	a.sessions = make(map[string]time.Time)
	a.mu.Unlock()

	for _, name := range []string{sessionCookieName, indicatorCookie} {
		http.SetCookie(w, &http.Cookie{
			Name:     name,
			Value:    "",
			Path:     "/",
			MaxAge:   -1,
			SameSite: http.SameSiteLaxMode,
		})
	}
}

func (a *AuthManager) rateStatusLocked() (limited bool, retryAfter int, remaining int) {
	now := time.Now()
	if now.Before(a.lockedUntil) {
		return true, int(time.Until(a.lockedUntil).Seconds()) + 1, 0
	}
	if a.failedCount >= maxFailedAttempts {
		a.failedCount = 0
	}
	return false, 0, maxFailedAttempts - a.failedCount
}

func (a *AuthManager) recordFailureLocked() (limited bool, retryAfter int, remaining int) {
	a.failedCount++
	if a.failedCount >= maxFailedAttempts {
		a.lockedUntil = time.Now().Add(lockoutDuration)
		return true, int(lockoutDuration.Seconds()), 0
	}
	return false, 0, maxFailedAttempts - a.failedCount
}

func (a *AuthManager) verifyPassword(pwd string) bool {
	cfg := a.store.Get()
	if cfg.PasswordHash == "" {
		return false
	}
	got := hashPassword(cfg.PasswordSalt, pwd)
	return subtle.ConstantTimeCompare([]byte(got), []byte(cfg.PasswordHash)) == 1
}

// --- HTTP Handlers -----------------------------------------------------------
func (a *AuthManager) RequireAuth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !a.CheckRequest(r) {
			writeJSONStatus(w, http.StatusUnauthorized, map[string]any{
				"success": false,
				"error":   "unauthorized",
			})
			return
		}
		next(w, r)
	}
}

func (a *AuthManager) HandleCheck(w http.ResponseWriter, r *http.Request) {
	a.mu.Lock()
	limited, retry, remaining := a.rateStatusLocked()
	a.mu.Unlock()

	writeJSON(w, map[string]any{
		"authenticated":      a.CheckRequest(r),
		"setup_required":     a.IsSetupRequired(),
		"rate_limited":       limited,
		"retry_after":        retry,
		"attempts_remaining": remaining,
	})
}

func (a *AuthManager) HandleLogin(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Password      string `json:"password"`
		Confirm       string `json:"confirm"`
		EnforceStrong *bool  `json:"enforce_strong"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, map[string]any{"success": false, "error": "invalid_json"})
		return
	}

	// First-time onboarding setup when no password has been set yet
	if a.IsSetupRequired() {
		if body.Confirm == "" {
			writeJSON(w, map[string]any{
				"success": false,
				"error":   "setup_required",
				"detail":  "Initial admin password setup is required",
			})
			return
		}
		if body.Password != body.Confirm {
			writeJSON(w, map[string]any{"success": false, "error": "password_mismatch", "detail": "Passwords do not match"})
			return
		}
		enforce := body.EnforceStrong == nil || *body.EnforceStrong
		if len(body.Password) < 6 || (enforce && !isStrongPassword(body.Password)) {
			writeJSON(w, map[string]any{"success": false, "error": "password_weak", "detail": "Password must be at least 6 chars"})
			return
		}
		salt := randomHex(16)
		hash := hashPassword(salt, body.Password)
		if err := a.store.Update(func(c *AppConfig) {
			c.PasswordSalt = salt
			c.PasswordHash = hash
		}); err != nil {
			writeJSON(w, map[string]any{"success": false, "error": "save_failed", "detail": err.Error()})
			return
		}
		a.createSession(w, r)
		addLog("INFO", "auth", "Initial admin password configured")
		writeJSON(w, map[string]any{"success": true})
		return
	}

	a.mu.Lock()
	limited, retry, _ := a.rateStatusLocked()
	a.mu.Unlock()
	if limited {
		writeJSON(w, map[string]any{
			"success":     false,
			"error":       "rate_limited",
			"retry_after": retry,
		})
		return
	}

	if !a.verifyPassword(body.Password) {
		a.mu.Lock()
		lim, ret, rem := a.recordFailureLocked()
		a.mu.Unlock()
		if lim {
			writeJSON(w, map[string]any{"success": false, "error": "rate_limited", "retry_after": ret})
		} else {
			writeJSON(w, map[string]any{"success": false, "error": "invalid_password", "attempts_remaining": rem})
		}
		return
	}

	a.mu.Lock()
	a.failedCount = 0
	a.lockedUntil = time.Time{}
	a.mu.Unlock()

	a.createSession(w, r)
	addLog("INFO", "auth", "Admin login successful")
	writeJSON(w, map[string]any{"success": true})
}

func (a *AuthManager) HandleLogout(w http.ResponseWriter, r *http.Request) {
	if c, err := r.Cookie(sessionCookieName); err == nil {
		a.mu.Lock()
		delete(a.sessions, c.Value)
		a.mu.Unlock()
	}
	for _, name := range []string{sessionCookieName, indicatorCookie} {
		http.SetCookie(w, &http.Cookie{
			Name:     name,
			Value:    "",
			Path:     "/",
			MaxAge:   -1,
			SameSite: http.SameSiteLaxMode,
		})
	}
	writeJSON(w, map[string]any{"success": true})
}

func (a *AuthManager) HandlePasswordChange(w http.ResponseWriter, r *http.Request) {
	var body struct {
		CurrentPassword string `json:"current_password"`
		NewPassword     string `json:"new_password"`
		EnforceStrong   *bool  `json:"enforce_strong"`
		VerifyOnly      bool   `json:"verify_only"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, map[string]any{"success": false, "error": "invalid_json"})
		return
	}

	a.mu.Lock()
	limited, retry, _ := a.rateStatusLocked()
	a.mu.Unlock()
	if limited {
		writeJSON(w, map[string]any{"success": false, "error": "rate_limited", "retry_after": retry})
		return
	}

	if !a.verifyPassword(body.CurrentPassword) {
		a.mu.Lock()
		lim, ret, rem := a.recordFailureLocked()
		a.mu.Unlock()
		if lim {
			writeJSON(w, map[string]any{"success": false, "error": "rate_limited", "retry_after": ret})
		} else {
			writeJSON(w, map[string]any{"success": false, "error": "invalid_password", "attempts_remaining": rem})
		}
		return
	}

	if body.VerifyOnly {
		writeJSON(w, map[string]any{"success": true})
		return
	}

	enforce := body.EnforceStrong == nil || *body.EnforceStrong
	if len(body.NewPassword) < 6 || (enforce && !isStrongPassword(body.NewPassword)) {
		writeJSON(w, map[string]any{
			"success": false,
			"error":   "password_weak",
			"detail":  "New password must be at least 6 characters",
		})
		return
	}

	salt := randomHex(16)
	hash := hashPassword(salt, body.NewPassword)
	if err := a.store.Update(func(c *AppConfig) {
		c.PasswordSalt = salt
		c.PasswordHash = hash
	}); err != nil {
		writeJSON(w, map[string]any{"success": false, "error": "save_failed", "detail": err.Error()})
		return
	}

	a.destroyAllSessions(w)
	addLog("INFO", "auth", "Web admin password updated")
	writeJSON(w, map[string]any{"success": true})
}

func (a *AuthManager) HandleSshPasswordChange(w http.ResponseWriter, r *http.Request) {
	var body struct {
		CurrentPassword string `json:"current_password"`
		NewPassword     string `json:"new_password"`
		EnforceStrong   *bool  `json:"enforce_strong"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, map[string]any{"success": false, "error": "invalid_json"})
		return
	}
	if !a.verifyPassword(body.CurrentPassword) {
		writeJSON(w, map[string]any{"success": false, "error": "invalid_password"})
		return
	}
	enforce := body.EnforceStrong == nil || *body.EnforceStrong
	if len(body.NewPassword) < 6 || (enforce && !isStrongPassword(body.NewPassword)) {
		writeJSON(w, map[string]any{"success": false, "error": "password_weak"})
		return
	}

	// Update Linux root password via chpasswd or busybox passwd
	var cmd *exec.Cmd
	if _, err := exec.LookPath("chpasswd"); err == nil {
		cmd = exec.Command("chpasswd")
		cmd.Stdin = strings.NewReader("root:" + body.NewPassword + "\n")
	} else {
		cmd = exec.Command("passwd", "root")
		cmd.Stdin = strings.NewReader(body.NewPassword + "\n" + body.NewPassword + "\n")
	}
	if out, err := cmd.CombinedOutput(); err != nil {
		writeJSON(w, map[string]any{"success": false, "error": "ssh_password_failed", "detail": strings.TrimSpace(string(out))})
		return
	}
	addLog("INFO", "auth", "SSH root password updated")
	writeJSON(w, map[string]any{"success": true})
}
