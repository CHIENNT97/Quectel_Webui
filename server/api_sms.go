package main

import (
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf16"
)

// ============================================================================
// Native AT SMS Center (UCS2 + GSM7 decode, Send, Delete, Persisted Sent Log)
// ============================================================================

type SmsMessage struct {
	Indexes     []int  `json:"indexes"`
	Index       int    `json:"index,omitempty"`
	Sender      string `json:"sender"`
	Addr        string `json:"addr"`
	DisplayName string `json:"display_name,omitempty"`
	Identity    string `json:"identity,omitempty"`
	Content     string `json:"content"`
	Timestamp   string `json:"timestamp"`
	Time        int64  `json:"time"`
	Direction   string `json:"direction"`
	Status      string `json:"status,omitempty"`
	Storage     string `json:"storage"`
}

type SmsAPI struct {
	mu       sync.Mutex
	at       *ATBroker
	sentPath string
	sentLog  []SmsMessage
}

func NewSmsAPI(at *ATBroker, dataDir string) *SmsAPI {
	s := &SmsAPI{
		at:       at,
		sentPath: filepath.Join(dataDir, "sent_sms.json"),
	}
	s.loadSent()
	return s
}

func (s *SmsAPI) loadSent() {
	b, err := os.ReadFile(s.sentPath)
	if err != nil {
		return
	}
	_ = json.Unmarshal(b, &s.sentLog)
}

func (s *SmsAPI) saveSentLocked() {
	if len(s.sentLog) > 100 {
		s.sentLog = s.sentLog[len(s.sentLog)-100:]
	}
	b, err := json.MarshalIndent(s.sentLog, "", "  ")
	if err == nil {
		_ = writeFileDurable(s.sentPath, b, 0600)
	}
}

func (s *SmsAPI) HandleSms(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPost {
		s.handlePost(w, r)
		return
	}

	// Ensure text mode + UCS2 charset so accented Vietnamese & emoji decode cleanly
	_, _ = s.at.Send("AT+CMGF=1", 3*time.Second)
	_, _ = s.at.Send(`AT+CSCS="UCS2"`, 3*time.Second)

	usedMe, totalMe := 0, 50
	if cpms, err := s.at.Send(`AT+CPMS="ME","ME","ME"`, 4*time.Second); err == nil {
		usedMe, totalMe = parseCPMS(cpms)
	}

	var all []SmsMessage
	if out, err := s.at.Send(`AT+CMGL="ALL"`, 10*time.Second); err == nil {
		all = append(all, parseCMGL(out, "ME")...)
	}

	// Also check SIM storage (SM)
	usedSm, totalSm := 0, 0
	if cpmsSm, err := s.at.Send(`AT+CPMS="SM","SM","SM"`, 4*time.Second); err == nil {
		usedSm, totalSm = parseCPMS(cpmsSm)
		if usedSm > 0 {
			if outSm, err2 := s.at.Send(`AT+CMGL="ALL"`, 8*time.Second); err2 == nil {
				all = append(all, parseCMGL(outSm, "SM")...)
			}
		}
		_, _ = s.at.Send(`AT+CPMS="ME","ME","ME"`, 3*time.Second)
	}

	// Merge locally tracked outbound messages
	s.mu.Lock()
	all = append(all, s.sentLog...)
	s.mu.Unlock()

	if all == nil {
		all = []SmsMessage{}
	}

	writeJSON(w, map[string]any{
		"success":  true,
		"messages": all,
		"storage": map[string]any{
			"used":  usedMe + usedSm,
			"total": totalMe + totalSm,
			"me":    map[string]int{"used": usedMe, "total": totalMe},
			"sm":    map[string]int{"used": usedSm, "total": totalSm},
		},
	})
}

