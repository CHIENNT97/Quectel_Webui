package main

import (
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"syscall"
	"time"
)

const defaultUpdateRepo = "CHIENNT97/Quectel_Webui"

type UpdateAPI struct {
	mu           sync.Mutex
	selfOnce     sync.Once
	selfPath     string
	selfSHA256   string
	running      bool
	phase        string // idle, checking, downloading, verifying, installing, restarting, error
	progressPct  int
	downloaded   int64
	totalBytes   int64
	message      string
	errMsg       string
	targetVer    string
	lastChecked  *UpdateCheckInfo
}

type UpdateCheckInfo struct {
	Success         bool   `json:"success"`
	Repo            string `json:"repo"`
	CurrentVersion  string `json:"current_version"`
	CurrentSHA256   string `json:"current_sha256"`
	LatestTag       string `json:"latest_tag"`
	LatestName      string `json:"latest_name"`
	PublishedAt     string `json:"published_at"`
	ReleaseNotes    string `json:"release_notes"`
	AssetSize       int64  `json:"asset_size"`
	DownloadURL     string `json:"download_url"`
	RemoteSHA256    string `json:"remote_sha256"`
	UpdateAvailable bool   `json:"update_available"`
	FreeMB          uint64 `json:"free_mb"`
}

func NewUpdateAPI() *UpdateAPI {
	return &UpdateAPI{phase: "idle"}
}

func (u *UpdateAPI) repo() string {
	if r := strings.TrimSpace(os.Getenv("QWEBUI_REPO")); r != "" {
		return r
	}
	return defaultUpdateRepo
}

func (u *UpdateAPI) ensureSelfInfo() (string, string) {
	u.selfOnce.Do(func() {
		p, err := os.Executable()
		if err != nil {
			p = "/usrdata/qwebui/qwebui"
		}
		if resolved, err := filepath.EvalSymlinks(p); err == nil {
			p = resolved
		}
		u.selfPath = p

		f, err := os.Open(p)
		if err == nil {
			defer f.Close()
			h := sha256.New()
			if _, err := io.Copy(h, f); err == nil {
				u.selfSHA256 = hex.EncodeToString(h.Sum(nil))
			}
		}
	})
	return u.selfPath, u.selfSHA256
}

func freeSpaceMB(dir string) uint64 {
	var st syscall.Statfs_t
	if err := syscall.Statfs(dir, &st); err != nil {
		return 0
	}
	return (st.Bavail * uint64(st.Bsize)) / (1024 * 1024)
}

