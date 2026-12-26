package main

import (
	"encoding/binary"
	"encoding/json"
	"fmt"
	"net"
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
// Network APIs: LAN IP (mobileap_cfg.xml), Web Port, Ethernet, LAN Devices,
// TTL/HL (iptables), MTU (ip link), Custom DNS (dnsmasq.conf)
// ============================================================================

const (
	mobileapCfgPath = "/etc/data/mobileap_cfg.xml"
	dnsmasqConfPath = "/etc/data/dnsmasq.conf"
	dnsStartMarker  = "# qwebui-dns-start"
	dnsEndMarker    = "# qwebui-dns-end"
)

type NetworkAPI struct {
	store        *ConfigStore
	onPortChange func(httpPort, httpsPort int)
}

func NewNetworkAPI(store *ConfigStore, onPortChange func(int, int)) *NetworkAPI {
	return &NetworkAPI{store: store, onPortChange: onPortChange}
}

// --- LAN IP Config (/etc/data/mobileap_cfg.xml) ------------------------------

func (n *NetworkAPI) HandleLanConfig(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPost {
		var body struct {
			Ipaddr string `json:"ipaddr"`
			Prefix int    `json:"prefix"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeJSON(w, map[string]any{"success": false, "error": "no_body"})
			return
		}
		ipStr := strings.TrimSpace(body.Ipaddr)
		prefix := body.Prefix
		if prefix < 16 || prefix > 30 {
			writeJSON(w, map[string]any{"success": false, "error": "invalid_prefix"})
			return
		}
		ip := net.ParseIP(ipStr).To4()
		if ip == nil {
			writeJSON(w, map[string]any{"success": false, "error": "invalid_ipaddr"})
			return
		}
		if !isPrivateIPv4(ip, prefix) {
			writeJSON(w, map[string]any{"success": false, "error": "invalid_private_address"})
			return
		}
		ipNum := binary.BigEndian.Uint32(ip)
		mask := uint32(0xffffffff) << uint(32-prefix)
		network := ipNum & mask
		broadcast := network | ^mask
		if ipNum == network || ipNum == broadcast {
			writeJSON(w, map[string]any{"success": false, "error": "invalid_host_in_subnet"})
			return
		}

		curIp, curPrefix := readCurrentLanIP()
		if curIp == ipStr && curPrefix == prefix {
			writeJSON(w, map[string]any{"success": true, "apply_in_progress": false})
			return
		}

		// Compute valid DHCP pool inside the new subnet
		startNum := network + 20
		endNum := network + 60
		if broadcast-network < 80 {
			startNum = network + 2
			endNum = broadcast - 1
		}
		if startNum <= ipNum && ipNum <= endNum {
			if ipNum+1 < broadcast {
				startNum = ipNum + 1
			}
		}
		if startNum >= broadcast {
			startNum = network + 1
		}
		if endNum >= broadcast {
			endNum = broadcast - 1
		}

		maskStr := uint32ToIP(mask)
		startStr := uint32ToIP(startNum)
		endStr := uint32ToIP(endNum)

		if err := updateMobileapXML(ipStr, maskStr, startStr, endStr); err != nil {
			writeJSON(w, map[string]any{"success": false, "error": "lan_save_failed", "detail": err.Error()})
			return
		}

		addLog("WARN", "lan", fmt.Sprintf("Updated LAN IP to %s/%d (DHCP %s-%s), rebooting", ipStr, prefix, startStr, endStr))
		go func() {
			time.Sleep(2500 * time.Millisecond)
			_ = exec.Command("sync").Run()
			_ = exec.Command("reboot").Run()
		}()

		writeJSON(w, map[string]any{
			"success":                   true,
			"apply_in_progress":         true,
			"new_ipaddr":                ipStr,
			"prefix":                    prefix,
			"disconnect_window_seconds": 60,
			"carrier_bounce":            false,
		})
		return
	}

	ip, prefix := readCurrentLanIP()
	writeJSON(w, map[string]any{
		"success": true,
		"ipaddr":  ip,
		"prefix":  prefix,
	})
}

func (n *NetworkAPI) HandleRebootAck(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, map[string]any{"success": true})
}

func readCurrentLanIP() (string, int) {
	// Prefer live bridge0 IPv4
	if iface, err := net.InterfaceByName("bridge0"); err == nil {
		if addrs, err2 := iface.Addrs(); err2 == nil {
			for _, a := range addrs {
				if ipNet, ok := a.(*net.IPNet); ok {
					if v4 := ipNet.IP.To4(); v4 != nil {
						ones, _ := ipNet.Mask.Size()
						return v4.String(), ones
					}
				}
			}
		}
	}
	// Fallback: mobileap_cfg.xml
	if b, err := os.ReadFile(mobileapCfgPath); err == nil {
		txt := string(b)
		if m := regexp.MustCompile(`<APIPAddr>([^<]+)</APIPAddr>`).FindStringSubmatch(txt); len(m) == 2 {
			return strings.TrimSpace(m[1]), 24
		}
	}
	return "192.168.225.1", 24
}

func updateMobileapXML(ip, mask, dhcpStart, dhcpEnd string) error {
	b, err := os.ReadFile(mobileapCfgPath)
	if err != nil {
		return err
	}
	txt := string(b)
	txt = regexp.MustCompile(`<APIPAddr>[^<]*</APIPAddr>`).ReplaceAllString(txt, "<APIPAddr>"+ip+"</APIPAddr>")
	txt = regexp.MustCompile(`<SubNetMask>[^<]*</SubNetMask>`).ReplaceAllString(txt, "<SubNetMask>"+mask+"</SubNetMask>")
	txt = regexp.MustCompile(`<StartIP>[^<]*</StartIP>`).ReplaceAllString(txt, "<StartIP>"+dhcpStart+"</StartIP>")
	txt = regexp.MustCompile(`<EndIP>[^<]*</EndIP>`).ReplaceAllString(txt, "<EndIP>"+dhcpEnd+"</EndIP>")

	return writeFileDurable(mobileapCfgPath, []byte(txt), 0644)
}

func isPrivateIPv4(ip net.IP, prefix int) bool {
	n := binary.BigEndian.Uint32(ip)
	mask := uint32(0xffffffff) << uint(32-prefix)
	netw := n & mask
	blocks := [][2]uint32{
		{0x0a000000, 8},
		{0xac100000, 12},
		{0xc0a80000, 16},
	}
	for _, blk := range blocks {
		if uint32(prefix) < blk[1] {
			continue
		}
		bm := uint32(0xffffffff) << (32 - blk[1])
		if (netw & bm) == blk[0] {
			return true
		}
	}
	return false
}

func uint32ToIP(n uint32) string {
	b := make([]byte, 4)
	binary.BigEndian.PutUint32(b, n)
	return net.IP(b).String()
}

// --- Web Port Config ---------------------------------------------------------

func (n *NetworkAPI) HandleWebPort(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPost {
		var body struct {
			HttpPort  int `json:"http_port"`
			HttpsPort int `json:"https_port"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeJSON(w, map[string]any{"success": false, "error": "invalid_json"})
			return
		}
		if body.HttpPort < 1 || body.HttpPort > 65535 || body.HttpsPort < 1 || body.HttpsPort > 65535 || body.HttpPort == body.HttpsPort {
			writeJSON(w, map[string]any{"success": false, "error": "invalid_ports"})
			return
		}
		cfg := n.store.Get()
		changed := cfg.HttpPort != body.HttpPort || cfg.HttpsPort != body.HttpsPort
		if err := n.store.Update(func(c *AppConfig) {
			c.HttpPort = body.HttpPort
			c.HttpsPort = body.HttpsPort
		}); err != nil {
			writeJSON(w, map[string]any{"success": false, "error": "save_failed", "detail": err.Error()})
			return
		}
		writeJSON(w, map[string]any{
			"success":           true,
			"apply_in_progress": changed,
			"http_port":         body.HttpPort,
			"https_port":        body.HttpsPort,
		})
		if changed && n.onPortChange != nil {
			go func() {
				time.Sleep(1200 * time.Millisecond)
				n.onPortChange(body.HttpPort, body.HttpsPort)
			}()
		}
		return
	}

	cfg := n.store.Get()
	writeJSON(w, map[string]any{
		"success":    true,
		"http_port":  cfg.HttpPort,
		"https_port": cfg.HttpsPort,
		"listening":  map[string]bool{"http": true, "https": true},
	})
}

// --- Ethernet (ethtool eth0) -------------------------------------------------

func (n *NetworkAPI) HandleEthernet(w http.ResponseWriter, r *http.Request) {
	if _, err := os.Stat("/sys/class/net/eth0"); err != nil {
		writeJSON(w, map[string]any{
			"success":           true,
			"interface_present": false,
			"link_status":       "down",
			"speed":             "Unknown",
			"duplex":            "Unknown",
			"auto_negotiation":  "off",
			"speed_limit":       "auto",
		})
		return
	}

	if r.Method == http.MethodPost {
		var body struct {
			SpeedLimit string `json:"speed_limit"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		var args []string
		switch body.SpeedLimit {
		case "100":
			args = []string{"-s", "eth0", "speed", "100", "duplex", "full", "autoneg", "on"}
		case "1000":
			args = []string{"-s", "eth0", "speed", "1000", "duplex", "full", "autoneg", "on"}
		case "2500":
			args = []string{"-s", "eth0", "speed", "2500", "duplex", "full", "autoneg", "on"}
		default:
			args = []string{"-s", "eth0", "autoneg", "on"}
		}
		if out, err := exec.Command("ethtool", args...).CombinedOutput(); err != nil {
			writeJSON(w, map[string]any{"success": false, "error": "ethtool_failed", "detail": strings.TrimSpace(string(out))})
			return
		}
		writeJSON(w, map[string]any{"success": true, "disconnect_window_seconds": 6})
		return
	}

	out, _ := exec.Command("ethtool", "eth0").CombinedOutput()
	txt := string(out)
	link := "down"
	if strings.Contains(txt, "Link detected: yes") {
		link = "up"
	}
	speed := extractEthtoolField(txt, "Speed:")
	duplex := extractEthtoolField(txt, "Duplex:")
	autoneg := extractEthtoolField(txt, "Auto-negotiation:")
	supports2500 := strings.Contains(txt, "2500base")

	writeJSON(w, map[string]any{
		"success":           true,
		"interface_present": true,
		"link_status":       link,
		"speed":             speed,
		"duplex":            duplex,
		"auto_negotiation":  autoneg,
		"speed_limit":       "auto",
		"supports_2500":     supports2500,
	})
}

func extractEthtoolField(txt, key string) string {
	for _, line := range strings.Split(txt, "\n") {
		l := strings.TrimSpace(line)
		if strings.HasPrefix(l, key) {
			return strings.TrimSpace(strings.TrimPrefix(l, key))
		}
	}
	return "Unknown"
}

// --- Connected LAN Devices (/var/run/data/dnsmasq.leases + /proc/net/arp) ----

func (n *NetworkAPI) HandleLanDevices(w http.ResponseWriter, r *http.Request) {
	byMac := map[string]map[string]string{}

	leaseFiles := []string{"/var/run/data/dnsmasq.leases", "/tmp/dhcp.leases", "/var/lib/misc/dnsmasq.leases"}
	for _, path := range leaseFiles {
		if b, err := os.ReadFile(path); err == nil {
			for _, line := range strings.Split(string(b), "\n") {
				f := strings.Fields(line)
				if len(f) >= 4 {
					mac := strings.ToLower(f[1])
					ip := f[2]
					host := f[3]
					if host == "*" {
						host = ""
					}
					byMac[mac] = map[string]string{"mac": mac, "ip": ip, "hostname": host}
				}
			}
		}
	}

	if b, err := os.ReadFile("/proc/net/arp"); err == nil {
		lines := strings.Split(string(b), "\n")
		for i := 1; i < len(lines); i++ {
			f := strings.Fields(lines[i])
			if len(f) >= 6 && f[3] != "00:00:00:00:00:00" {
				mac := strings.ToLower(f[3])
				ip := f[0]
				if existing, ok := byMac[mac]; ok {
					if existing["ip"] == "" {
						existing["ip"] = ip
					}
				} else {
					byMac[mac] = map[string]string{"mac": mac, "ip": ip, "hostname": ""}
				}
			}
		}
	}

	devices := make([]map[string]string, 0, len(byMac))
	for _, d := range byMac {
		devices = append(devices, d)
	}
	writeJSON(w, map[string]any{"success": true, "devices": devices})
}

// --- TTL / Hop Limit (iptables / ip6tables mangle — all interfaces) ----------

const (
	ttlChainV4 = "QWEBUI_TTL"
	ttlChainV6 = "QWEBUI_HL"
)

var (
	ttlMu         sync.Mutex
	hlUnsupported bool
)

func ApplyTtlRules(ttl, hl int) error {
	ttlMu.Lock()
	defer ttlMu.Unlock()
	hlUnsupported = false
	return applyTtlRulesLocked(ttl, hl)
}

// EnsureTtlRules verifies that active TTL/HL mangle rules are still installed
// (e.g. after QCMAP / cellular / USB / Ethernet interface resets) and re-applies
// them if missing.
func EnsureTtlRules(ttl, hl int) {
	if ttl <= 0 && hl <= 0 {
		return
	}
	ttlMu.Lock()
	defer ttlMu.Unlock()

	needReapply := false
	if ttl > 0 {
		if _, err := exec.LookPath("iptables"); err == nil {
			ttlStr := strconv.Itoa(ttl)
			if exec.Command("iptables", "-t", "mangle", "-C", "POSTROUTING", "!", "-o", "lo", "-j", ttlChainV4).Run() != nil ||
				exec.Command("iptables", "-t", "mangle", "-C", "PREROUTING", "!", "-i", "lo", "-j", ttlChainV4).Run() != nil ||
				exec.Command("iptables", "-t", "mangle", "-C", ttlChainV4, "-j", "TTL", "--ttl-set", ttlStr).Run() != nil {
				needReapply = true
			}
		}
	}
	if hl > 0 && !hlUnsupported {
		if _, err := exec.LookPath("ip6tables"); err == nil {
			hlStr := strconv.Itoa(hl)
			if exec.Command("ip6tables", "-t", "mangle", "-C", "POSTROUTING", "!", "-o", "lo", "-j", ttlChainV6).Run() != nil ||
				exec.Command("ip6tables", "-t", "mangle", "-C", "PREROUTING", "!", "-i", "lo", "-j", ttlChainV6).Run() != nil ||
				exec.Command("ip6tables", "-t", "mangle", "-C", ttlChainV6, "-j", "HL", "--hl-set", hlStr).Run() != nil {
				needReapply = true
			}
		}
	}

	if needReapply {
		if err := applyTtlRulesLocked(ttl, hl); err != nil {
			addLog("WARN", "ttl", "Failed to restore TTL/HL rules: "+err.Error())
		} else {
			addLog("INFO", "ttl", fmt.Sprintf("Restored TTL=%d HL=%d across all interfaces", ttl, hl))
		}
	}
}

func applyTtlRulesLocked(ttl, hl int) error {
	// Best-effort load netfilter TTL/HL modules if not built into kernel
	if ttl > 0 || hl > 0 {
		if _, err := exec.LookPath("modprobe"); err == nil {
			for _, mod := range []string{"xt_HL", "ipt_TTL", "ip6t_HL"} {
				_ = exec.Command("modprobe", mod).Run()
			}
		}
	}

	// Clean any legacy comment-based rules from older versions
	cleanIptablesByComment("iptables", "POSTROUTING", "qwebui_ttl")
	cleanIptablesByComment("iptables", "PREROUTING", "qwebui_ttl")
	cleanIptablesByComment("ip6tables", "POSTROUTING", "qwebui_hl")
	cleanIptablesByComment("ip6tables", "PREROUTING", "qwebui_hl")

	var v4Err, v6Err error

	// IPv4 TTL across all non-loopback interfaces (WAN rmnet*, LAN bridge0, eth0, usb0, wlan0, ...)
	if _, err := exec.LookPath("iptables"); err == nil {
		cleanMangleChain("iptables", ttlChainV4, ttl == 0)
		if ttl > 0 {
			v4Err = installMangleTtlChain("iptables", ttlChainV4, "TTL", "--ttl-set", ttl)
		}
	} else if ttl > 0 {
		v4Err = fmt.Errorf("iptables not found")
	}

	// Set kernel default IPv4 TTL for locally originated packets (best-effort)
	if ttl > 0 {
		_ = os.WriteFile("/proc/sys/net/ipv4/ip_default_ttl", []byte(strconv.Itoa(ttl)+"\n"), 0644)
	} else {
		_ = os.WriteFile("/proc/sys/net/ipv4/ip_default_ttl", []byte("64\n"), 0644)
	}

	// IPv6 Hop Limit across all non-loopback interfaces
	if _, err := exec.LookPath("ip6tables"); err == nil {
		cleanMangleChain("ip6tables", ttlChainV6, hl == 0)
		if hl > 0 {
			v6Err = installMangleTtlChain("ip6tables", ttlChainV6, "HL", "--hl-set", hl)
			if v6Err != nil {
				hlUnsupported = true
				addLog("WARN", "ttl", "IPv6 HL rule failed (kernel may lack ip6t_HL): "+v6Err.Error())
			}
		}
	} else if hl > 0 {
		hlUnsupported = true
		v6Err = fmt.Errorf("ip6tables not found")
	}

	if v4Err != nil {
		return v4Err
	}
	// If only IPv6 HL was requested (ttl == 0) and it failed, report the error
	if ttl == 0 && hl > 0 && v6Err != nil {
		return v6Err
	}
	return nil
}

func cleanMangleChain(bin, chain string, deleteChain bool) {
	for _, hook := range []struct {
		name string
		flag string
	}{
		{"POSTROUTING", "-o"},
		{"PREROUTING", "-i"},
	} {
		// Remove both "! -o/i lo" and bare "-j chain" jumps if any exist
		for i := 0; i < 8; i++ {
			if exec.Command(bin, "-t", "mangle", "-D", hook.name, "!", hook.flag, "lo", "-j", chain).Run() != nil {
				break
			}
		}
		for i := 0; i < 8; i++ {
			if exec.Command(bin, "-t", "mangle", "-D", hook.name, "-j", chain).Run() != nil {
				break
			}
		}
	}
	_ = exec.Command(bin, "-t", "mangle", "-F", chain).Run()
	if deleteChain {
		_ = exec.Command(bin, "-t", "mangle", "-X", chain).Run()
	}
}

func installMangleTtlChain(bin, chain, target, flag string, val int) error {
	_ = exec.Command(bin, "-t", "mangle", "-N", chain).Run()
	_ = exec.Command(bin, "-t", "mangle", "-F", chain).Run()

	valStr := strconv.Itoa(val)
	if out, err := exec.Command(bin, "-t", "mangle", "-A", chain, "-j", target, flag, valStr).CombinedOutput(); err != nil {
		return fmt.Errorf("%s %s failed: %s", bin, target, strings.TrimSpace(string(out)))
	}
	if out, err := exec.Command(bin, "-t", "mangle", "-I", "POSTROUTING", "1", "!", "-o", "lo", "-j", chain).CombinedOutput(); err != nil {
		return fmt.Errorf("%s POSTROUTING hook failed: %s", bin, strings.TrimSpace(string(out)))
	}
	if out, err := exec.Command(bin, "-t", "mangle", "-I", "PREROUTING", "1", "!", "-i", "lo", "-j", chain).CombinedOutput(); err != nil {
		return fmt.Errorf("%s PREROUTING hook failed: %s", bin, strings.TrimSpace(string(out)))
	}
	return nil
}

func cleanIptablesByComment(bin, hook, tag string) {
	out, err := exec.Command(bin, "-t", "mangle", "-S", hook).CombinedOutput()
	if err != nil {
		return
	}
	for _, line := range strings.Split(string(out), "\n") {
		if strings.Contains(line, tag) && strings.HasPrefix(line, "-A ") {
			args := append([]string{"-t", "mangle", "-D"}, strings.Fields(strings.TrimPrefix(line, "-A "))...)
			// Strip quotes around comment
			for i := range args {
				args[i] = strings.Trim(args[i], `"`)
			}
			_ = exec.Command(bin, args...).Run()
		}
	}
}

