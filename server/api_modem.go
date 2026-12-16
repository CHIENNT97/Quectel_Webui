package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

// ============================================================================
// Modem Control APIs: Overview, Telemetry, Bands, Tower, Scanners, Cellular, AT
// ============================================================================

type ScanState struct {
	mu      sync.RWMutex
	status  string
	results any
	message string
}

type ModemAPI struct {
	at       *ATBroker
	poller   *Poller
	store    *ConfigStore
	fullScan ScanState
	nbScan   ScanState
}

func NewModemAPI(at *ATBroker, poller *Poller, store *ConfigStore) *ModemAPI {
	return &ModemAPI{
		at:       at,
		poller:   poller,
		store:    store,
		fullScan: ScanState{status: "idle"},
		nbScan:   ScanState{status: "idle"},
	}
}

// --- Public Overview & Hostname ----------------------------------------------

func (m *ModemAPI) HandlePublicHostname(w http.ResponseWriter, r *http.Request) {
	h, _ := os.Hostname()
	if h == "" {
		h = "Quectel-5G"
	}
	writeJSON(w, map[string]any{"success": true, "hostname": h})
}

func (m *ModemAPI) HandlePublicOverview(w http.ResponseWriter, r *http.Request) {
	s := m.poller.Snapshot()
	if !s.ModemReachable {
		writeJSON(w, map[string]any{
			"state":           "unavailable",
			"modem_reachable": false,
			"timestamp":       s.Timestamp,
		})
		return
	}

	var bands []map[string]any
	for _, c := range s.Network.CarrierComponents {
		bands = append(bands, map[string]any{
			"band":          c.Band,
			"bandwidth_mhz": c.BandwidthMhz,
			"pci":           c.Pci,
			"rsrp":          c.Rsrp,
			"rsrq":          c.Rsrq,
			"sinr":          c.Sinr,
			"technology":    c.Technology,
			"type":          c.Type,
		})
	}
	if len(bands) == 0 {
		if s.Lte.Band != "" {
			bands = append(bands, map[string]any{"band": s.Lte.Band, "pci": s.Lte.Pci, "rsrp": s.Lte.Rsrp, "technology": "LTE"})
		}
		if s.Nr.Band != "" {
			bands = append(bands, map[string]any{"band": s.Nr.Band, "pci": s.Nr.Pci, "rsrp": s.Nr.Rsrp, "technology": "NR"})
		}
	}

	rsrp := s.Lte.Rsrp
	rsrq := s.Lte.Rsrq
	sinr := s.Lte.Sinr
	if s.Nr.Rsrp != nil {
		rsrp = s.Nr.Rsrp
		rsrq = s.Nr.Rsrq
		sinr = s.Nr.Sinr
	}

	writeJSON(w, map[string]any{
		"state":              "ok",
		"timestamp":          s.Timestamp,
		"modem_reachable":    true,
		"uptime_seconds":     s.Device.UptimeSeconds,
		"temperature":        s.Device.Temperature,
		"internet_available": s.Connectivity.InternetAvailable,
		"latency_ms":         s.Connectivity.LatencyMs,
		"network": map[string]any{
			"type":                s.Network.Type,
			"service_status":      s.Network.ServiceStatus,
			"carrier":             s.Network.Carrier,
			"bands":               bands,
			"lte_state":           s.Lte.State,
			"nr_state":            s.Nr.State,
			"total_bandwidth_mhz": s.Network.TotalBandwidthMhz,
		},
		"signal": map[string]any{
			"rsrp": rsrp,
			"rsrq": rsrq,
			"sinr": sinr,
		},
	})
}

func (m *ModemAPI) HandleFetchData(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, m.poller.Snapshot())
}

func (m *ModemAPI) HandleSignalHistory(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, m.poller.History())
}

func (m *ModemAPI) HandleEvents(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, m.poller.Events())
}

// --- Band Locking ------------------------------------------------------------