func (u *UpdateAPI) fetchLatestRelease() (*UpdateCheckInfo, error) {
	repo := u.repo()
	exePath, curSha := u.ensureSelfInfo()

	client := &http.Client{Timeout: 20 * time.Second}
	req, err := http.NewRequest(http.MethodGet, "https://api.github.com/repos/"+repo+"/releases?per_page=1", nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "Quectel-WebUI/"+appVersion)
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("Cache-Control", "no-cache")

	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("không kết nối được GitHub: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("GitHub API trả về HTTP %d", resp.StatusCode)
	}

	var releases []struct {
		TagName     string `json:"tag_name"`
		Name        string `json:"name"`
		PublishedAt string `json:"published_at"`
		Body        string `json:"body"`
		Assets      []struct {
			ID                 int64  `json:"id"`
			Name               string `json:"name"`
			Size               int64  `json:"size"`
			UpdatedAt          string `json:"updated_at"`
			Digest             string `json:"digest"`
			BrowserDownloadURL string `json:"browser_download_url"`
		} `json:"assets"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&releases); err != nil {
		return nil, fmt.Errorf("lỗi đọc phản hồi GitHub: %w", err)
	}
	if len(releases) == 0 {
		return nil, fmt.Errorf("chưa có bản phát hành (Release) nào trên %s", repo)
	}

	rel := releases[0]
	var binURL, shaURL, binUpdated, binDigest string
	var binSize int64
	for _, a := range rel.Assets {
		switch a.Name {
		case "qwebui-armv7":
			binURL = a.BrowserDownloadURL
			if a.ID > 0 && binURL != "" {
				binURL = fmt.Sprintf("%s?v=%d", binURL, a.ID)
			}
			binSize = a.Size
			binUpdated = a.UpdatedAt
			binDigest = strings.TrimSpace(a.Digest)
		case "sha256sum.txt":
			shaURL = a.BrowserDownloadURL
			if a.ID > 0 && shaURL != "" {
				shaURL = fmt.Sprintf("%s?v=%d", shaURL, a.ID)
			}
		}
	}
	if binURL == "" {
		return nil, fmt.Errorf("bản phát hành %s chưa có file qwebui-armv7", rel.TagName)
	}
	publishedAt := binUpdated
	if publishedAt == "" {
		publishedAt = rel.PublishedAt
	}

	remoteSha := ""
	if strings.HasPrefix(strings.ToLower(binDigest), "sha256:") {
		h := strings.ToLower(strings.TrimPrefix(strings.ToLower(binDigest), "sha256:"))
		if len(h) == 64 {
			remoteSha = h
		}
	}
	if remoteSha == "" && shaURL != "" {
		sreq, _ := http.NewRequest(http.MethodGet, shaURL, nil)
		sreq.Header.Set("User-Agent", "Quectel-WebUI/"+appVersion)
		sreq.Header.Set("Cache-Control", "no-cache")
		if sresp, err := client.Do(sreq); err == nil {
			defer sresp.Body.Close()
			if sresp.StatusCode == http.StatusOK {
				raw, _ := io.ReadAll(io.LimitReader(sresp.Body, 4096))
				fields := strings.Fields(string(raw))
				if len(fields) > 0 && len(fields[0]) == 64 {
					remoteSha = strings.ToLower(fields[0])
				}
			}
		}
	}

	avail := false
	if remoteSha != "" && curSha != "" {
		avail = !strings.EqualFold(remoteSha, curSha)
	} else if rel.TagName != "" && rel.TagName != appVersion {
		avail = true
	}

	info := &UpdateCheckInfo{
		Success:         true,
		Repo:            repo,
		CurrentVersion:  appVersion,
		CurrentSHA256:   curSha,
		LatestTag:       rel.TagName,
		LatestName:      rel.Name,
		PublishedAt:     publishedAt,
		ReleaseNotes:    dedupeNotes(rel.Body),
		AssetSize:       binSize,
		DownloadURL:     binURL,
		RemoteSHA256:    remoteSha,
		UpdateAvailable: avail,
		FreeMB:          freeSpaceMB(filepath.Dir(exePath)),
	}

	u.mu.Lock()
	u.lastChecked = info
	u.mu.Unlock()
	return info, nil
}

func (u *UpdateAPI) setProgress(phase string, pct int, dl, total int64, msg, errMsg string) {
	u.mu.Lock()
	u.phase = phase
	u.progressPct = pct
	u.downloaded = dl
	u.totalBytes = total
	u.message = msg
	u.errMsg = errMsg
	if phase == "error" || phase == "idle" {
		u.running = false
	}
	u.mu.Unlock()
}

func (u *UpdateAPI) HandleUpdate(w http.ResponseWriter, r *http.Request) {
	action := r.URL.Query().Get("action")

	if r.Method == http.MethodPost {
		var body struct {
			Action string `json:"action"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		if action == "" {
			action = body.Action
		}
		if action == "reboot_ack" {
			writeJSON(w, map[string]any{"success": true})
			return
		}
		if action == "apply" {
			u.mu.Lock()
			if u.running {
				u.mu.Unlock()
				writeJSON(w, map[string]any{"success": false, "error": "update_already_running"})
				return
			}
			u.running = true
			u.phase = "checking"
			u.progressPct = 5
			u.downloaded = 0
			u.totalBytes = 0
			u.message = "Đang kiểm tra bản phát hành mới nhất..."
			u.errMsg = ""
			u.mu.Unlock()

			go u.runSelfUpdate()
			writeJSON(w, map[string]any{"success": true, "status": "started"})
			return
		}
		writeJSON(w, map[string]any{"success": false, "error": "unknown_action"})
		return
	}

	// GET requests
	switch action {
	case "reboot_ack":
		writeJSON(w, map[string]any{"success": true})
		return
	case "status":
		u.mu.Lock()
		resp := map[string]any{
			"success":          true,
			"running":          u.running,
			"phase":            u.phase,
			"progress_pct":     u.progressPct,
			"downloaded_bytes": u.downloaded,
			"total_bytes":      u.totalBytes,
			"message":          u.message,
			"error":            u.errMsg,
			"target_version":   u.targetVer,
			"current_version":  appVersion,
		}
		u.mu.Unlock()
		writeJSON(w, resp)
		return
	case "info":
		exePath, curSha := u.ensureSelfInfo()
		writeJSON(w, map[string]any{
			"success":         true,
			"repo":            u.repo(),
			"current_version": appVersion,
			"current_sha256":  curSha,
			"free_mb":         freeSpaceMB(filepath.Dir(exePath)),
		})
		return
	default: // "check" or empty
		info, err := u.fetchLatestRelease()
		if err != nil {
			exePath, curSha := u.ensureSelfInfo()
			writeJSON(w, map[string]any{
				"success":         false,
				"error":           "check_failed",
				"detail":          err.Error(),
				"repo":            u.repo(),
				"current_version": appVersion,
				"current_sha256":  curSha,
				"free_mb":         freeSpaceMB(filepath.Dir(exePath)),
			})
			return
		}
		writeJSON(w, info)
	}
}

