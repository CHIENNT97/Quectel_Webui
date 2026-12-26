package main

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/json"
	"encoding/pem"
	"flag"
	"fmt"
	"log"
	"math/big"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"sync"
	"syscall"
	"time"
)

var appVersion = "2.0.1-standalone"

func writeJSON(w http.ResponseWriter, v any) {
	writeJSONStatus(w, http.StatusOK, v)
}

func writeJSONStatus(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

// ensureSelfSignedCert creates an ECDSA P-256 self-signed TLS certificate once in dataDir.
func ensureSelfSignedCert(dataDir string) (certPath, keyPath string, err error) {
	certPath = filepath.Join(dataDir, "cert.pem")
	keyPath = filepath.Join(dataDir, "key.pem")
	if fileNonEmpty(certPath) && fileNonEmpty(keyPath) {
		if _, e := tls.LoadX509KeyPair(certPath, keyPath); e == nil {
			return certPath, keyPath, nil
		}
	}

	if err := os.MkdirAll(dataDir, 0700); err != nil {
		return "", "", err
	}

	priv, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return "", "", err
	}

	serial, _ := rand.Int(rand.Reader, new(big.Int).Lsh(big.NewInt(1), 62))
	lanIp, _ := readCurrentLanIP()
	ips := []net.IP{net.ParseIP("127.0.0.1"), net.ParseIP("192.168.225.1")}
	if parsed := net.ParseIP(lanIp); parsed != nil {
		ips = append(ips, parsed)
	}

	tmpl := x509.Certificate{
		SerialNumber: serial,
		Subject: pkix.Name{
			CommonName:   "Quectel WebUI 5G",
			Organization: []string{"Quectel WebUI"},
		},
		NotBefore:             time.Now().Add(-24 * time.Hour),
		NotAfter:              time.Now().Add(10 * 365 * 24 * time.Hour),
		KeyUsage:              x509.KeyUsageKeyEncipherment | x509.KeyUsageDigitalSignature,
		ExtKeyUsage:           []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
		BasicConstraintsValid: true,
		IPAddresses:           ips,
		DNSNames:              []string{"localhost", "quectel.local"},
	}

	derBytes, err := x509.CreateCertificate(rand.Reader, &tmpl, &tmpl, &priv.PublicKey, priv)
	if err != nil {
		return "", "", err
	}
	keyBytes, err := x509.MarshalECPrivateKey(priv)
	if err != nil {
		return "", "", err
	}

	certOut := pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: derBytes})
	keyOut := pem.EncodeToMemory(&pem.Block{Type: "EC PRIVATE KEY", Bytes: keyBytes})

	if err := writeFileDurable(certPath, certOut, 0644); err != nil {
		return "", "", err
	}
	if err := writeFileDurable(keyPath, keyOut, 0600); err != nil {
		return "", "", err
	}
	return certPath, keyPath, nil
}

type ServerManager struct {
	mu       sync.Mutex
	handler  http.Handler
	certPath string
	keyPath  string
	httpSrv  *http.Server
	httpsSrv *http.Server
}

func (sm *ServerManager) Start(httpPort, httpsPort int) {
	sm.mu.Lock()
	defer sm.mu.Unlock()
	sm.stopLocked()
	go ensureWanBlock(httpPort, httpsPort)

	// HTTP listener redirects to HTTPS (or serves directly if HTTPS disabled)
	redirectHandler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		host := r.Host
		if h, _, err := net.SplitHostPort(host); err == nil {
			host = h
		}
		target := fmt.Sprintf("https://%s", host)
		if httpsPort != 443 {
			target = fmt.Sprintf("https://%s:%d", host, httpsPort)
		}
		target += r.URL.RequestURI()
		http.Redirect(w, r, target, http.StatusMovedPermanently)
	})

	sm.httpSrv = &http.Server{
		Addr:              fmt.Sprintf(":%d", httpPort),
		Handler:           redirectHandler,
		ReadHeaderTimeout: 10 * time.Second,
	}
	go func(srv *http.Server, p int) {
		addLog("INFO", "http", fmt.Sprintf("HTTP redirect listening on :%d -> :%d", p, httpsPort))
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Printf("HTTP listen :%d error: %v", p, err)
		}
	}(sm.httpSrv, httpPort)

	cert, err := tls.LoadX509KeyPair(sm.certPath, sm.keyPath)
	if err != nil {
		log.Printf("TLS load error: %v (falling back to HTTP only)", err)
		sm.httpSrv.Handler = sm.handler
		return
	}

	sm.httpsSrv = &http.Server{
		Addr:              fmt.Sprintf(":%d", httpsPort),
		Handler:           sm.handler,
		ReadHeaderTimeout: 10 * time.Second,
		TLSConfig: &tls.Config{
			MinVersion:   tls.VersionTLS12,
			Certificates: []tls.Certificate{cert},
		},
	}
	go func(srv *http.Server, p int) {
		addLog("INFO", "https", fmt.Sprintf("HTTPS server listening on :%d", p))
		if err := srv.ListenAndServeTLS("", ""); err != nil && err != http.ErrServerClosed {
			log.Printf("HTTPS listen :%d error: %v", p, err)
		}
	}(sm.httpsSrv, httpsPort)
}