func (n *NetworkAPI) HandleTtl(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPost {
		var body struct {
			Ttl int `json:"ttl"`
			Hl  int `json:"hl"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeJSON(w, map[string]any{"success": false, "error": "invalid_json"})
			return
		}
		if body.Ttl < 0 || body.Ttl > 255 || body.Hl < 0 || body.Hl > 255 {
			writeJSON(w, map[string]any{"success": false, "error": "invalid_range"})
			return
		}
		if err := ApplyTtlRules(body.Ttl, body.Hl); err != nil {
			addLog("ERROR", "ttl", fmt.Sprintf("Failed to apply TTL=%d HL=%d: %v", body.Ttl, body.Hl, err))
			writeJSON(w, map[string]any{"success": false, "error": "ttl_apply_failed", "detail": err.Error()})
			return
		}
		_ = n.store.Update(func(c *AppConfig) {
			c.TtlEnabled = body.Ttl > 0 || body.Hl > 0
			c.TtlValue = body.Ttl
			c.HlValue = body.Hl
		})
		addLog("INFO", "ttl", fmt.Sprintf("Applied TTL=%d HL=%d across all interfaces", body.Ttl, body.Hl))
		writeJSON(w, map[string]any{"success": true})
		return
	}

	cfg := n.store.Get()
	writeJSON(w, map[string]any{
		"success":    true,
		"is_enabled": cfg.TtlEnabled,
		"ttl":        cfg.TtlValue,
		"hl":         cfg.HlValue,
		"autostart":  true,
	})
}

// --- WAN MTU (ip link set) ---------------------------------------------------

func ApplyMtu(mtu int) error {
	if mtu < 576 || mtu > 1500 {
		return fmt.Errorf("invalid MTU %d", mtu)
	}
	return exec.Command("ip", "link", "set", "dev", "rmnet_data0", "mtu", strconv.Itoa(mtu)).Run()
}

func readCurrentMtu() int {
	if b, err := os.ReadFile("/sys/class/net/rmnet_data0/mtu"); err == nil {
		if v, err2 := strconv.Atoi(strings.TrimSpace(string(b))); err2 == nil {
			return v
		}
	}
	return 1500
}

func (n *NetworkAPI) HandleMtu(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPost {
		var body struct {
			Mtu any `json:"mtu"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeJSON(w, map[string]any{"success": false, "error": "invalid_json"})
			return
		}
		if fmt.Sprint(body.Mtu) == "disable" {
			_ = ApplyMtu(1500)
			_ = n.store.Update(func(c *AppConfig) { c.MtuEnabled = false; c.MtuValue = 1500 })
			writeJSON(w, map[string]any{"success": true})
			return
		}
		val, err := strconv.Atoi(fmt.Sprint(body.Mtu))
		if err != nil || val < 576 || val > 1500 {
			writeJSON(w, map[string]any{"success": false, "error": "invalid_mtu"})
			return
		}
		if err := ApplyMtu(val); err != nil {
			writeJSON(w, map[string]any{"success": false, "error": "mtu_failed", "detail": err.Error()})
			return
		}
		_ = n.store.Update(func(c *AppConfig) { c.MtuEnabled = true; c.MtuValue = val })
		addLog("INFO", "mtu", fmt.Sprintf("Set rmnet_data0 MTU=%d", val))
		writeJSON(w, map[string]any{"success": true})
		return
	}

	cfg := n.store.Get()
	writeJSON(w, map[string]any{
		"success":       true,
		"is_enabled":    cfg.MtuEnabled,
		"current_value": readCurrentMtu(),
	})
}