func (s *SmsAPI) handlePost(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Action     string   `json:"action"`
		Phone      string   `json:"phone"`
		Message    string   `json:"message"`
		Storage    string   `json:"storage"`
		Indexes    []int    `json:"indexes"`
		Identities []string `json:"identities"`
		Addr       string   `json:"addr"`
		Index      any      `json:"index"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, map[string]any{"success": false, "error": "invalid_json"})
		return
	}

	switch body.Action {
	case "send":
		phone := strings.TrimSpace(body.Phone)
		msg := strings.TrimSpace(body.Message)
		if phone == "" || msg == "" {
			writeJSON(w, map[string]any{"success": false, "error": "missing_fields"})
			return
		}
		_, _ = s.at.Send("AT+CMGF=1", 3*time.Second)

		var cmd, payload string
		if isPureASCII(msg) {
			_, _ = s.at.Send(`AT+CSCS="GSM"`, 3*time.Second)
			_, _ = s.at.Send("AT+CSMP=17,167,0,0", 3*time.Second)
			cmd = fmt.Sprintf(`AT+CMGS="%s"`, phone)
			payload = msg
		} else {
			_, _ = s.at.Send(`AT+CSCS="UCS2"`, 3*time.Second)
			_, _ = s.at.Send("AT+CSMP=17,167,0,8", 3*time.Second)
			cmd = fmt.Sprintf(`AT+CMGS="%s"`, encodeUCS2Hex(phone))
			payload = encodeUCS2Hex(msg)
		}

		out, err := s.at.SendSMSRaw(cmd, payload, 25*time.Second)
		if err != nil {
			writeJSON(w, map[string]any{"success": false, "error": "send_failed", "detail": out})
			return
		}
		now := time.Now()
		s.mu.Lock()
		s.sentLog = append(s.sentLog, SmsMessage{
			Indexes:     []int{},
			Sender:      phone,
			Addr:        phone,
			DisplayName: phone,
			Identity:    fmt.Sprintf("S%d:%d", len(s.sentLog)+1, now.Unix()),
			Content:     msg,
			Timestamp:   now.Format("01/02/06 15:04:05"),
			Time:        now.Unix(),
			Direction:   "outbound",
			Status:      "success",
			Storage:     "SENT",
		})
		s.saveSentLocked()
		s.mu.Unlock()
		addLog("INFO", "sms", "Sent SMS to "+phone)
		writeJSON(w, map[string]any{"success": true})

	case "delete":
		// Delete SENT log items
		if body.Storage == "SENT" {
			idSet := map[string]bool{}
			for _, id := range body.Identities {
				idSet[id] = true
			}
			s.mu.Lock()
			var kept []SmsMessage
			for _, m := range s.sentLog {
				if !idSet[m.Identity] {
					kept = append(kept, m)
				}
			}
			s.sentLog = kept
			s.saveSentLocked()
			s.mu.Unlock()
			writeJSON(w, map[string]any{"success": true})
			return
		}

		// Delete entire thread by raw addr
		if body.Addr != "" && fmt.Sprint(body.Index) == "ALL" {
			// Delete matching sent log entries
			s.mu.Lock()
			var kept []SmsMessage
			for _, m := range s.sentLog {
				if m.Addr != body.Addr {
					kept = append(kept, m)
				}
			}
			s.sentLog = kept
			s.saveSentLocked()
			s.mu.Unlock()

			// Delete matching ME & SM messages
			_, _ = s.at.Send("AT+CMGF=1", 3*time.Second)
			_, _ = s.at.Send(`AT+CSCS="UCS2"`, 3*time.Second)
			for _, st := range []string{"ME", "SM"} {
				_, _ = s.at.Send(fmt.Sprintf(`AT+CPMS="%s","%s","%s"`, st, st, st), 3*time.Second)
				if out, err := s.at.Send(`AT+CMGL="ALL"`, 8*time.Second); err == nil {
					for _, m := range parseCMGL(out, st) {
						if m.Addr == body.Addr {
							for _, idx := range m.Indexes {
								_, _ = s.at.Send(fmt.Sprintf("AT+CMGD=%d", idx), 4*time.Second)
							}
						}
					}
				}
			}
			_, _ = s.at.Send(`AT+CPMS="ME","ME","ME"`, 3*time.Second)
			writeJSON(w, map[string]any{"success": true})
			return
		}

		// Delete specific indexes on ME or SM
		st := body.Storage
		if st != "SM" {
			st = "ME"
		}
		_, _ = s.at.Send(fmt.Sprintf(`AT+CPMS="%s","%s","%s"`, st, st, st), 3*time.Second)
		for _, idx := range body.Indexes {
			_, _ = s.at.Send(fmt.Sprintf("AT+CMGD=%d", idx), 4*time.Second)
		}
		_, _ = s.at.Send(`AT+CPMS="ME","ME","ME"`, 3*time.Second)
		writeJSON(w, map[string]any{"success": true})

	case "delete_all":
		for _, st := range []string{"ME", "SM"} {
			_, _ = s.at.Send(fmt.Sprintf(`AT+CPMS="%s","%s","%s"`, st, st, st), 3*time.Second)
			_, _ = s.at.Send("AT+CMGD=1,4", 8*time.Second)
		}
		_, _ = s.at.Send(`AT+CPMS="ME","ME","ME"`, 3*time.Second)
		s.mu.Lock()
		s.sentLog = nil
		s.saveSentLocked()
		s.mu.Unlock()
		addLog("WARN", "sms", "Cleared all SMS messages")
		writeJSON(w, map[string]any{"success": true})

	default:
		writeJSON(w, map[string]any{"success": false, "error": "unknown_action"})
	}
}

func parseCPMS(out string) (int, int) {
	for _, raw := range strings.Split(out, "\n") {
		l := strings.TrimSpace(raw)
		if !strings.HasPrefix(l, "+CPMS:") {
			continue
		}
		parts := splitCSV(strings.TrimPrefix(l, "+CPMS:"))
		if len(parts) >= 2 {
			u, _ := strconv.Atoi(parts[0])
			t, _ := strconv.Atoi(parts[1])
			if t == 0 && len(parts) >= 3 {
				u, _ = strconv.Atoi(parts[1])
				t, _ = strconv.Atoi(parts[2])
			}
			return u, t
		}
	}
	return 0, 50
}

func parseCMGL(out, storage string) []SmsMessage {
	var msgs []SmsMessage
	lines := strings.Split(out, "\n")
	for i := 0; i < len(lines); i++ {
		l := strings.TrimSpace(lines[i])
		if !strings.HasPrefix(l, "+CMGL:") {
			continue
		}
		parts := splitCSV(strings.TrimPrefix(l, "+CMGL:"))
		if len(parts) < 3 {
			continue
		}
		idx, _ := strconv.Atoi(parts[0])
		status := strings.ToUpper(parts[1])
		sender := decodeMaybeUCS2(parts[2])
		tsRaw := ""
		if len(parts) >= 5 {
			tsRaw = parts[4]
		}
		// Collect message content lines until next +CMGL or OK
		var bodyLines []string
		for j := i + 1; j < len(lines); j++ {
			nl := strings.TrimSpace(lines[j])
			if strings.HasPrefix(nl, "+CMGL:") || nl == "OK" || nl == "ERROR" {
				i = j - 1
				break
			}
			bodyLines = append(bodyLines, nl)
			if j == len(lines)-1 {
				i = j
			}
		}
		content := decodeMaybeUCS2(strings.Join(bodyLines, "\n"))
		dir := "inbound"
		if strings.Contains(status, "STO ") {
			dir = "outbound"
		}
		tsFormatted, tsUnix := parseSmsTime(tsRaw)
		msgs = append(msgs, SmsMessage{
			Indexes:     []int{idx},
			Index:       idx,
			Sender:      sender,
			Addr:        sender,
			DisplayName: sender,
			Identity:    fmt.Sprintf("%s%d:%d", storage, idx, tsUnix),
			Content:     content,
			Timestamp:   tsFormatted,
			Time:        tsUnix,
			Direction:   dir,
			Storage:     storage,
		})
	}
	return msgs
}

func parseSmsTime(raw string) (string, int64) {
	// Format: "26/12/16,14:30:12+28"
	clean := strings.Trim(strings.TrimSpace(raw), `"`)
	if idx := strings.IndexAny(clean, "+-"); idx > 10 {
		clean = clean[:idx]
	}
	if t, err := time.ParseInLocation("06/01/02,15:04:05", clean, time.Local); err == nil {
		return t.Format("01/02/06 15:04:05"), t.Unix()
	}
	now := time.Now()
	if clean == "" {
		return now.Format("01/02/06 15:04:05"), now.Unix()
	}
	return clean, now.Unix()
}