func (sm *ServerManager) stopLocked() {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	if sm.httpSrv != nil {
		_ = sm.httpSrv.Shutdown(ctx)
		sm.httpSrv = nil
	}
	if sm.httpsSrv != nil {
		_ = sm.httpsSrv.Shutdown(ctx)
		sm.httpsSrv = nil
	}
}

func applyBootPersistence(store *ConfigStore, at *ATBroker) {
	cfg := store.Get()
	if cfg.TtlEnabled && (cfg.TtlValue > 0 || cfg.HlValue > 0) {
		_ = ApplyTtlRules(cfg.TtlValue, cfg.HlValue)
		addLog("INFO", "boot", fmt.Sprintf("Restored TTL=%d HL=%d", cfg.TtlValue, cfg.HlValue))
	}
	if cfg.MtuEnabled && cfg.MtuValue >= 576 {
		_ = ApplyMtu(cfg.MtuValue)
	}
	if cfg.TowerPersist {
		if len(cfg.TowerLteCells) > 0 {
			var parts []string
			for _, c := range cfg.TowerLteCells {
				parts = append(parts, fmt.Sprintf("%d,%d", c.Earfcn, c.Pci))
			}
			_, _ = at.Send(fmt.Sprintf(`AT+QNWLOCK="common/4g",%d,%s`, len(cfg.TowerLteCells), strings.Join(parts, ",")), 10*time.Second)
			addLog("INFO", "boot", "Restored persisted LTE tower lock")
		}
		if cfg.TowerNrCell != nil {
			c := cfg.TowerNrCell
			_, _ = at.Send(fmt.Sprintf(`AT+QNWLOCK="common/5g",%d,%d,%d,%d`, c.Pci, c.Arfcn, c.Scs, c.Band), 10*time.Second)
			addLog("INFO", "boot", "Restored persisted NR-SA tower lock")
		}
	}
}