// --- Custom DNS (/etc/data/dnsmasq.conf) -------------------------------------

func ApplyCustomDns(enabled, ignoreCarrier bool, servers []string) error {
	b, _ := os.ReadFile(dnsmasqConfPath)
	txt := string(b)

	// Strip previous managed block
	reBlock := regexp.MustCompile(`(?s)\n?` + regexp.QuoteMeta(dnsStartMarker) + `.*?` + regexp.QuoteMeta(dnsEndMarker) + `\n?`)
	txt = strings.TrimRight(reBlock.ReplaceAllString(txt, ""), "\n") + "\n"

	if enabled && len(servers) > 0 {
		var block strings.Builder
		block.WriteString("\n" + dnsStartMarker + "\n")
		if ignoreCarrier {
			block.WriteString("no-resolv\n")
		}
		for _, srv := range servers {
			s := strings.TrimSpace(srv)
			if net.ParseIP(s) != nil {
				block.WriteString("server=" + s + "\n")
			}
		}
		block.WriteString(dnsEndMarker + "\n")
		txt += block.String()
	}

	if err := writeFileDurable(dnsmasqConfPath, []byte(txt), 0644); err != nil {
		return err
	}
	_ = exec.Command("killall", "-HUP", "dnsmasq").Run()
	return nil
}