func (m *ModemAPI) HandleBandsCurrent(w http.ResponseWriter, r *http.Request) {
	lteOut, err := m.at.Send(`AT+QNWPREFCFG="lte_band"`, 4*time.Second)
	if err != nil {
		writeJSON(w, map[string]any{"success": false, "error": "at_failed", "detail": err.Error()})
		return
	}
	nsaOut, _ := m.at.Send(`AT+QNWPREFCFG="nsa_nr5g_band"`, 4*time.Second)
	saOut, _ := m.at.Send(`AT+QNWPREFCFG="nr5g_band"`, 4*time.Second)
	cfg := m.store.Get()

	writeJSON(w, map[string]any{
		"success": true,
		"current": map[string]any{
			"lte_bands":      extractPrefValue(lteOut, "lte_band"),
			"nsa_nr5g_bands": extractPrefValue(nsaOut, "nsa_nr5g_band"),
			"sa_nr5g_bands":  extractPrefValue(saOut, "nr5g_band"),
		},
		"failover": map[string]any{
			"enabled":         cfg.BandFailover,
			"activated":       false,
			"watcher_running": cfg.BandFailover,
		},
	})
}

func (m *ModemAPI) HandleBandsLock(w http.ResponseWriter, r *http.Request) {
	var body struct {
		BandType string `json:"band_type"`
		Bands    string `json:"bands"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, map[string]any{"success": false, "error": "invalid_json"})
		return
	}
	if !regexp.MustCompile(`^[0-9:]+$`).MatchString(body.Bands) {
		writeJSON(w, map[string]any{"success": false, "error": "invalid_bands", "detail": "Bands must be colon-separated numbers"})
		return
	}

	var key string
	switch body.BandType {
	case "lte":
		key = "lte_band"
	case "nsa_nr5g":
		key = "nsa_nr5g_band"
	case "sa_nr5g":
		key = "nr5g_band"
	default:
		writeJSON(w, map[string]any{"success": false, "error": "invalid_band_type"})
		return
	}

	cmd := fmt.Sprintf(`AT+QNWPREFCFG="%s",%s`, key, body.Bands)
	if out, err := m.at.Send(cmd, 8*time.Second); err != nil {
		writeJSON(w, map[string]any{"success": false, "error": "lock_failed", "detail": out})
		return
	}
	addLog("INFO", "bands", fmt.Sprintf("Locked %s = %s", key, body.Bands))
	go m.poller.RefreshNow()
	writeJSON(w, map[string]any{"success": true})
}

func (m *ModemAPI) HandleBandsFailoverToggle(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Enabled bool `json:"enabled"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	_ = m.store.Update(func(c *AppConfig) { c.BandFailover = body.Enabled })
	writeJSON(w, map[string]any{"success": true, "enabled": body.Enabled})
}

func (m *ModemAPI) HandleBandsFailoverStatus(w http.ResponseWriter, r *http.Request) {
	cfg := m.store.Get()
	writeJSON(w, map[string]any{"success": true, "enabled": cfg.BandFailover, "activated": false})
}

// --- Tower Locking -----------------------------------------------------------

func (m *ModemAPI) HandleTowerStatus(w http.ResponseWriter, r *http.Request) {
	out4, _ := m.at.Send(`AT+QNWLOCK="common/4g"`, 4*time.Second)
	out5, _ := m.at.Send(`AT+QNWLOCK="common/5g"`, 4*time.Second)

	lteLocked, lteCells := parseTower4g(out4)
	nrLocked, nrCell := parseTower5g(out5)
	cfg := m.store.Get()

	writeJSON(w, map[string]any{
		"success": true,
		"modem_state": map[string]any{
			"lte_locked":  lteLocked,
			"lte_cells":   lteCells,
			"nr_locked":   nrLocked,
			"nr_cell":     nrCell,
			"persist_lte": cfg.TowerPersist,
			"persist_nr":  cfg.TowerPersist,
		},
		"config": map[string]any{
			"persist": cfg.TowerPersist,
			"failover": map[string]any{
				"enabled":   cfg.TowerFailover,
				"threshold": cfg.TowerThreshold,
			},
		},
		"failover_state": map[string]any{
			"enabled":   cfg.TowerFailover,
			"activated": false,
		},
	})
}

func (m *ModemAPI) HandleTowerLock(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Type   string       `json:"type"`
		Action string       `json:"action"`
		Cells  []LteCellCfg `json:"cells"`
		Pci    int          `json:"pci"`
		Arfcn  int          `json:"arfcn"`
		Scs    int          `json:"scs"`
		Band   int          `json:"band"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, map[string]any{"success": false, "error": "invalid_json"})
		return
	}

	var cmd string
	switch body.Type {
	case "lte":
		if body.Action == "unlock" {
			cmd = `AT+QNWLOCK="common/4g",0`
			_ = m.store.Update(func(c *AppConfig) { c.TowerLteCells = nil })
		} else {
			if len(body.Cells) == 0 || len(body.Cells) > 3 {
				writeJSON(w, map[string]any{"success": false, "error": "invalid_cells"})
				return
			}
			var parts []string
			for _, c := range body.Cells {
				parts = append(parts, fmt.Sprintf("%d,%d", c.Earfcn, c.Pci))
			}
			cmd = fmt.Sprintf(`AT+QNWLOCK="common/4g",%d,%s`, len(body.Cells), strings.Join(parts, ","))
			_ = m.store.Update(func(c *AppConfig) { c.TowerLteCells = body.Cells })
		}
	case "nr_sa":
		if body.Action == "unlock" {
			cmd = `AT+QNWLOCK="common/5g",0`
			_ = m.store.Update(func(c *AppConfig) { c.TowerNrCell = nil })
		} else {
			scs := body.Scs
			if scs == 0 {
				scs = 30
			}
			cmd = fmt.Sprintf(`AT+QNWLOCK="common/5g",%d,%d,%d,%d`, body.Pci, body.Arfcn, scs, body.Band)
			cell := &NrCellCfg{Pci: body.Pci, Arfcn: body.Arfcn, Scs: scs, Band: body.Band}
			_ = m.store.Update(func(c *AppConfig) { c.TowerNrCell = cell })
		}
	default:
		writeJSON(w, map[string]any{"success": false, "error": "invalid_type"})
		return
	}

	if out, err := m.at.Send(cmd, 12*time.Second); err != nil {
		writeJSON(w, map[string]any{"success": false, "error": "tower_lock_failed", "detail": out})
		return
	}
	addLog("INFO", "tower", "Executed "+cmd)
	go m.poller.RefreshNow()
	writeJSON(w, map[string]any{"success": true})
}

func (m *ModemAPI) HandleTowerSettings(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Persist           *bool `json:"persist"`
		FailoverEnabled   *bool `json:"failover_enabled"`
		FailoverThreshold *int  `json:"failover_threshold"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	_ = m.store.Update(func(c *AppConfig) {
		if body.Persist != nil {
			c.TowerPersist = *body.Persist
		}
		if body.FailoverEnabled != nil {
			c.TowerFailover = *body.FailoverEnabled
		}
		if body.FailoverThreshold != nil {
			c.TowerThreshold = *body.FailoverThreshold
		}
	})
	cfg := m.store.Get()
	writeJSON(w, map[string]any{
		"success": true,
		"persist": cfg.TowerPersist,
	})
}

// --- Cell & Neighbour Scanners -----------------------------------------------

func (m *ModemAPI) HandleCellScanStart(w http.ResponseWriter, r *http.Request) {
	m.fullScan.mu.Lock()
	if m.fullScan.status == "running" {
		m.fullScan.mu.Unlock()
		writeJSON(w, map[string]any{"success": false, "error": "already_running"})
		return
	}
	m.fullScan.status = "running"
	m.fullScan.message = ""
	m.fullScan.mu.Unlock()

	go func() {
		m.poller.SetScanPaused(true)
		defer m.poller.SetScanPaused(false)
		out, err := m.at.Send("AT+QSCAN=3,1", 180*time.Second)
		m.fullScan.mu.Lock()
		defer m.fullScan.mu.Unlock()
		if err != nil {
			m.fullScan.status = "error"
			m.fullScan.message = err.Error()
			return
		}
		m.fullScan.results = parseQScanResults(out)
		m.fullScan.status = "complete"
	}()

	writeJSON(w, map[string]any{"success": true})
}

func (m *ModemAPI) HandleCellScanStatus(w http.ResponseWriter, r *http.Request) {
	m.fullScan.mu.RLock()
	defer m.fullScan.mu.RUnlock()
	writeJSON(w, map[string]any{
		"status":  m.fullScan.status,
		"results": m.fullScan.results,
		"message": m.fullScan.message,
	})
}

func (m *ModemAPI) HandleNeighbourScanStart(w http.ResponseWriter, r *http.Request) {
	m.nbScan.mu.Lock()
	if m.nbScan.status == "running" {
		m.nbScan.mu.Unlock()
		writeJSON(w, map[string]any{"success": false, "error": "already_running"})
		return
	}
	m.nbScan.status = "running"
	m.nbScan.message = ""
	m.nbScan.mu.Unlock()

	go func() {
		out, err := m.at.Send(`AT+QENG="neighbourcell"`, 10*time.Second)
		m.nbScan.mu.Lock()
		defer m.nbScan.mu.Unlock()
		if err != nil {
			m.nbScan.status = "error"
			m.nbScan.message = err.Error()
			return
		}
		m.nbScan.results = parseNeighbourResults(out)
		m.nbScan.status = "complete"
	}()

	writeJSON(w, map[string]any{"success": true})
}

func (m *ModemAPI) HandleNeighbourScanStatus(w http.ResponseWriter, r *http.Request) {
	m.nbScan.mu.RLock()
	defer m.nbScan.mu.RUnlock()
	writeJSON(w, map[string]any{
		"status":  m.nbScan.status,
		"results": m.nbScan.results,
		"message": m.nbScan.message,
	})
}

// --- Cellular Settings, APN, IMEI, Power, AT Terminal ------------------------

func (m *ModemAPI) HandleCellularSettings(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPost {
		var body struct {
			SimSlot  *int    `json:"sim_slot"`
			Cfun     *int    `json:"cfun"`
			ModePref *string `json:"mode_pref"`
			Nr5gMode *int    `json:"nr5g_mode"`
			RoamPref *int    `json:"roam_pref"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeJSON(w, map[string]any{"success": false, "error": "invalid_json"})
			return
		}
		if body.ModePref != nil && *body.ModePref != "" {
			if out, err := m.at.Send(fmt.Sprintf(`AT+QNWPREFCFG="mode_pref",%s`, *body.ModePref), 6*time.Second); err != nil {
				writeJSON(w, map[string]any{"success": false, "error": "mode_pref_failed", "detail": out})
				return
			}
		}
		if body.Nr5gMode != nil {
			if out, err := m.at.Send(fmt.Sprintf(`AT+QNWPREFCFG="nr5g_disable_mode",%d`, *body.Nr5gMode), 6*time.Second); err != nil {
				writeJSON(w, map[string]any{"success": false, "error": "nr5g_mode_failed", "detail": out})
				return
			}
		}
		if body.SimSlot != nil && (*body.SimSlot == 1 || *body.SimSlot == 2) {
			curOut, _ := m.at.Send("AT+QUIMSLOT?", 3*time.Second)
			if v := parseIntPtr(stripPrefixValue(curOut, "+QUIMSLOT:")); v == nil || *v != *body.SimSlot {
				if out, err := m.at.Send(fmt.Sprintf("AT+QUIMSLOT=%d", *body.SimSlot), 8*time.Second); err != nil {
					writeJSON(w, map[string]any{"success": false, "error": "sim_slot_failed", "detail": out})
					return
				}
			}
		}
		if body.Cfun != nil && (*body.Cfun == 0 || *body.Cfun == 1 || *body.Cfun == 4) {
			curOut, _ := m.at.Send("AT+CFUN?", 3*time.Second)
			if v := parseIntPtr(stripPrefixValue(curOut, "+CFUN:")); v == nil || *v != *body.Cfun {
				if out, err := m.at.Send(fmt.Sprintf("AT+CFUN=%d", *body.Cfun), 10*time.Second); err != nil {
					writeJSON(w, map[string]any{"success": false, "error": "cfun_failed", "detail": out})
					return
				}
			}
		}
		if body.RoamPref != nil {
			_, _ = m.at.Send(fmt.Sprintf(`AT+QNWPREFCFG="roam_pref",%d`, *body.RoamPref), 5*time.Second)
		}
		addLog("INFO", "cellular", "Cellular settings updated")
		go m.poller.RefreshNow()
		writeJSON(w, map[string]any{"success": true})
		return
	}

	// GET current settings
	modeOut, _ := m.at.Send(`AT+QNWPREFCFG="mode_pref"`, 3*time.Second)
	nrOut, _ := m.at.Send(`AT+QNWPREFCFG="nr5g_disable_mode"`, 3*time.Second)
	slotOut, _ := m.at.Send("AT+QUIMSLOT?", 3*time.Second)
	cfunOut, _ := m.at.Send("AT+CFUN?", 3*time.Second)
	roamOut, _ := m.at.Send(`AT+QNWPREFCFG="roam_pref"`, 3*time.Second)
	snap := m.poller.Snapshot()

	simSlot := 1
	if v := parseIntPtr(stripPrefixValue(slotOut, "+QUIMSLOT:")); v != nil {
		simSlot = *v
	}
	cfun := 1
	if v := parseIntPtr(stripPrefixValue(cfunOut, "+CFUN:")); v != nil {
		cfun = *v
	}
	nrMode := 0
	if v := parseIntPtr(extractPrefValue(nrOut, "nr5g_disable_mode")); v != nil {
		nrMode = *v
	}
	roam := 255
	if v := parseIntPtr(extractPrefValue(roamOut, "roam_pref")); v != nil {
		roam = *v
	}
	modePref := extractPrefValue(modeOut, "mode_pref")
	if modePref == "" {
		modePref = "AUTO"
	}

	writeJSON(w, map[string]any{
		"success": true,
		"settings": map[string]any{
			"sim_slot":  simSlot,
			"cfun":      cfun,
			"mode_pref": modePref,
			"nr5g_mode": nrMode,
			"roam_pref": roam,
		},
		"dual_slot": []map[string]any{
			{"slot": 1, "active": simSlot == 1, "iccid": func() string {
				if simSlot == 1 {
					return snap.Device.Iccid
				}
				return ""
			}()},
			{"slot": 2, "active": simSlot == 2, "iccid": func() string {
				if simSlot == 2 {
					return snap.Device.Iccid
				}
				return ""
			}()},
		},
	})
}

func (m *ModemAPI) HandleApn(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPost {
		var body struct {
			Action  string `json:"action"`
			Apn     string `json:"apn"`
			PdpType string `json:"pdp_type"`
			Cid     int    `json:"cid"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeJSON(w, map[string]any{"success": false, "error": "invalid_json"})
			return
		}
		if body.Action == "deactivate" {
			cid := m.store.Get().CustomApnCid
			if cid <= 0 {
				cid = 1
			}
			_, _ = m.at.Send(fmt.Sprintf(`AT+CGDCONT=%d,"IPV4V6",""`, cid), 6*time.Second)
			_ = m.store.Update(func(c *AppConfig) { c.CustomApnOn = false; c.CustomApn = "" })
			go func() {
				_, _ = m.at.Send("AT+COPS=2", 6*time.Second)
				time.Sleep(2 * time.Second)
				_, _ = m.at.Send("AT+COPS=0", 8*time.Second)
				m.poller.RefreshNow()
			}()
			writeJSON(w, map[string]any{"success": true})
			return
		}

		cid := body.Cid
		if cid <= 0 {
			cid = 1
		}
		pdp := strings.ToUpper(strings.TrimSpace(body.PdpType))
		if pdp != "IP" && pdp != "IPV6" && pdp != "IPV4V6" {
			pdp = "IPV4V6"
		}
		apn := strings.ReplaceAll(strings.TrimSpace(body.Apn), `"`, "")
		cmd := fmt.Sprintf(`AT+CGDCONT=%d,"%s","%s"`, cid, pdp, apn)
		if out, err := m.at.Send(cmd, 8*time.Second); err != nil {
			writeJSON(w, map[string]any{"success": false, "error": "apn_save_failed", "detail": out})
			return
		}
		_ = m.store.Update(func(c *AppConfig) {
			c.CustomApnOn = true
			c.CustomApn = apn
			c.CustomApnPdp = pdp
			c.CustomApnCid = cid
		})
		go func() {
			_, _ = m.at.Send("AT+COPS=2", 6*time.Second)
			time.Sleep(2 * time.Second)
			_, _ = m.at.Send("AT+COPS=0", 8*time.Second)
			m.poller.RefreshNow()
		}()
		addLog("INFO", "apn", fmt.Sprintf("Saved APN CID %d = %s (%s)", cid, apn, pdp))
		writeJSON(w, map[string]any{"success": true})
		return
	}

	out, _ := m.at.Send("AT+CGDCONT?", 4*time.Second)
	var cids []map[string]any
	activeCid := 1
	activeApn := ""
	activePdp := "IPV4V6"
	for _, raw := range strings.Split(out, "\n") {
		l := strings.TrimSpace(raw)
		if !strings.HasPrefix(l, "+CGDCONT:") {
			continue
		}
		parts := splitCSV(strings.TrimPrefix(l, "+CGDCONT:"))
		if len(parts) < 3 {
			continue
		}
		cidPtr := parseIntPtr(parts[0])
		if cidPtr == nil {
			continue
		}
		pdp := parts[1]
		apn := parts[2]
		apnType := "internet"
		if strings.EqualFold(apn, "ims") {
			apnType = "ims"
		} else if strings.EqualFold(apn, "sos") {
			apnType = "sos"
		}
		cids = append(cids, map[string]any{
			"cid":         *cidPtr,
			"apn":         apn,
			"pdp_type":    pdp,
			"apn_type":    apnType,
			"is_internet": *cidPtr == 1,
		})
		if *cidPtr == 1 {
			activeApn = apn
			activePdp = pdp
		}
	}
	cfg := m.store.Get()
	if cfg.CustomApnOn && cfg.CustomApn != "" {
		activeApn = cfg.CustomApn
		activePdp = cfg.CustomApnPdp
		activeCid = cfg.CustomApnCid
	}
	activeFlag := 0
	if cfg.CustomApnOn {
		activeFlag = 1
	}
	writeJSON(w, map[string]any{
		"success":      true,
		"active":       activeFlag,
		"active_cid":   activeCid,
		"internet_cid": 1,
		"apn": map[string]any{
			"apn":      activeApn,
			"pdp_type": activePdp,
			"cid":      activeCid,
		},
		"cids": cids,
	})
}

func (m *ModemAPI) HandleImei(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPost {
		var body struct {
			Action     string `json:"action"`
			Imei       string `json:"imei"`
			Enabled    bool   `json:"enabled"`
			BackupImei string `json:"backup_imei"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeJSON(w, map[string]any{"success": false, "error": "invalid_json"})
			return
		}
		switch body.Action {
		case "set_imei":
			if !regexp.MustCompile(`^\d{15}$`).MatchString(body.Imei) {
				writeJSON(w, map[string]any{"success": false, "error": "invalid_imei", "detail": "IMEI must be 15 digits"})
				return
			}
			cmd := fmt.Sprintf(`AT+EGMR=1,7,"%s"`, body.Imei)
			if out, err := m.at.Send(cmd, 6*time.Second); err != nil {
				writeJSON(w, map[string]any{"success": false, "error": "imei_write_failed", "detail": out})
				return
			}
			addLog("WARN", "imei", "Updated modem IMEI (reboot required)")
			writeJSON(w, map[string]any{"success": true})
		case "save_backup":
			_ = m.store.Update(func(c *AppConfig) {
				c.BackupImeiOn = body.Enabled
				c.BackupImei = body.BackupImei
			})
			writeJSON(w, map[string]any{"success": true})
		case "reboot":
			go func() {
				time.Sleep(1 * time.Second)
				_ = exec.Command("reboot").Run()
			}()
			writeJSON(w, map[string]any{"success": true})
		default:
			writeJSON(w, map[string]any{"success": false, "error": "unknown_action"})
		}
		return
	}

	out, _ := m.at.Send("AT+GSN", 3*time.Second)
	cfg := m.store.Get()
	writeJSON(w, map[string]any{
		"success":      true,
		"current_imei": firstValueLine(out),
		"backup": map[string]any{
			"enabled": cfg.BackupImeiOn,
			"imei":    cfg.BackupImei,
		},
	})
}

func (m *ModemAPI) HandleRebootOrReconnect(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Action string `json:"action"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)

	if body.Action == "reconnect" {
		_, _ = m.at.Send("AT+COPS=2", 6*time.Second)
		time.Sleep(2 * time.Second)
		if out, err := m.at.Send("AT+COPS=0", 10*time.Second); err != nil {
			writeJSON(w, map[string]any{"success": false, "error": "reconnect_failed", "detail": out})
			return
		}
		addLog("INFO", "modem", "Cellular RF reconnected (AT+COPS)")
		go m.poller.RefreshNow()
		writeJSON(w, map[string]any{"success": true})
		return
	}

	addLog("WARN", "system", "System reboot requested from WebUI")
	go func() {
		time.Sleep(1200 * time.Millisecond)
		_ = exec.Command("sync").Run()
		_ = exec.Command("reboot").Run()
	}()
	writeJSON(w, map[string]any{"success": true})
}

func (m *ModemAPI) HandleAtCommand(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Command string `json:"command"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, map[string]any{"success": false, "error": "invalid_json"})
		return
	}
	cmd := strings.TrimSpace(body.Command)
	if cmd == "" || !strings.HasPrefix(strings.ToUpper(cmd), "AT") {
		writeJSON(w, map[string]any{"success": false, "error": "invalid_command", "detail": "Command must start with AT"})
		return
	}
	out, err := m.at.Send(cmd, 15*time.Second)
	if err != nil {
		writeJSON(w, map[string]any{"success": false, "response": out, "detail": out, "error": err.Error()})
		return
	}
	writeJSON(w, map[string]any{"success": true, "response": out})
}

// --- Helper parsers for Bands / Tower / Scanner ------------------------------

func extractPrefValue(out, key string) string {
	needle := `"` + key + `",`
	for _, raw := range strings.Split(out, "\n") {
		l := strings.TrimSpace(raw)
		if idx := strings.Index(l, needle); idx >= 0 {
			return strings.Trim(strings.TrimSpace(l[idx+len(needle):]), `"`)
		}
	}
	return ""
}