func main() {
	dataDir := flag.String("data", "/usrdata/qwebui", "Persistent config/certificate directory")
	showVer := flag.Bool("version", false, "Print version and exit")
	resetPwd := flag.Bool("reset-password", false, "Reset admin web password and exit")
	atTest := flag.String("at-test", "", "Send a single AT command and print raw response")
	flag.Parse()

	if *showVer {
		fmt.Println(appVersion)
		return
	}
	if *atTest != "" {
		b := NewATBroker()
		out, err := b.Send(*atTest, 5*time.Second)
		if err != nil {
			fmt.Fprintf(os.Stderr, "AT ERROR: %v\nOUT: %s\n", err, out)
			os.Exit(1)
		}
		fmt.Println(out)
		return
	}

	store := NewConfigStore(*dataDir)

	if *resetPwd {
		if err := store.Update(func(c *AppConfig) {
			c.PasswordSalt = ""
			c.PasswordHash = ""
		}); err != nil {
			log.Fatalf("Failed to reset password: %v", err)
		}
		fmt.Println("Password cleared. Open WebUI to set a new admin password.")
		return
	}

	addLog("INFO", "system", "Starting Quectel WebUI Standalone "+appVersion)

	certPath, keyPath, err := ensureSelfSignedCert(*dataDir)
	if err != nil {
		log.Fatalf("TLS cert init failed: %v", err)
	}

	at := NewATBroker()
	poller := NewPoller(at)
	auth := NewAuthManager(store)
	modemApi := NewModemAPI(at, poller, store)
	smsApi := NewSmsAPI(at, *dataDir)
	toolsApi := NewToolsAPI(poller)
	updateApi := NewUpdateAPI()

	var srvMgr *ServerManager
	netApi := NewNetworkAPI(store, func(hp, hsp int) {
		if srvMgr != nil {
			srvMgr.Start(hp, hsp)
		}
	})

	mux := http.NewServeMux()

	// Public & Auth routes
	mux.HandleFunc("/cgi-bin/quecmanager/public/overview.sh", modemApi.HandlePublicOverview)
	mux.HandleFunc("/cgi-bin/quecmanager/public/hostname.sh", modemApi.HandlePublicHostname)
	mux.HandleFunc("/cgi-bin/quecmanager/auth/check.sh", auth.HandleCheck)
	mux.HandleFunc("/cgi-bin/quecmanager/auth/login.sh", auth.HandleLogin)
	mux.HandleFunc("/cgi-bin/quecmanager/auth/logout.sh", auth.HandleLogout)
	mux.HandleFunc("/cgi-bin/quecmanager/auth/password.sh", auth.RequireAuth(auth.HandlePasswordChange))
	mux.HandleFunc("/cgi-bin/quecmanager/auth/ssh_password.sh", auth.RequireAuth(auth.HandleSshPasswordChange))

	// Telemetry routes
	mux.HandleFunc("/cgi-bin/quecmanager/at_cmd/fetch_data.sh", auth.RequireAuth(modemApi.HandleFetchData))
	mux.HandleFunc("/cgi-bin/quecmanager/at_cmd/fetch_signal_history.sh", auth.RequireAuth(modemApi.HandleSignalHistory))
	mux.HandleFunc("/cgi-bin/quecmanager/at_cmd/fetch_events.sh", auth.RequireAuth(modemApi.HandleEvents))

	// Band & Tower Locking
	mux.HandleFunc("/cgi-bin/quecmanager/bands/current.sh", auth.RequireAuth(modemApi.HandleBandsCurrent))
	mux.HandleFunc("/cgi-bin/quecmanager/bands/lock.sh", auth.RequireAuth(modemApi.HandleBandsLock))
	mux.HandleFunc("/cgi-bin/quecmanager/bands/failover_toggle.sh", auth.RequireAuth(modemApi.HandleBandsFailoverToggle))
	mux.HandleFunc("/cgi-bin/quecmanager/bands/failover_status.sh", auth.RequireAuth(modemApi.HandleBandsFailoverStatus))
	mux.HandleFunc("/cgi-bin/quecmanager/tower/status.sh", auth.RequireAuth(modemApi.HandleTowerStatus))
	mux.HandleFunc("/cgi-bin/quecmanager/tower/lock.sh", auth.RequireAuth(modemApi.HandleTowerLock))
	mux.HandleFunc("/cgi-bin/quecmanager/tower/settings.sh", auth.RequireAuth(modemApi.HandleTowerSettings))

	// Cell & Neighbour Scanners
	mux.HandleFunc("/cgi-bin/quecmanager/at_cmd/cell_scan_start.sh", auth.RequireAuth(modemApi.HandleCellScanStart))
	mux.HandleFunc("/cgi-bin/quecmanager/at_cmd/cell_scan_status.sh", auth.RequireAuth(modemApi.HandleCellScanStatus))
	mux.HandleFunc("/cgi-bin/quecmanager/at_cmd/neighbour_scan_start.sh", auth.RequireAuth(modemApi.HandleNeighbourScanStart))
	mux.HandleFunc("/cgi-bin/quecmanager/at_cmd/neighbour_scan_status.sh", auth.RequireAuth(modemApi.HandleNeighbourScanStatus))

	// Cellular, APN, IMEI, SMS, Reboot, AT
	mux.HandleFunc("/cgi-bin/quecmanager/cellular/settings.sh", auth.RequireAuth(modemApi.HandleCellularSettings))
	mux.HandleFunc("/cgi-bin/quecmanager/cellular/apn.sh", auth.RequireAuth(modemApi.HandleApn))
	mux.HandleFunc("/cgi-bin/quecmanager/cellular/imei.sh", auth.RequireAuth(modemApi.HandleImei))
	mux.HandleFunc("/cgi-bin/quecmanager/cellular/sms.sh", auth.RequireAuth(smsApi.HandleSms))
	mux.HandleFunc("/cgi-bin/quecmanager/system/reboot.sh", auth.RequireAuth(modemApi.HandleRebootOrReconnect))
	mux.HandleFunc("/cgi-bin/quecmanager/at_cmd/send_command.sh", auth.RequireAuth(modemApi.HandleAtCommand))

	// Local Network, LAN IP, Web Port
	mux.HandleFunc("/cgi-bin/quecmanager/network/lan_config.sh", auth.RequireAuth(netApi.HandleLanConfig))
	mux.HandleFunc("/cgi-bin/quecmanager/system/update.sh", auth.RequireAuth(updateApi.HandleUpdate))
	mux.HandleFunc("/cgi-bin/quecmanager/system/web_port.sh", auth.RequireAuth(netApi.HandleWebPort))
	mux.HandleFunc("/cgi-bin/quecmanager/network/ethernet.sh", auth.RequireAuth(netApi.HandleEthernet))
	mux.HandleFunc("/cgi-bin/quecmanager/network/lan_devices.sh", auth.RequireAuth(netApi.HandleLanDevices))
	mux.HandleFunc("/cgi-bin/quecmanager/network/ttl.sh", auth.RequireAuth(netApi.HandleTtl))
	mux.HandleFunc("/cgi-bin/quecmanager/network/mtu.sh", auth.RequireAuth(netApi.HandleMtu))
	mux.HandleFunc("/cgi-bin/quecmanager/network/custom_dns.sh", auth.RequireAuth(netApi.HandleCustomDns))

	// Tools: Speedtest, Logs, About
	mux.HandleFunc("/cgi-bin/quecmanager/at_cmd/speedtest_check.sh", auth.RequireAuth(toolsApi.HandleSpeedtestCheck))
	mux.HandleFunc("/cgi-bin/quecmanager/at_cmd/speedtest_servers.sh", auth.RequireAuth(toolsApi.HandleSpeedtestServers))
	mux.HandleFunc("/cgi-bin/quecmanager/at_cmd/speedtest_start.sh", auth.RequireAuth(toolsApi.HandleSpeedtestStart))
	mux.HandleFunc("/cgi-bin/quecmanager/at_cmd/speedtest_status.sh", auth.RequireAuth(toolsApi.HandleSpeedtestStatus))
	mux.HandleFunc("/cgi-bin/quecmanager/system/logs.sh", auth.RequireAuth(toolsApi.HandleLogs))
	mux.HandleFunc("/cgi-bin/quecmanager/device/about.sh", auth.RequireAuth(toolsApi.HandleAbout))

	// Embedded React WebUI SPA
	mux.Handle("/", newStaticHandler())

	srvMgr = &ServerManager{
		handler:  mux,
		certPath: certPath,
		keyPath:  keyPath,
	}

	cfg := store.Get()
	srvMgr.Start(cfg.HttpPort, cfg.HttpsPort)
	poller.Start()
	go func() {
		time.Sleep(4 * time.Second)
		applyBootPersistence(store, at)

		// Periodically re-verify TTL/HL mangle rules in case QCMAP/interface resets flush them
		ticker := time.NewTicker(30 * time.Second)
		defer ticker.Stop()
		for range ticker.C {
			c := store.Get()
			if c.TtlEnabled && (c.TtlValue > 0 || c.HlValue > 0) {
				EnsureTtlRules(c.TtlValue, c.HlValue)
			}
		}
	}()

	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
	<-sigCh

	addLog("INFO", "system", "Shutting down Quectel WebUI")
	srvMgr.mu.Lock()
	srvMgr.stopLocked()
	srvMgr.mu.Unlock()
}