func isPureASCII(s string) bool {
	for i := 0; i < len(s); i++ {
		if s[i] < 0x20 || s[i] > 0x7E {
			if s[i] != '\n' && s[i] != '\r' {
				return false
			}
		}
	}
	return true
}

func encodeUCS2Hex(s string) string {
	u16 := utf16.Encode([]rune(s))
	buf := make([]byte, len(u16)*2)
	for i, v := range u16 {
		buf[i*2] = byte(v >> 8)
		buf[i*2+1] = byte(v & 0xFF)
	}
	return strings.ToUpper(hex.EncodeToString(buf))
}

func decodeMaybeUCS2(s string) string {
	t := strings.TrimSpace(s)
	if len(t) < 4 || len(t)%4 != 0 {
		return t
	}
	for _, r := range t {
		if !((r >= '0' && r <= '9') || (r >= 'a' && r <= 'f') || (r >= 'A' && r <= 'F')) {
			return t
		}
	}
	raw, err := hex.DecodeString(t)
	if err != nil || len(raw)%2 != 0 {
		return t
	}
	u16 := make([]uint16, len(raw)/2)
	for i := range u16 {
		u16[i] = uint16(raw[i*2])<<8 | uint16(raw[i*2+1])
	}
	return string(utf16.Decode(u16))
}
