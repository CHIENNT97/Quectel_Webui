package main

import (
	"bytes"
	"crypto/tls"
	"encoding/json"
	"io"
	"math"
	"net/http"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"sync"
	"time"
)

// ============================================================================
// Tools APIs: Built-in Zero-Dep Speedtest (Cloudflare), Ring Logs, About Device
// ============================================================================

type LogEntry struct {
	Timestamp string `json:"timestamp"`
	Level     string `json:"level"`
	Component string `json:"component"`
	Pid       string `json:"pid"`
	Message   string `json:"message"`
}

var (
	logMu      sync.RWMutex
	logEntries []LogEntry
	logPid     = strconv.Itoa(os.Getpid())
)

func addLog(level, component, msg string) {
	logMu.Lock()
	defer logMu.Unlock()
	logEntries = append(logEntries, LogEntry{
		Timestamp: time.Now().Format("2006-01-02 15:04:05"),
		Level:     level,
		Component: component,
		Pid:       logPid,
		Message:   msg,
	})
	if len(logEntries) > 600 {
		logEntries = logEntries[len(logEntries)-600:]
	}
}

type SpeedtestState struct {
	mu       sync.RWMutex
	status   string
	phase    string
	progress map[string]any
	result   map[string]any
	errMsg   string
}

type ToolsAPI struct {
	poller *Poller
	st     SpeedtestState
}

func NewToolsAPI(poller *Poller) *ToolsAPI {
	return &ToolsAPI{
		poller: poller,
		st:     SpeedtestState{status: "idle"},
	}
}

func (t *ToolsAPI) HandleSpeedtestCheck(w http.ResponseWriter, r *http.Request) {
	// Always available via built-in Cloudflare Go speedtest engine!
	writeJSON(w, map[string]any{"available": true})
}

func (t *ToolsAPI) HandleSpeedtestServers(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, map[string]any{
		"success": true,
		"servers": []map[string]any{
			{"id": 1, "host": "speed.cloudflare.com", "port": 443, "name": "Cloudflare Edge (Auto)", "location": "Nearest PoP", "country": "Global"},
		},
	})
}

func (t *ToolsAPI) HandleSpeedtestStart(w http.ResponseWriter, r *http.Request) {
	t.st.mu.Lock()
	if t.st.status == "running" {
		t.st.mu.Unlock()
		writeJSON(w, map[string]any{"success": false, "error": "already_running"})
		return
	}
	t.st.status = "running"
	t.st.phase = "initializing"
	t.st.progress = nil
	t.st.result = nil
	t.st.errMsg = ""
	t.st.mu.Unlock()

	go t.runBuiltinSpeedtest()
	writeJSON(w, map[string]any{"success": true})
}

func (t *ToolsAPI) HandleSpeedtestStatus(w http.ResponseWriter, r *http.Request) {
	t.st.mu.RLock()
	defer t.st.mu.RUnlock()
	switch t.st.status {
	case "running":
		writeJSON(w, map[string]any{
			"status":   "running",
			"phase":    t.st.phase,
			"progress": t.st.progress,
		})
	case "complete":
		writeJSON(w, map[string]any{
			"status": "complete",
			"result": t.st.result,
		})
	case "error":
		writeJSON(w, map[string]any{
			"status": "error",
			"error":  t.st.errMsg,
			"detail": t.st.errMsg,
		})
	default:
		writeJSON(w, map[string]any{"status": "idle"})
	}
}

