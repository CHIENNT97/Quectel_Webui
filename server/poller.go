package main

import (
	"fmt"
	"math"
	"os"
	"os/exec"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

// ============================================================================
// Live Modem Telemetry Poller, Signal History, Ping Worker & Event Detector
// ============================================================================

type CarrierComponent struct {
	Type         string `json:"type"`
	Technology   string `json:"technology"`
	Band         string `json:"band"`
	Earfcn       *int   `json:"earfcn"`
	BandwidthMhz int    `json:"bandwidth_mhz"`
	Pci          *int   `json:"pci"`
	Rsrp         *int   `json:"rsrp"`
	Rsrq         *int   `json:"rsrq"`
	Rssi         *int   `json:"rssi"`
	Sinr         *int   `json:"sinr"`
}

type SignalHistoryEntry struct {
	Ts      int64  `json:"ts"`
	LteRsrp []*int `json:"lte_rsrp"`
	LteRsrq []*int `json:"lte_rsrq"`
	LteSinr []*int `json:"lte_sinr"`
	NrRsrp  []*int `json:"nr_rsrp"`
	NrRsrq  []*int `json:"nr_rsrq"`
	NrSinr  []*int `json:"nr_sinr"`
}

type NetworkEvent struct {
	Timestamp int64  `json:"timestamp"`
	Type      string `json:"type"`
	Message   string `json:"message"`
	Severity  string `json:"severity"`
}

type ModemSnapshot struct {
	Timestamp          int64              `json:"timestamp"`
	SystemState        string             `json:"system_state"`
	ModemReachable     bool               `json:"modem_reachable"`
	LastSuccessfulPoll int64              `json:"last_successful_poll"`
	Errors             []string           `json:"errors"`
	Network            NetworkBlock       `json:"network"`
	Lte                LteBlock           `json:"lte"`
	Nr                 NrBlock            `json:"nr"`
	Device             DeviceBlock        `json:"device"`
	Connectivity       ConnectivityBlock  `json:"connectivity"`
	SignalPerAntenna   AntennaBlock       `json:"signal_per_antenna"`
	DataUsed           DataUsedBlock      `json:"data_used"`
	Sim                SimBlock           `json:"sim"`
}

type NetworkBlock struct {
	Cfun              int                `json:"cfun"`
	Type              string             `json:"type"`
	SimSlot           int                `json:"sim_slot"`
	Carrier           string             `json:"carrier"`
	ServiceStatus     string             `json:"service_status"`
	CaActive          bool               `json:"ca_active"`
	CaCount           int                `json:"ca_count"`
	NrCaActive        bool               `json:"nr_ca_active"`
	NrCaCount         int                `json:"nr_ca_count"`
	TotalBandwidthMhz int                `json:"total_bandwidth_mhz"`
	BandwidthDetails  string             `json:"bandwidth_details"`
	Apn               string             `json:"apn"`
	WanIpv4           string             `json:"wan_ipv4"`
	WanIpv6           string             `json:"wan_ipv6"`
	PrimaryDns        string             `json:"primary_dns"`
	SecondaryDns      string             `json:"secondary_dns"`
	CarrierComponents []CarrierComponent `json:"carrier_components"`
}

type LteBlock struct {
	State     string `json:"state"`
	Band      string `json:"band"`
	Earfcn    *int   `json:"earfcn"`
	Bandwidth *int   `json:"bandwidth"`
	Pci       *int   `json:"pci"`
	CellId    *int64 `json:"cell_id"`
	EnodebId  *int64 `json:"enodeb_id"`
	SectorId  *int64 `json:"sector_id"`
	Tac       *int64 `json:"tac"`
	Rsrp      *int   `json:"rsrp"`
	Rsrq      *int   `json:"rsrq"`
	Sinr      *int   `json:"sinr"`
	Rssi      *int   `json:"rssi"`
	Ta        *int   `json:"ta"`
}

type NrBlock struct {
	State        string `json:"state"`
	Band         string `json:"band"`
	Arfcn        *int   `json:"arfcn"`
	Bandwidth    *int   `json:"bandwidth,omitempty"`
	Pci          *int   `json:"pci"`
	CellId       *int64 `json:"cell_id"`
	EnodebId     *int64 `json:"enodeb_id"`
	SectorId     *int64 `json:"sector_id"`
	Tac          *int64 `json:"tac"`
	Rsrp         *int   `json:"rsrp"`
	Rsrq         *int   `json:"rsrq"`
	Sinr         *int   `json:"sinr"`
	Scs          *int   `json:"scs"`
	Ta           *int   `json:"ta"`
}

type DeviceBlock struct {
	Temperature           *float64 `json:"temperature"`
	CpuUsage              float64  `json:"cpu_usage"`
	MemoryUsedMb          float64  `json:"memory_used_mb"`
	MemoryTotalMb         float64  `json:"memory_total_mb"`
	UptimeSeconds         int64    `json:"uptime_seconds"`
	ConnUptimeSeconds     int64    `json:"conn_uptime_seconds"`
	Firmware              string   `json:"firmware"`
	BuildDate             string   `json:"build_date"`
	Manufacturer          string   `json:"manufacturer"`
	Model                 string   `json:"model"`
	Imei                  string   `json:"imei"`
	Imsi                  string   `json:"imsi"`
	Iccid                 string   `json:"iccid"`
	PhoneNumber           string   `json:"phone_number"`
	LteCategory           string   `json:"lte_category"`
	Mimo                  string   `json:"mimo"`
	SupportedLteBands     string   `json:"supported_lte_bands"`
	SupportedNsaNr5gBands string   `json:"supported_nsa_nr5g_bands"`
	SupportedSaNr5gBands  string   `json:"supported_sa_nr5g_bands"`
}

type ConnectivityBlock struct {
	InternetAvailable  *bool      `json:"internet_available"`
	Status             string     `json:"status"`
	LatencyMs          *float64   `json:"latency_ms"`
	AvgLatencyMs       *float64   `json:"avg_latency_ms"`
	MinLatencyMs       *float64   `json:"min_latency_ms"`
	MaxLatencyMs       *float64   `json:"max_latency_ms"`
	JitterMs           *float64   `json:"jitter_ms"`
	PacketLossPct      *float64   `json:"packet_loss_pct"`
	PingTarget         string     `json:"ping_target"`
	LatencyHistory     []*float64 `json:"latency_history"`
	HistoryIntervalSec int        `json:"history_interval_sec"`
}

type AntennaBlock struct {
	LteRsrp []*int `json:"lte_rsrp"`
	LteRsrq []*int `json:"lte_rsrq"`
	LteSinr []*int `json:"lte_sinr"`
	NrRsrp  []*int `json:"nr_rsrp"`
	NrRsrq  []*int `json:"nr_rsrq"`
	NrSinr  []*int `json:"nr_sinr"`
}

type DataUsedBlock struct {
	AccumulatedRxBytes uint64 `json:"accumulated_rx_bytes"`
	AccumulatedTxBytes uint64 `json:"accumulated_tx_bytes"`
	SelectedCounter    string `json:"selected_counter"`
	LastUpdateTs       int64  `json:"last_update_ts"`
}

type SimBlock struct {
	Status   string `json:"status"`
	Inserted bool   `json:"inserted"`
}

type Poller struct {
	mu              sync.RWMutex
	at              *ATBroker
	snap            ModemSnapshot
	history         []SignalHistoryEntry
	events          []NetworkEvent
	staticLoaded    bool
	prevCpuTotal    uint64
	prevCpuIdle     uint64
	prevType        string
	prevLteBand     string
	prevNrBand      string
	prevPci         int
	lastHistorySave time.Time
	scanPaused      bool
	connStart       time.Time
}

func NewPoller(at *ATBroker) *Poller {
	return &Poller{
		at:        at,
		connStart: time.Now(),
		snap: ModemSnapshot{
			SystemState: "initializing",
			Errors:      []string{},
			Network: NetworkBlock{
				Cfun:              1,
				SimSlot:           1,
				ServiceStatus:     "unknown",
				CarrierComponents: []CarrierComponent{},
			},
			Lte: LteBlock{State: "inactive"},
			Nr:  NrBlock{State: "inactive"},
			Connectivity: ConnectivityBlock{
				Status:             "unknown",
				PingTarget:         "1.1.1.1",
				LatencyHistory:     []*float64{},
				HistoryIntervalSec: 10,
			},
			Sim: SimBlock{Status: "unknown"},
		},
	}
}

func (p *Poller) SetScanPaused(paused bool) {
	p.mu.Lock()
	p.scanPaused = paused
	p.mu.Unlock()
}

func (p *Poller) Start() {
	go p.rfLoop()
	go p.pingLoop()
}

func (p *Poller) Snapshot() ModemSnapshot {
	p.mu.RLock()
	defer p.mu.RUnlock()
	cp := p.snap
	cp.Network.CarrierComponents = append([]CarrierComponent(nil), p.snap.Network.CarrierComponents...)
	cp.Connectivity.LatencyHistory = append([]*float64(nil), p.snap.Connectivity.LatencyHistory...)
	return cp
}

func (p *Poller) History() []SignalHistoryEntry {
	p.mu.RLock()
	defer p.mu.RUnlock()
	out := make([]SignalHistoryEntry, len(p.history))
	copy(out, p.history)
	return out
}

func (p *Poller) Events() []NetworkEvent {
	p.mu.RLock()
	defer p.mu.RUnlock()
	out := make([]NetworkEvent, len(p.events))
	copy(out, p.events)
	return out
}

func (p *Poller) pushEventLocked(evType, msg, severity string) {
	p.events = append(p.events, NetworkEvent{
		Timestamp: time.Now().Unix(),
		Type:      evType,
		Message:   msg,
		Severity:  severity,
	})
	if len(p.events) > 60 {
		p.events = p.events[len(p.events)-60:]
	}
}

func (p *Poller) rfLoop() {
	// Initial quick poll
	p.pollOnce()
	ticker := time.NewTicker(4 * time.Second)
	defer ticker.Stop()
	for range ticker.C {
		p.mu.RLock()
		paused := p.scanPaused
		p.mu.RUnlock()
		if paused {
			continue
		}
		p.pollOnce()
	}
}

func (p *Poller) loadStaticLocked() {
	if p.staticLoaded {
		return
	}
	if out, err := p.at.Send("AT+CGMM", 3*time.Second); err == nil {
		if v := firstValueLine(out); v != "" {
			p.snap.Device.Model = v
		}
	}
	if out, err := p.at.Send("AT+CVERSION", 3*time.Second); err == nil {
		for _, line := range strings.Split(out, "\n") {
			l := strings.TrimSpace(line)
			if strings.HasPrefix(l, "VERSION:") {
				p.snap.Device.Firmware = strings.TrimSpace(strings.TrimPrefix(l, "VERSION:"))
			} else if strings.HasPrefix(l, "Authors:") {
				p.snap.Device.Manufacturer = strings.TrimSpace(strings.TrimPrefix(l, "Authors:"))
			} else if len(l) > 8 && !strings.HasPrefix(l, "OK") && p.snap.Device.BuildDate == "" && strings.Contains(l, ":") {
				p.snap.Device.BuildDate = l
			}
		}
	}
	if p.snap.Device.Manufacturer == "" {
		p.snap.Device.Manufacturer = "Quectel"
	}
	if out, err := p.at.Send("AT+GSN", 3*time.Second); err == nil {
		p.snap.Device.Imei = firstValueLine(out)
	}
	if out, err := p.at.Send("AT+CIMI", 3*time.Second); err == nil {
		p.snap.Device.Imsi = firstValueLine(out)
	}
	if out, err := p.at.Send("AT+QCCID", 3*time.Second); err == nil {
		p.snap.Device.Iccid = stripPrefixValue(out, "+QCCID:")
	}
	if out, err := p.at.Send(`AT+QNWPREFCFG="policy_band"`, 4*time.Second); err == nil {
		for _, line := range strings.Split(out, "\n") {
			l := strings.TrimSpace(line)
			if strings.Contains(l, `"lte_band",`) {
				p.snap.Device.SupportedLteBands = afterLastComma(l)
			} else if strings.Contains(l, `"nsa_nr5g_band",`) {
				p.snap.Device.SupportedNsaNr5gBands = afterLastComma(l)
			} else if strings.Contains(l, `"nr5g_band",`) {
				p.snap.Device.SupportedSaNr5gBands = afterLastComma(l)
			}
		}
	}
	p.staticLoaded = true
}

func (p *Poller) RefreshNow() {
	p.pollOnce()
}

func (p *Poller) pollOnce() {
	// Run AT queries outside mutex so readers never block
	servingOut, errServing := p.at.Send(`AT+QENG="servingcell"`, 4*time.Second)
	caOut, _ := p.at.Send("AT+QCAINFO", 4*time.Second)
	copsOut, _ := p.at.Send("AT+COPS?", 3*time.Second)
	rsrpOut, _ := p.at.Send("AT+QRSRP", 3*time.Second)
	rsrqOut, _ := p.at.Send("AT+QRSRQ", 3*time.Second)
	sinrOut, _ := p.at.Send("AT+QSINR", 3*time.Second)
	tempOut, _ := p.at.Send("AT+QTEMP", 3*time.Second)
	wwanOut, _ := p.at.Send(`AT+QMAP="WWAN"`, 3*time.Second)
	rdpOut, _ := p.at.Send("AT+CGCONTRDP", 3*time.Second)
	slotOut, _ := p.at.Send("AT+QUIMSLOT?", 2*time.Second)
	cfunOut, _ := p.at.Send("AT+CFUN?", 2*time.Second)
	cpinOut, _ := p.at.Send("AT+CPIN?", 2*time.Second)

	// Host OS stats (pure /proc reads — 0ms)
	cpuPct, memUsed, memTotal, uptimeSec := p.readHostStats()
	rxBytes, txBytes, ifaceName := readNetDevBytes()

	now := time.Now().Unix()

	p.mu.Lock()
	defer p.mu.Unlock()

	if !p.staticLoaded && errServing == nil {
		// Release lock briefly not needed during first boot, just populate directly
		p.loadStaticLocked()
	}

	p.snap.Timestamp = now
	p.snap.Device.CpuUsage = cpuPct
	p.snap.Device.MemoryUsedMb = memUsed
	p.snap.Device.MemoryTotalMb = memTotal
	p.snap.Device.UptimeSeconds = uptimeSec
	p.snap.Device.ConnUptimeSeconds = int64(time.Since(p.connStart).Seconds())
	p.snap.DataUsed = DataUsedBlock{
		AccumulatedRxBytes: rxBytes,
		AccumulatedTxBytes: txBytes,
		SelectedCounter:    ifaceName,
		LastUpdateTs:       now,
	}

	if errServing != nil {
		addLog("WARN", "poller", fmt.Sprintf("AT poll failed: %v", errServing))
		p.snap.ModemReachable = false
		p.snap.SystemState = "degraded"
		p.snap.Errors = []string{"modem_timeout"}
		return
	}

	p.snap.ModemReachable = true
	p.snap.LastSuccessfulPoll = now
	p.snap.SystemState = "normal"
	p.snap.Errors = []string{}

	// SIM readiness
	cpinVal := strings.ToUpper(stripPrefixValue(cpinOut, "+CPIN:"))
	switch {
	case strings.Contains(cpinVal, "READY"):
		p.snap.Sim = SimBlock{Status: "ready", Inserted: true}
	case strings.Contains(cpinVal, "SIM PIN"):
		p.snap.Sim = SimBlock{Status: "pin_required", Inserted: true}
	case strings.Contains(cpinVal, "SIM PUK"):
		p.snap.Sim = SimBlock{Status: "puk_required", Inserted: true}
	case cpinVal != "":
		p.snap.Sim = SimBlock{Status: "not_inserted", Inserted: false}
	}

	if v := parseIntPtr(stripPrefixValue(slotOut, "+QUIMSLOT:")); v != nil {
		p.snap.Network.SimSlot = *v
	}
	if v := parseIntPtr(stripPrefixValue(cfunOut, "+CFUN:")); v != nil {
		p.snap.Network.Cfun = *v
	}

	// Carrier from AT+COPS?
	if m := regexp.MustCompile(`"([^"]+)"`).FindStringSubmatch(copsOut); len(m) == 2 {
		p.snap.Network.Carrier = m[1]
	}

	// Temperature from AT+QTEMP (fallback /sys/class/thermal)
	p.snap.Device.Temperature = parseQTemp(tempOut)

	// Serving cell (LTE + NR5G-NSA / NR5G-SA)
	lte, nr, netType := parseServingCell(servingOut)
	p.snap.Lte = lte
	p.snap.Nr = nr
	p.snap.Network.Type = netType
	if netType != "" {
		p.snap.Network.ServiceStatus = "connected"
	} else {
		p.snap.Network.ServiceStatus = "no_service"
	}

	// Carrier Aggregation from AT+QCAINFO
	comps, totalBw, lteScc, nrScc, details := parseQCAInfo(caOut, lte, nr)
	p.snap.Network.CarrierComponents = comps
	p.snap.Network.TotalBandwidthMhz = totalBw
	p.snap.Network.CaActive = lteScc > 0
	p.snap.Network.CaCount = lteScc
	p.snap.Network.NrCaActive = nrScc > 0
	p.snap.Network.NrCaCount = nrScc
	p.snap.Network.BandwidthDetails = details

	// Per-antenna values
	ant := AntennaBlock{
		LteRsrp: parseAntennaLine(rsrpOut, "LTE"),
		NrRsrp:  parseAntennaLine(rsrpOut, "NR5G"),
		LteRsrq: parseAntennaLine(rsrqOut, "LTE"),
		NrRsrq:  parseAntennaLine(rsrqOut, "NR5G"),
		LteSinr: parseAntennaLine(sinrOut, "LTE"),
		NrSinr:  parseAntennaLine(sinrOut, "NR5G"),
	}
	p.snap.SignalPerAntenna = ant

	// WAN IPv4/IPv6 + APN + DNS
	ipv4, ipv6 := parseWWAN(wwanOut)
	apn, dns1, dns2 := parseCGCONTRDP(rdpOut)
	if ipv4 != "" {
		p.snap.Network.WanIpv4 = ipv4
	}
	if ipv6 != "" {
		p.snap.Network.WanIpv6 = ipv6
	}
	if apn != "" {
		p.snap.Network.Apn = apn
	}
	if dns1 != "" {
		p.snap.Network.PrimaryDns = dns1
	}
	if dns2 != "" {
		p.snap.Network.SecondaryDns = dns2
	}

	// Record Signal History every 10s
	if time.Since(p.lastHistorySave) >= 10*time.Second || len(p.history) == 0 {
		p.lastHistorySave = time.Now()
		p.history = append(p.history, SignalHistoryEntry{
			Ts:      now,
			LteRsrp: ant.LteRsrp,
			LteRsrq: ant.LteRsrq,
			LteSinr: ant.LteSinr,
			NrRsrp:  ant.NrRsrp,
			NrRsrq:  ant.NrRsrq,
			NrSinr:  ant.NrSinr,
		})
		if len(p.history) > 120 {
			p.history = p.history[len(p.history)-120:]
		}
	}

	// Detect interesting network events
	if p.prevType != "" && netType != "" && netType != p.prevType {
		p.pushEventLocked("network_mode", fmt.Sprintf("Network mode changed: %s -> %s", p.prevType, netType), "info")
	}
	if p.prevLteBand != "" && lte.Band != "" && lte.Band != p.prevLteBand {
		p.pushEventLocked("band_change", fmt.Sprintf("LTE band changed: %s -> %s", p.prevLteBand, lte.Band), "info")
	}
	if p.prevNrBand != "" && nr.Band != p.prevNrBand {
		if nr.Band == "" {
			p.pushEventLocked("nr_anchor", "5G NR anchor lost ("+p.prevNrBand+")", "warning")
		} else {
			p.pushEventLocked("nr_anchor", fmt.Sprintf("5G NR band: %s -> %s", p.prevNrBand, nr.Band), "info")
		}
	} else if p.prevNrBand == "" && nr.Band != "" && p.prevType != "" {
		p.pushEventLocked("nr_anchor", "5G NR anchor acquired ("+nr.Band+")", "info")
	}
	if lte.Pci != nil && p.prevPci > 0 && *lte.Pci != p.prevPci {
		p.pushEventLocked("pci_change", fmt.Sprintf("LTE PCI handoff: %d -> %d (%s)", p.prevPci, *lte.Pci, lte.Band), "info")
	}

	if netType != "" {
		p.prevType = netType
	}
	if lte.Band != "" {
		p.prevLteBand = lte.Band
	}
	p.prevNrBand = nr.Band
	if lte.Pci != nil {
		p.prevPci = *lte.Pci
	}
}

func (p *Poller) pingLoop() {
	targets := []string{"1.1.1.1", "8.8.8.8"}
	reTime := regexp.MustCompile(`time[=<]([0-9.]+)\s*ms`)

	runPing := func() {
		var rtt *float64
		usedTarget := targets[0]
		for _, target := range targets {
			out, err := exec.Command("ping", "-c", "1", "-W", "2", target).CombinedOutput()
			if err == nil {
				if m := reTime.FindStringSubmatch(string(out)); len(m) == 2 {
					if v, err2 := strconv.ParseFloat(m[1], 64); err2 == nil {
						rtt = &v
						usedTarget = target
						break
					}
				}
			}
		}

		p.mu.Lock()
		defer p.mu.Unlock()
		c := &p.snap.Connectivity
		c.PingTarget = usedTarget
		c.LatencyHistory = append(c.LatencyHistory, rtt)
		if len(c.LatencyHistory) > 60 {
			c.LatencyHistory = c.LatencyHistory[len(c.LatencyHistory)-60:]
		}

		avail := rtt != nil
		c.InternetAvailable = &avail
		c.LatencyMs = rtt

		var sum, minV, maxV, jitterSum float64
		var validCount, failCount, jitterCount int
		var prevValid *float64
		minV = math.MaxFloat64

		for _, s := range c.LatencyHistory {
			if s == nil {
				failCount++
				continue
			}
			v := *s
			validCount++
			sum += v
			if v < minV {
				minV = v
			}
			if v > maxV {
				maxV = v
			}
			if prevValid != nil {
				jitterSum += math.Abs(v - *prevValid)
				jitterCount++
			}
			prevValid = s
		}

		total := validCount + failCount
		if total > 0 {
			loss := (float64(failCount) / float64(total)) * 100.0
			c.PacketLossPct = &loss
		}
		if validCount > 0 {
			avg := sum / float64(validCount)
			c.AvgLatencyMs = &avg
			c.MinLatencyMs = &minV
			c.MaxLatencyMs = &maxV
		}
		if jitterCount > 0 {
			jit := jitterSum / float64(jitterCount)
			c.JitterMs = &jit
		}

		if avail {
			if c.PacketLossPct != nil && *c.PacketLossPct >= 20 {
				c.Status = "degraded"
			} else {
				c.Status = "connected"
			}
		} else {
			c.Status = "disconnected"
		}
	}

	runPing()
	ticker := time.NewTicker(10 * time.Second)
	defer ticker.Stop()
	for range ticker.C {
		runPing()
	}
}

// --- Parsers -----------------------------------------------------------------

func firstValueLine(out string) string {
	for _, raw := range strings.Split(out, "\n") {
		l := strings.TrimSpace(raw)
		if l == "" || l == "OK" || l == "ERROR" || strings.HasPrefix(l, "AT") {
			continue
		}
		return l
	}
	return ""
}

func stripPrefixValue(out, prefix string) string {
	for _, raw := range strings.Split(out, "\n") {
		l := strings.TrimSpace(raw)
		if strings.HasPrefix(l, prefix) {
			return strings.TrimSpace(strings.TrimPrefix(l, prefix))
		}
	}
	return ""
}

func afterLastComma(s string) string {
	idx := strings.LastIndex(s, ",")
	if idx < 0 {
		return ""
	}
	return strings.Trim(strings.TrimSpace(s[idx+1:]), `"`)
}

func parseIntPtr(s string) *int {
	s = strings.Trim(strings.TrimSpace(s), `"`)
	if s == "" || s == "-" {
		return nil
	}
	v, err := strconv.Atoi(s)
	if err != nil {
		return nil
	}
	return &v
}

func parseHexInt64Ptr(s string) *int64 {
	s = strings.Trim(strings.TrimSpace(s), `"`)
	if s == "" || s == "-" {
		return nil
	}
	v, err := strconv.ParseInt(s, 16, 64)
	if err != nil {
		return nil
	}
	return &v
}

func decodeLteBwRb(rb int) int {
	switch rb {
	case 6:
		return 1
	case 15:
		return 3
	case 25:
		return 5
	case 50:
		return 10
	case 75:
		return 15
	case 100:
		return 20
	}
	// Fallback if modem already reports enum 0..5
	switch rb {
	case 0:
		return 1
	case 1:
		return 3
	case 2:
		return 5
	case 3:
		return 10
	case 4:
		return 15
	case 5:
		return 20
	}
	return 0
}

func decodeNrBwEnum(e int) int {
	table := []int{5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 200, 400, 35, 45}
	if e >= 0 && e < len(table) {
		return table[e]
	}
	return 0
}

// decodeNrBwRel15 handles RM520N R01 firmware where AT+QCAINFO omits 70/90 MHz
// (9=80, 10=100, 11=200, 12=400) while AT+QENG uses the standard table (12=100).
func decodeNrBwRel15(e int) int {
	table := []int{5, 10, 15, 20, 25, 30, 40, 50, 60, 80, 100, 200, 400}
	if e >= 0 && e < len(table) {
		return table[e]
	}
	return decodeNrBwEnum(e)
}

func decodeNrScsEnum(e int) *int {
	table := []int{15, 30, 60, 120, 240}
	if e >= 0 && e < len(table) {
		v := table[e]
		return &v
	}
	return nil
}

func parseServingCell(out string) (LteBlock, NrBlock, string) {
	lte := LteBlock{State: "inactive"}
	nr := NrBlock{State: "inactive"}
	hasLte := false
	hasNrNsa := false
	hasNrSa := false

	for _, raw := range strings.Split(out, "\n") {
		l := strings.TrimSpace(raw)
		if !strings.HasPrefix(l, "+QENG:") {
			continue
		}
		body := strings.TrimSpace(strings.TrimPrefix(l, "+QENG:"))
		parts := splitCSV(body)
		if len(parts) < 2 {
			continue
		}

		// Case 1: Single-line LTE: +QENG: "servingcell","NOCONN","LTE","FDD",mcc,mnc,cellid,pci,earfcn,band,ulbw,dlbw,tac,rsrp,rsrq,rssi,sinr,...
		if parts[0] == "servingcell" && len(parts) >= 17 && parts[2] == "LTE" {
			hasLte = true
			lte.State = "connected"
			lte.CellId = parseHexInt64Ptr(parts[6])
			if lte.CellId != nil {
				enb := *lte.CellId >> 8
				sec := *lte.CellId & 0xFF
				lte.EnodebId = &enb
				lte.SectorId = &sec
			}
			lte.Pci = parseIntPtr(parts[7])
			lte.Earfcn = parseIntPtr(parts[8])
			if parts[9] != "" {
				lte.Band = "B" + parts[9]
			}
			lte.Bandwidth = parseIntPtr(parts[11])
			lte.Tac = parseHexInt64Ptr(parts[12])
			lte.Rsrp = parseIntPtr(parts[13])
			lte.Rsrq = parseIntPtr(parts[14])
			lte.Rssi = parseIntPtr(parts[15])
			lte.Sinr = parseIntPtr(parts[16])
			if len(parts) > 19 {
				lte.Ta = parseIntPtr(parts[19])
			}
		}

		// Case 2: Multi-line NSA LTE: +QENG: "LTE","FDD",mcc,mnc,cellid,pci,earfcn,band,ulbw,dlbw,tac,rsrp,rsrq,rssi,sinr,...
		if parts[0] == "LTE" && len(parts) >= 15 {
			hasLte = true
			lte.State = "connected"
			lte.CellId = parseHexInt64Ptr(parts[4])
			if lte.CellId != nil {
				enb := *lte.CellId >> 8
				sec := *lte.CellId & 0xFF
				lte.EnodebId = &enb
				lte.SectorId = &sec
			}
			lte.Pci = parseIntPtr(parts[5])
			lte.Earfcn = parseIntPtr(parts[6])
			if parts[7] != "" {
				lte.Band = "B" + parts[7]
			}
			lte.Bandwidth = parseIntPtr(parts[9])
			lte.Tac = parseHexInt64Ptr(parts[10])
			lte.Rsrp = parseIntPtr(parts[11])
			lte.Rsrq = parseIntPtr(parts[12])
			lte.Rssi = parseIntPtr(parts[13])
			lte.Sinr = parseIntPtr(parts[14])
			if len(parts) > 17 {
				lte.Ta = parseIntPtr(parts[17])
			}
		}

		// Case 3: Multi-line NR5G-NSA: +QENG: "NR5G-NSA",mcc,mnc,pci,rsrp,sinr,rsrq,arfcn,band,bw,scs
		if parts[0] == "NR5G-NSA" && len(parts) >= 9 {
			hasNrNsa = true
			nr.State = "connected"
			nr.Pci = parseIntPtr(parts[3])
			nr.Rsrp = parseIntPtr(parts[4])
			nr.Sinr = parseIntPtr(parts[5])
			nr.Rsrq = parseIntPtr(parts[6])
			nr.Arfcn = parseIntPtr(parts[7])
			if parts[8] != "" {
				nr.Band = "N" + parts[8]
			}
			if len(parts) >= 10 {
				if e := parseIntPtr(parts[9]); e != nil {
					if mhz := decodeNrBwEnum(*e); mhz > 0 {
						nr.Bandwidth = &mhz
					}
				}
			}
			if len(parts) >= 11 {
				if e := parseIntPtr(parts[10]); e != nil {
					nr.Scs = decodeNrScsEnum(*e)
				}
			}
		}

		// Case 4: Single-line NR5G-SA: +QENG: "servingcell","NOCONN","NR5G-SA","TDD",mcc,mnc,cellid,pci,tac,arfcn,band,bw,rsrp,rsrq,sinr,scs,...
		if parts[0] == "servingcell" && len(parts) >= 15 && parts[2] == "NR5G-SA" {
			hasNrSa = true
			nr.State = "connected"
			nr.CellId = parseHexInt64Ptr(parts[6])
			if nr.CellId != nil {
				gnb := *nr.CellId >> 14
				sec := *nr.CellId & 0x3FFF
				nr.EnodebId = &gnb
				nr.SectorId = &sec
			}
			nr.Pci = parseIntPtr(parts[7])
			nr.Tac = parseHexInt64Ptr(parts[8])
			nr.Arfcn = parseIntPtr(parts[9])
			if parts[10] != "" {
				nr.Band = "N" + parts[10]
			}
			if e := parseIntPtr(parts[11]); e != nil {
				if mhz := decodeNrBwEnum(*e); mhz > 0 {
					nr.Bandwidth = &mhz
				}
			}
			nr.Rsrp = parseIntPtr(parts[12])
			nr.Rsrq = parseIntPtr(parts[13])
			nr.Sinr = parseIntPtr(parts[14])
			if len(parts) > 15 {
				if e := parseIntPtr(parts[15]); e != nil {
					nr.Scs = decodeNrScsEnum(*e)
				}
			}
		}
	}

	netType := ""
	switch {
	case hasNrSa:
		netType = "5G-SA"
	case hasNrNsa:
		netType = "5G-NSA"
	case hasLte:
		netType = "LTE"
	}
	return lte, nr, netType
}

func parseQCAInfo(out string, lte LteBlock, nr NrBlock) ([]CarrierComponent, int, int, int, string) {
	var comps []CarrierComponent
	totalBw := 0
	lteScc := 0
	nrScc := 0
	var detailParts []string

	reBandAfterWord := regexp.MustCompile(`BAND\s*(\d+)`)
	reBandTrailing := regexp.MustCompile(`(\d+)$`)

	for _, raw := range strings.Split(out, "\n") {
		l := strings.TrimSpace(raw)
		if !strings.HasPrefix(l, "+QCAINFO:") {
			continue
		}
		parts := splitCSV(strings.TrimPrefix(l, "+QCAINFO:"))
		if len(parts) < 5 {
			continue
		}
		cType := strings.ToUpper(parts[0])
		if cType != "PCC" && cType != "SCC" {
			continue
		}
		earfcn := parseIntPtr(parts[1])
		bwRaw := 0
		if v := parseIntPtr(parts[2]); v != nil {
			bwRaw = *v
		}
		bandDesc := strings.ToUpper(parts[3])
		isNr := strings.Contains(bandDesc, "NR5G") || strings.Contains(bandDesc, "NR ")
		num := ""
		if m := reBandAfterWord.FindStringSubmatch(bandDesc); len(m) == 2 {
			num = m[1]
		} else if m := reBandTrailing.FindStringSubmatch(bandDesc); len(m) == 2 {
			num = m[1]
		}
		bandLabel := bandDesc
		tech := "LTE"
		bwMhz := 0
		var pci, rsrp, rsrq, rssi, sinr *int

		if isNr {
			tech = "NR"
			if num != "" {
				bandLabel = "N" + num
			}
			bwMhz = decodeNrBwEnum(bwRaw)
			// RM520N R01 firmware emits Rel-15 QCAINFO BW enum (10=100 MHz) while
			// AT+QENG="servingcell" always emits the standard enum (12=100 MHz).
			// When this carrier matches the serving NR cell, trust AT+QENG bandwidth.
			matchesServingNr := (nr.Band != "" && nr.Band == bandLabel) ||
				(nr.Arfcn != nil && earfcn != nil && *nr.Arfcn == *earfcn)
			if matchesServingNr && nr.Bandwidth != nil && *nr.Bandwidth > 0 {
				bwMhz = *nr.Bandwidth
			} else if nr.Bandwidth != nil && *nr.Bandwidth == 100 && bwRaw == 10 {
				bwMhz = decodeNrBwRel15(bwRaw)
			}
			if len(parts) >= 10 {
				// Long form NR SCC: state, pci, ul_cfg, ul_bw, ul_arfcn, rsrp, rsrq, snr*100
				pci = parseIntPtr(parts[5])
				rsrp = parseIntPtr(parts[9])
				if len(parts) >= 11 {
					rsrq = parseIntPtr(parts[10])
				}
				if len(parts) >= 12 {
					if s := parseIntPtr(parts[11]); s != nil && *s != -32768 {
						if *s > 50 || *s < -50 {
							v := *s / 100
							sinr = &v
						} else {
							sinr = s
						}
					}
				}
			} else {
				if len(parts) >= 5 {
					pci = parseIntPtr(parts[4])
				}
				if len(parts) >= 6 {
					rsrp = parseIntPtr(parts[5])
				}
				if len(parts) >= 7 {
					rsrq = parseIntPtr(parts[6])
				}
				if len(parts) >= 8 {
					if s := parseIntPtr(parts[7]); s != nil && *s != -32768 {
						if *s > 50 || *s < -50 {
							v := *s / 100
							sinr = &v
						} else {
							sinr = s
						}
					}
				}
			}
			// Fill from NR serving cell if QCAINFO omitted signal on NR SCC (common on RM502Q & RM520N)
			if rsrp == nil && matchesServingNr {
				rsrp = nr.Rsrp
				rsrq = nr.Rsrq
				sinr = nr.Sinr
			}
			if cType == "SCC" {
				nrScc++
			}
		} else {
			if num != "" {
				bandLabel = "B" + num
			}
			bwMhz = decodeLteBwRb(bwRaw)
			if len(parts) >= 6 {
				pci = parseIntPtr(parts[5])
			}
			if len(parts) >= 7 {
				rsrp = parseIntPtr(parts[6])
			}
			if len(parts) >= 8 {
				rsrq = parseIntPtr(parts[7])
			}
			if len(parts) >= 9 {
				rssi = parseIntPtr(parts[8])
			}
			if len(parts) >= 10 {
				// QCAINFO LTE RSSNR raw may be 0..250 or dB; keep if within valid SINR range (-23..40)
				if s := parseIntPtr(parts[9]); s != nil && *s >= -23 && *s <= 40 {
					sinr = s
				} else if cType == "PCC" {
					sinr = lte.Sinr
				}
			}
			if cType == "SCC" {
				lteScc++
			}
		}

		totalBw += bwMhz
		if bwMhz > 0 {
			detailParts = append(detailParts, fmt.Sprintf("%s: %d MHz", bandLabel, bwMhz))
		}
		comps = append(comps, CarrierComponent{
			Type:         cType,
			Technology:   tech,
			Band:         bandLabel,
			Earfcn:       earfcn,
			BandwidthMhz: bwMhz,
			Pci:          pci,
			Rsrp:         rsrp,
			Rsrq:         rsrq,
			Rssi:         rssi,
			Sinr:         sinr,
		})
	}
	if comps == nil {
		comps = []CarrierComponent{}
	}
	return comps, totalBw, lteScc, nrScc, strings.Join(detailParts, " + ")
}

func parseAntennaLine(out, tech string) []*int {
	res := []*int{nil, nil, nil, nil}
	for _, raw := range strings.Split(out, "\n") {
		l := strings.TrimSpace(raw)
		idx := strings.Index(l, ":")
		if idx < 0 {
			continue
		}
		parts := splitCSV(l[idx+1:])
		if len(parts) >= 5 && strings.EqualFold(parts[4], tech) {
			for i := 0; i < 4; i++ {
				if v := parseIntPtr(parts[i]); v != nil && *v != -140 && *v != -32768 && *v != 255 {
					res[i] = v
				}
			}
			break
		}
	}
	return res
}

func parseQTemp(out string) *float64 {
	var sum float64
	var count int
	for _, raw := range strings.Split(out, "\n") {
		l := strings.TrimSpace(raw)
		if !strings.HasPrefix(l, "+QTEMP:") {
			continue
		}
		parts := splitCSV(strings.TrimPrefix(l, "+QTEMP:"))
		if len(parts) < 2 {
			continue
		}
		v, err := strconv.ParseFloat(parts[1], 64)
		if err != nil || v <= 0 || v > 125 {
			continue
		}
		sum += v
		count++
	}
	if count > 0 {
		avg := math.Round((sum/float64(count))*10) / 10
		return &avg
	}
	// Fallback: /sys/class/thermal/thermal_zone0/temp
	if b, err := os.ReadFile("/sys/class/thermal/thermal_zone0/temp"); err == nil {
		if mv, err2 := strconv.ParseFloat(strings.TrimSpace(string(b)), 64); err2 == nil && mv > 0 {
			if mv > 1000 {
				mv /= 1000.0
			}
			avg := math.Round(mv*10) / 10
			return &avg
		}
	}
	return nil
}

func parseWWAN(out string) (string, string) {
	var v4, v6 string
	for _, raw := range strings.Split(out, "\n") {
		l := strings.TrimSpace(raw)
		if !strings.HasPrefix(l, "+QMAP:") {
			continue
		}
		parts := splitCSV(strings.TrimPrefix(l, "+QMAP:"))
		if len(parts) >= 5 && strings.EqualFold(parts[0], "WWAN") {
			if strings.EqualFold(parts[3], "IPV4") && parts[4] != "0.0.0.0" {
				v4 = parts[4]
			}
			if strings.EqualFold(parts[3], "IPV6") && parts[4] != "::" {
				v6 = parts[4]
			}
		}
	}
	return v4, v6
}

func parseCGCONTRDP(out string) (apn, dns1, dns2 string) {
	for _, raw := range strings.Split(out, "\n") {
		l := strings.TrimSpace(raw)
		if !strings.HasPrefix(l, "+CGCONTRDP:") {
			continue
		}
		parts := splitCSV(strings.TrimPrefix(l, "+CGCONTRDP:"))
		if len(parts) < 3 {
			continue
		}
		candApn := strings.TrimSpace(parts[2])
		if strings.EqualFold(candApn, "ims") || strings.EqualFold(candApn, "sos") {
			continue
		}
		apn = candApn
		if len(parts) >= 7 {
			dns1 = strings.Fields(parts[6])[0]
		}
		if len(parts) >= 8 && strings.TrimSpace(parts[7]) != "" {
			dns2 = strings.Fields(parts[7])[0]
		}
		return
	}
	return
}

func splitCSV(s string) []string {
	var out []string
	var cur strings.Builder
	inQuote := false
	for _, r := range s {
		switch {
		case r == '"':
			inQuote = !inQuote
		case r == ',' && !inQuote:
			out = append(out, strings.TrimSpace(cur.String()))
			cur.Reset()
		default:
			cur.WriteRune(r)
		}
	}
	out = append(out, strings.TrimSpace(cur.String()))
	return out
}

func (p *Poller) readHostStats() (cpuPct, memUsedMb, memTotalMb float64, uptimeSec int64) {
	// CPU from /proc/stat
	if b, err := os.ReadFile("/proc/stat"); err == nil {
		first := strings.SplitN(string(b), "\n", 2)[0]
		fields := strings.Fields(first)
		if len(fields) >= 5 && fields[0] == "cpu" {
			var total, idle uint64
			for i := 1; i < len(fields); i++ {
				v, _ := strconv.ParseUint(fields[i], 10, 64)
				total += v
				if i == 4 || i == 5 {
					idle += v
				}
			}
			if p.prevCpuTotal > 0 && total > p.prevCpuTotal {
				dt := float64(total - p.prevCpuTotal)
				di := float64(idle - p.prevCpuIdle)
				cpuPct = math.Max(0, math.Min(100, (1.0-di/dt)*100.0))
			}
			p.prevCpuTotal = total
			p.prevCpuIdle = idle
		}
	}

	// Memory from /proc/meminfo
	if b, err := os.ReadFile("/proc/meminfo"); err == nil {
		var totalKb, availKb, freeKb, bufKb, cacheKb float64
		for _, line := range strings.Split(string(b), "\n") {
			f := strings.Fields(line)
			if len(f) < 2 {
				continue
			}
			val, _ := strconv.ParseFloat(f[1], 64)
			switch f[0] {
			case "MemTotal:":
				totalKb = val
			case "MemAvailable:":
				availKb = val
			case "MemFree:":
				freeKb = val
			case "Buffers:":
				bufKb = val
			case "Cached:":
				cacheKb = val
			}
		}
		if totalKb > 0 {
			if availKb == 0 {
				availKb = freeKb + bufKb + cacheKb
			}
			memTotalMb = math.Round(totalKb/1024.0*10) / 10
			memUsedMb = math.Round((totalKb-availKb)/1024.0*10) / 10
		}
	}

	// Uptime from /proc/uptime
	if b, err := os.ReadFile("/proc/uptime"); err == nil {
		f := strings.Fields(string(b))
		if len(f) >= 1 {
			if sec, err2 := strconv.ParseFloat(f[0], 64); err2 == nil {
				uptimeSec = int64(sec)
			}
		}
	}
	return
}

func readNetDevBytes() (rx, tx uint64, iface string) {
	b, err := os.ReadFile("/proc/net/dev")
	if err != nil {
		return 0, 0, ""
	}
	preferred := []string{"rmnet_data0", "rmnet_ipa0", "wwan0"}
	found := map[string][2]uint64{}
	for _, line := range strings.Split(string(b), "\n") {
		idx := strings.Index(line, ":")
		if idx < 0 {
			continue
		}
		name := strings.TrimSpace(line[:idx])
		fields := strings.Fields(line[idx+1:])
		if len(fields) >= 9 {
			r, _ := strconv.ParseUint(fields[0], 10, 64)
			t, _ := strconv.ParseUint(fields[8], 10, 64)
			found[name] = [2]uint64{r, t}
		}
	}
	for _, p := range preferred {
		if v, ok := found[p]; ok && (v[0] > 0 || v[1] > 0) {
			return v[0], v[1], p
		}
	}
	for _, p := range preferred {
		if v, ok := found[p]; ok {
			return v[0], v[1], p
		}
	}
	return 0, 0, ""
}