func parseTower4g(out string) (bool, []LteCellCfg) {
	cells := []LteCellCfg{}
	for _, raw := range strings.Split(out, "\n") {
		l := strings.TrimSpace(raw)
		if !strings.HasPrefix(l, "+QNWLOCK:") {
			continue
		}
		parts := splitCSV(strings.TrimPrefix(l, "+QNWLOCK:"))
		if len(parts) < 2 || parts[0] != "common/4g" {
			continue
		}
		cnt, _ := strconv.Atoi(parts[1])
		if cnt <= 0 {
			return false, cells
		}
		for i := 0; i < cnt && 2+i*2+1 < len(parts); i++ {
			earfcn, _ := strconv.Atoi(parts[2+i*2])
			pci, _ := strconv.Atoi(parts[2+i*2+1])
			if earfcn > 0 {
				cells = append(cells, LteCellCfg{Earfcn: earfcn, Pci: pci})
			}
		}
		return len(cells) > 0, cells
	}
	return false, cells
}

func parseTower5g(out string) (bool, *NrCellCfg) {
	for _, raw := range strings.Split(out, "\n") {
		l := strings.TrimSpace(raw)
		if !strings.HasPrefix(l, "+QNWLOCK:") {
			continue
		}
		parts := splitCSV(strings.TrimPrefix(l, "+QNWLOCK:"))
		if len(parts) < 2 || parts[0] != "common/5g" {
			continue
		}
		if len(parts) >= 5 {
			pci, _ := strconv.Atoi(parts[1])
			arfcn, _ := strconv.Atoi(parts[2])
			scs, _ := strconv.Atoi(parts[3])
			band, _ := strconv.Atoi(parts[4])
			if arfcn > 0 {
				return true, &NrCellCfg{Pci: pci, Arfcn: arfcn, Scs: scs, Band: band}
			}
		}
	}
	return false, nil
}