func (n *NetworkAPI) HandleCustomDns(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPost {
		var body struct {
			Action        string `json:"action"`
			Enabled       bool   `json:"enabled"`
			IgnoreCarrier bool   `json:"ignore_carrier"`
			Servers       string `json:"servers"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeJSON(w, map[string]any{"success": false, "error": "invalid_json"})
			return
		}
		if body.Action == "clear" {
			_ = ApplyCustomDns(false, false, nil)
			_ = n.store.Update(func(c *AppConfig) { c.DnsEnabled = false; c.DnsServers = nil })
			writeJSON(w, map[string]any{"success": true})
			return
		}
		var list []string
		for _, s := range strings.Split(body.Servers, ",") {
			s = strings.TrimSpace(s)
			if net.ParseIP(s) != nil {
				list = append(list, s)
			}
		}
		if err := ApplyCustomDns(body.Enabled, body.IgnoreCarrier, list); err != nil {
			writeJSON(w, map[string]any{"success": false, "error": "dns_save_failed", "detail": err.Error()})
			return
		}
		_ = n.store.Update(func(c *AppConfig) {
			c.DnsEnabled = body.Enabled
			c.DnsIgnoreCarr = body.IgnoreCarrier
			c.DnsServers = list
		})
		addLog("INFO", "dns", fmt.Sprintf("Custom DNS enabled=%v servers=%v", body.Enabled, list))
		writeJSON(w, map[string]any{"success": true})
		return
	}

	cfg := n.store.Get()
	upstream := cfg.DnsServers
	if !cfg.DnsEnabled || len(upstream) == 0 {
		upstream = readResolvNameservers()
	}
	servers := cfg.DnsServers
	if servers == nil {
		servers = []string{}
	}
	writeJSON(w, map[string]any{
		"success":         true,
		"enabled":         cfg.DnsEnabled,
		"ignoreCarrier":   cfg.DnsIgnoreCarr,
		"servers":         servers,
		"available":       true,
		"currentUpstream": upstream,
	})
}

func readResolvNameservers() []string {
	var out []string
	if b, err := os.ReadFile("/etc/resolv.conf"); err == nil {
		for _, line := range strings.Split(string(b), "\n") {
			f := strings.Fields(line)
			if len(f) >= 2 && f[0] == "nameserver" {
				out = append(out, f[1])
			}
		}
	}
	return out
}

// ensureWanBlock installs minimal iptables/ip6tables rules blocking cellular WAN (rmnet+)
// access to the WebUI HTTP/HTTPS ports, keeping LAN/USB/Ethernet access unrestricted.
func ensureWanBlock(httpPort, httpsPort int) {
	ports := []int{httpPort, httpsPort}
	for _, bin := range []string{"iptables", "ip6tables"} {
		if _, err := exec.LookPath(bin); err != nil {
			continue
		}
		_ = exec.Command(bin, "-N", "QWEBUI_FW").Run()
		_ = exec.Command(bin, "-F", "QWEBUI_FW").Run()
		if exec.Command(bin, "-C", "INPUT", "-j", "QWEBUI_FW").Run() != nil {
			_ = exec.Command(bin, "-I", "INPUT", "1", "-j", "QWEBUI_FW").Run()
		}
		for _, p := range ports {
			if p > 0 {
				_ = exec.Command(bin, "-A", "QWEBUI_FW", "-i", "rmnet+", "-p", "tcp", "--dport", strconv.Itoa(p), "-j", "DROP").Run()
			}
		}
	}
}