func (t *ToolsAPI) runBuiltinSpeedtest() {
	client := &http.Client{
		Timeout: 20 * time.Second,
		Transport: &http.Transport{
			TLSClientConfig: &tls.Config{InsecureSkipVerify: true},
		},
	}

	fail := func(msg string) {
		t.st.mu.Lock()
		t.st.status = "error"
		t.st.errMsg = msg
		t.st.mu.Unlock()
		addLog("ERROR", "speedtest", msg)
	}

	// Phase 1: Ping (5 probes to Cloudflare Edge)
	t.st.mu.Lock()
	t.st.phase = "ping"
	t.st.mu.Unlock()

	var pings []float64
	for i := 0; i < 5; i++ {
		t0 := time.Now()
		resp, err := client.Get("https://speed.cloudflare.com/__down?bytes=0")
		if err != nil {
			fail("Cannot reach speed.cloudflare.com: " + err.Error())
			return
		}
		_, _ = io.Copy(io.Discard, resp.Body)
		_ = resp.Body.Close()
		ms := float64(time.Since(t0).Microseconds()) / 1000.0
		pings = append(pings, ms)

		t.st.mu.Lock()
		t.st.progress = map[string]any{
			"type": "ping",
			"ping": map[string]any{"latency": ms, "jitter": 0, "progress": float64(i+1) / 5.0},
		}
		t.st.mu.Unlock()
	}

	var pingSum, pingMin, pingMax, jitSum float64
	pingMin = math.MaxFloat64
	for i, p := range pings {
		pingSum += p
		if p < pingMin {
			pingMin = p
		}
		if p > pingMax {
			pingMax = p
		}
		if i > 0 {
			jitSum += math.Abs(p - pings[i-1])
		}
	}
	avgPing := pingSum / float64(len(pings))
	jitter := jitSum / float64(len(pings)-1)

	// Phase 2: Download (25 MB stream, capped at 10s)
	t.st.mu.Lock()
	t.st.phase = "download"
	t.st.mu.Unlock()

	const targetDown = int64(25_000_000)
	resp, err := client.Get("https://speed.cloudflare.com/__down?bytes=25000000")
	if err != nil {
		fail("Download test failed: " + err.Error())
		return
	}
	buf := make([]byte, 64*1024)
	var downBytes int64
	downStart := time.Now()
	lastUpdate := downStart
	for {
		n, rerr := resp.Body.Read(buf)
		if n > 0 {
			downBytes += int64(n)
			elapsed := time.Since(downStart).Seconds()
			if time.Since(lastUpdate) >= 250*time.Millisecond && elapsed > 0 {
				lastUpdate = time.Now()
				bps := float64(downBytes) / elapsed
				prog := math.Min(1.0, float64(downBytes)/float64(targetDown))
				t.st.mu.Lock()
				t.st.progress = map[string]any{
					"type":     "download",
					"download": map[string]any{"bandwidth": bps, "bytes": downBytes, "progress": prog},
				}
				t.st.mu.Unlock()
			}
			if elapsed >= 10.0 {
				break
			}
		}
		if rerr != nil {
			break
		}
	}
	_ = resp.Body.Close()
	downElapsed := math.Max(0.1, time.Since(downStart).Seconds())
	downBps := float64(downBytes) / downElapsed

	// Phase 3: Upload (3 chunks x 2 MB)
	t.st.mu.Lock()
	t.st.phase = "upload"
	t.st.mu.Unlock()

	chunk := bytes.Repeat([]byte("A"), 2_000_000)
	var upBytes int64
	upStart := time.Now()
	for i := 0; i < 3; i++ {
		uResp, uErr := client.Post("https://speed.cloudflare.com/__up", "application/octet-stream", bytes.NewReader(chunk))
		if uErr == nil {
			_, _ = io.Copy(io.Discard, uResp.Body)
			_ = uResp.Body.Close()
			upBytes += int64(len(chunk))
		}
		elapsed := math.Max(0.1, time.Since(upStart).Seconds())
		t.st.mu.Lock()
		t.st.progress = map[string]any{
			"type":   "upload",
			"upload": map[string]any{"bandwidth": float64(upBytes) / elapsed, "bytes": upBytes, "progress": float64(i+1) / 3.0},
		}
		t.st.mu.Unlock()
		if elapsed >= 8.0 {
			break
		}
	}
	upElapsed := math.Max(0.1, time.Since(upStart).Seconds())
	upBps := float64(upBytes) / upElapsed

	snap := t.poller.Snapshot()
	isp := snap.Network.Carrier
	if isp == "" {
		isp = "Cellular 5G/4G"
	}

	t.st.mu.Lock()
	t.st.status = "complete"
	t.st.result = map[string]any{
		"timestamp": time.Now().Format(time.RFC3339),
		"ping": map[string]any{
			"latency": avgPing,
			"jitter":  jitter,
			"low":     pingMin,
			"high":    pingMax,
		},
		"download": map[string]any{
			"bandwidth": downBps,
			"bytes":     downBytes,
			"elapsed":   int64(downElapsed * 1000),
		},
		"upload": map[string]any{
			"bandwidth": upBps,
			"bytes":     upBytes,
			"elapsed":   int64(upElapsed * 1000),
		},
		"isp": isp,
		"server": map[string]any{
			"id":       1,
			"name":     "Cloudflare Edge",
			"location": "Nearest PoP",
			"country":  "Global",
		},
	}
	t.st.mu.Unlock()
	addLog("INFO", "speedtest", "Completed Cloudflare speedtest")
}