func parseQScanResults(out string) []map[string]any {
	res := []map[string]any{}
	idx := 0
	for _, raw := range strings.Split(out, "\n") {
		l := strings.TrimSpace(raw)
		if !strings.HasPrefix(l, "+QSCAN:") {
			continue
		}
		parts := splitCSV(strings.TrimPrefix(l, "+QSCAN:"))
		if len(parts) < 10 {
			continue
		}
		rat := parts[0]
		mcc, _ := strconv.Atoi(parts[1])
		mnc, _ := strconv.Atoi(parts[2])
		earfcn, _ := strconv.Atoi(parts[3])
		pci, _ := strconv.Atoi(parts[4])
		rsrp, _ := strconv.Atoi(parts[5])
		band := 0
		bw := 0
		if len(parts) >= 12 {
			band, _ = strconv.Atoi(parts[10])
			bw, _ = strconv.Atoi(parts[11])
		}
		idx++
		res = append(res, map[string]any{
			"id":             fmt.Sprintf("cell-%d", idx),
			"networkType":    rat,
			"earfcn":         earfcn,
			"pci":            pci,
			"band":           band,
			"bandwidth":      bw,
			"cellID":         0,
			"tac":            0,
			"signalStrength": rsrp,
			"mcc":            mcc,
			"mnc":            mnc,
			"provider":       plmnName(mcc, mnc),
			"scs":            30,
		})
	}
	return res
}