func (u *UpdateAPI) runSelfUpdate() {
	exePath, _ := u.ensureSelfInfo()
	dir := filepath.Dir(exePath)

	if free := freeSpaceMB(dir); free > 0 && free < 12 {
		u.setProgress("error", 0, 0, 0, "", fmt.Sprintf("Bộ nhớ /usrdata không đủ (%d MB trống, cần ít nhất 12 MB)", free))
		return
	}

	u.setProgress("checking", 5, 0, 0, "Đang lấy thông tin bản phát hành...", "")
	info, err := u.fetchLatestRelease()
	if err != nil {
		u.setProgress("error", 0, 0, 0, "", err.Error())
		return
	}

	u.mu.Lock()
	u.targetVer = info.LatestTag
	u.mu.Unlock()

	tmpPath := exePath + ".new"
	_ = os.Remove(tmpPath)

	u.setProgress("downloading", 10, 0, info.AssetSize, "Đang tải qwebui-armv7 từ GitHub...", "")
	client := &http.Client{Timeout: 5 * time.Minute}
	var resp *http.Response
	for attempt := 0; attempt < 3; attempt++ {
		if attempt > 0 {
			time.Sleep(2500 * time.Millisecond)
		}
		req, rerr := http.NewRequest(http.MethodGet, info.DownloadURL, nil)
		if rerr != nil {
			u.setProgress("error", 0, 0, 0, "", rerr.Error())
			return
		}
		req.Header.Set("User-Agent", "Quectel-WebUI/"+appVersion)
		req.Header.Set("Cache-Control", "no-cache")

		resp, err = client.Do(req)
		if err != nil {
			if attempt == 2 {
				u.setProgress("error", 0, 0, 0, "", "Tải file thất bại: "+err.Error())
				return
			}
			continue
		}
		if resp.StatusCode == http.StatusOK {
			break
		}
		code := resp.StatusCode
		resp.Body.Close()
		resp = nil
		if attempt == 2 || (code != http.StatusNotFound && code < 500) {
			u.setProgress("error", 0, 0, 0, "", fmt.Sprintf("Tải file thất bại (HTTP %d)", code))
			return
		}
	}
	defer resp.Body.Close()

	total := resp.ContentLength
	if total <= 0 {
		total = info.AssetSize
	}

	f, err := os.OpenFile(tmpPath, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0755)
	if err != nil {
		u.setProgress("error", 0, 0, 0, "", "Không thể tạo file tạm: "+err.Error())
		return
	}

	hasher := sha256.New()
	buf := make([]byte, 32*1024)
	var downloaded int64
	lastReport := time.Now()
	for {
		n, rerr := resp.Body.Read(buf)
		if n > 0 {
			if _, werr := f.Write(buf[:n]); werr != nil {
				f.Close()
				_ = os.Remove(tmpPath)
				u.setProgress("error", 0, downloaded, total, "", "Lỗi ghi flash: "+werr.Error())
				return
			}
			_, _ = hasher.Write(buf[:n])
			downloaded += int64(n)
			if time.Since(lastReport) > 200*time.Millisecond {
				pct := 10
				if total > 0 {
					pct = 10 + int((downloaded*75)/total)
					if pct > 85 {
						pct = 85
					}
				}
				u.setProgress("downloading", pct, downloaded, total, "Đang tải bản cập nhật...", "")
				lastReport = time.Now()
			}
		}
		if rerr == io.EOF {
			break
		}
		if rerr != nil {
			f.Close()
			_ = os.Remove(tmpPath)
			u.setProgress("error", 0, downloaded, total, "", "Đứt kết nối khi tải: "+rerr.Error())
			return
		}
	}

	if err := f.Sync(); err != nil {
		f.Close()
		_ = os.Remove(tmpPath)
		u.setProgress("error", 0, downloaded, total, "", "Lỗi sync flash: "+err.Error())
		return
	}
	if err := f.Close(); err != nil {
		_ = os.Remove(tmpPath)
		u.setProgress("error", 0, downloaded, total, "", err.Error())
		return
	}

	// Verify ELF ARMv7 header + SHA-256 + executable smoke test
	u.setProgress("verifying", 88, downloaded, total, "Đang xác thực SHA-256 & kiểm tra file thực thi...", "")

	gotSha := hex.EncodeToString(hasher.Sum(nil))
	if info.RemoteSHA256 != "" && !strings.EqualFold(gotSha, info.RemoteSHA256) {
		_ = os.Remove(tmpPath)
		u.setProgress("error", 0, downloaded, total, "", "Lỗi SHA-256 không khớp! File tải về bị hỏng.")
		return
	}

	if err := verifyArmElf(tmpPath); err != nil {
		_ = os.Remove(tmpPath)
		u.setProgress("error", 0, downloaded, total, "", "File không đúng định dạng ARMv7 Linux: "+err.Error())
		return
	}

	_ = os.Chmod(tmpPath, 0755)
	verOut, err := exec.Command(tmpPath, "--version").CombinedOutput()
	if err != nil {
		_ = os.Remove(tmpPath)
		u.setProgress("error", 0, downloaded, total, "", "Kiểm tra chạy thử bản mới thất bại: "+strings.TrimSpace(string(verOut)))
		return
	}
	newVer := strings.TrimSpace(string(verOut))
	if newVer != "" {
		u.mu.Lock()
		u.targetVer = newVer
		u.mu.Unlock()
	}

	// Atomic replace on Linux (safe even while current binary is running)
	u.setProgress("installing", 95, downloaded, total, "Đang ghi bản mới vào flash...", "")
	if err := os.Rename(tmpPath, exePath); err != nil {
		_ = os.Remove(tmpPath)
		u.setProgress("error", 0, downloaded, total, "", "Không thể thay thế file thực thi: "+err.Error())
		return
	}
	if d, err := os.Open(dir); err == nil {
		_ = d.Sync()
		d.Close()
	}

	addLog("INFO", "update", fmt.Sprintf("Updated qwebui to %s (sha256=%s), restarting service", newVer, gotSha[:12]))
	u.setProgress("restarting", 100, downloaded, total, "Cập nhật thành công! Đang khởi động lại dịch vụ WebUI...", "")

	// Give the browser time to poll "restarting", then exit cleanly so systemd restarts into the new binary
	time.Sleep(1200 * time.Millisecond)
	os.Exit(0)
}

func verifyArmElf(path string) error {
	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer f.Close()
	var hdr [20]byte
	if _, err := io.ReadFull(f, hdr[:]); err != nil {
		return err
	}
	if hdr[0] != 0x7f || hdr[1] != 'E' || hdr[2] != 'L' || hdr[3] != 'F' {
		return fmt.Errorf("không phải file ELF")
	}
	if hdr[4] != 1 { // ELFCLASS32
		return fmt.Errorf("không phải ELF 32-bit")
	}
	machine := binary.LittleEndian.Uint16(hdr[18:20])
	if machine != 40 { // EM_ARM
		return fmt.Errorf("kiến trúc CPU không khớp (machine=%d)", machine)
	}
	return nil
}

func dedupeNotes(raw string) string {
	seen := make(map[string]bool)
	var lines []string
	for _, l := range strings.Split(strings.ReplaceAll(raw, "\r\n", "\n"), "\n") {
		t := strings.TrimSpace(l)
		if t == "" {
			continue
		}
		if seen[t] {
			continue
		}
		seen[t] = true
		lines = append(lines, t)
	}
	return strings.Join(lines, "\n")
}