// --- System Logs -------------------------------------------------------------

func (t *ToolsAPI) HandleLogs(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPost {
		var body struct {
			Action string `json:"action"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		if body.Action == "clear" {
			logMu.Lock()
			logEntries = nil
			logMu.Unlock()
			addLog("INFO", "system", "Logs cleared")
			writeJSON(w, map[string]any{"success": true})
			return
		}
	}

	linesReq, _ := strconv.Atoi(r.URL.Query().Get("lines"))
	if linesReq <= 0 {
		linesReq = 100
	}
	compFilter := strings.TrimSpace(r.URL.Query().Get("component"))
	searchFilter := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("search")))

	logMu.RLock()
	compsMap := map[string]bool{}
	var filtered []LogEntry
	for _, e := range logEntries {
		compsMap[e.Component] = true
		if compFilter != "" && compFilter != "all" && e.Component != compFilter {
			continue
		}
		if searchFilter != "" && !strings.Contains(strings.ToLower(e.Message+" "+e.Component), searchFilter) {
			continue
		}
		filtered = append(filtered, e)
	}
	totalLines := len(logEntries)
	logMu.RUnlock()

	if len(filtered) > linesReq {
		filtered = filtered[len(filtered)-linesReq:]
	}
	if filtered == nil {
		filtered = []LogEntry{}
	}
	var comps []string
	for c := range compsMap {
		comps = append(comps, c)
	}

	writeJSON(w, map[string]any{
		"success":              true,
		"entries":              filtered,
		"total":                len(filtered),
		"available_components": comps,
		"stats": map[string]any{
			"current_size_kb": totalLines / 8,
			"current_lines":   totalLines,
			"rotated_files":   0,
		},
	})
}

// --- About Device ------------------------------------------------------------

func (t *ToolsAPI) HandleAbout(w http.ResponseWriter, r *http.Request) {
	snap := t.poller.Snapshot()
	host, _ := os.Hostname()
	lanIp, _ := readCurrentLanIP()
	kernelOut, _ := exec.Command("uname", "-r").CombinedOutput()
	kernel := strings.TrimSpace(string(kernelOut))

	writeJSON(w, map[string]any{
		"success": true,
		"device": map[string]any{
			"model":        snap.Device.Model,
			"manufacturer": snap.Device.Manufacturer,
			"firmware":     snap.Device.Firmware,
			"build_date":   snap.Device.BuildDate,
			"imei":         snap.Device.Imei,
		},
		"3gpp_release": map[string]any{
			"lte": "3GPP Rel-15",
			"nr5g": "3GPP Rel-15",
		},
		"network": map[string]any{
			"device_ip":   lanIp,
			"lan_gateway": lanIp,
			"wan_ipv4":    snap.Network.WanIpv4,
			"wan_ipv6":    snap.Network.WanIpv6,
			"public_ipv4": snap.Network.WanIpv4,
			"public_ipv6": snap.Network.WanIpv6,
		},
		"system": map[string]any{
			"hostname":        host,
			"kernel_version":  kernel,
			"openwrt_version": "Quectel Embedded Linux (Standalone qwebui)",
		},
	})
}