func parseNeighbourResults(out string) []map[string]any {
	res := []map[string]any{}
	idx := 0
	for _, raw := range strings.Split(out, "\n") {
		l := strings.TrimSpace(raw)
		if !strings.HasPrefix(l, "+QENG:") {
			continue
		}
		parts := splitCSV(strings.TrimPrefix(l, "+QENG:"))
		if len(parts) < 7 {
			continue
		}
		kind := strings.ToLower(parts[0])
		if !strings.Contains(kind, "neighbourcell") {
			continue
		}
		cellType := "intra"
		if strings.Contains(kind, "inter") {
			cellType = "inter"
		}
		rat := parts[1]
		freq, _ := strconv.Atoi(parts[2])
		pci, _ := strconv.Atoi(parts[3])
		rsrq := parseIntPtr(parts[4])
		rsrp := 0
		if v := parseIntPtr(parts[5]); v != nil {
			rsrp = *v
		}
		rssi := parseIntPtr(parts[6])
		var sinr *int
		if len(parts) >= 8 {
			sinr = parseIntPtr(parts[7])
		}
		idx++
		res = append(res, map[string]any{
			"id":             fmt.Sprintf("nb-%d", idx),
			"networkType":    rat,
			"cellType":       cellType,
			"frequency":      freq,
			"pci":            pci,
			"signalStrength": rsrp,
			"rsrq":           rsrq,
			"rssi":           rssi,
			"sinr":           sinr,
		})
	}
	return res
}

func plmnName(mcc, mnc int) string {
	if mcc == 452 {
		switch mnc {
		case 1:
			return "MobiFone"
		case 2:
			return "VinaPhone"
		case 4:
			return "Viettel"
		case 5:
			return "Vietnamobile"
		}
	}
	return fmt.Sprintf("%03d-%02d", mcc, mnc)
}
