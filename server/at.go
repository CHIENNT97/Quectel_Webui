package main

import (
	"bytes"
	"errors"
	"fmt"
	"os"
	"strings"
	"sync"
	"syscall"
	"time"
	"unsafe"
)

// ATBroker owns exclusive serialized access to the Quectel AT device (/dev/smd11).
// Works cleanly on both Qualcomm SMD char devices (/dev/smd11, /dev/at_mdm0) and
// standard USB serial TTYs (/dev/ttyUSB2) using pure Linux syscalls (zero CGO).
type ATBroker struct {
	mu      sync.Mutex
	devPath string
	fd      int
}

const (
	ioctlTCGETS = 0x5401
	ioctlTCSETS = 0x5402

	pollIN   = 0x0001
	pollERR  = 0x0008
	pollHUP  = 0x0010
	pollNVAL = 0x0020
)

type linuxTermios struct {
	Iflag  uint32
	Oflag  uint32
	Cflag  uint32
	Lflag  uint32
	Line   uint8
	Cc     [19]uint8
	Ispeed uint32
	Ospeed uint32
}

type linuxPollFd struct {
	Fd      int32
	Events  int16
	Revents int16
}

func pollReadFd(fd int, timeoutMs int) (bool, error) {
	pfd := linuxPollFd{
		Fd:     int32(fd),
		Events: pollIN,
	}
	r1, _, errno := syscall.Syscall(
		syscall.SYS_POLL,
		uintptr(unsafe.Pointer(&pfd)),
		1,
		uintptr(timeoutMs),
	)
	if errno != 0 {
		if errno == syscall.EINTR {
			return false, nil
		}
		return false, errno
	}
	if r1 == 0 {
		return false, nil
	}
	if pfd.Revents&(pollERR|pollHUP|pollNVAL) != 0 && pfd.Revents&pollIN == 0 {
		return false, fmt.Errorf("poll error revents=0x%x", pfd.Revents)
	}
	return pfd.Revents&pollIN != 0, nil
}

func NewATBroker() *ATBroker {
	return &ATBroker{fd: -1}
}

func (b *ATBroker) findDevice() string {
	if env := strings.TrimSpace(os.Getenv("QWEBUI_AT_DEV")); env != "" {
		return env
	}
	candidates := []string{
		"/dev/smd11",
		"/dev/smd7",
		"/dev/at_mdm0",
		"/dev/ttyUSB2",
		"/dev/ttyUSB3",
		"/dev/mhi_DUN",
	}
	for _, p := range candidates {
		if st, err := os.Stat(p); err == nil && (st.Mode()&os.ModeCharDevice) != 0 {
			return p
		}
	}
	return "/dev/smd11"
}

func (b *ATBroker) openLocked() error {
	if b.fd >= 0 {
		return nil
	}
	if b.devPath == "" {
		b.devPath = b.findDevice()
	}
	// Note: Qualcomm SMD char devices (/dev/smd11) do NOT always support O_NONBLOCK
	// cleanly in smd_pkt_read/write; we open normally with O_RDWR|O_NOCTTY and gate
	// every read via Linux poll(2) so reads NEVER block past our deadline!
	fd, err := syscall.Open(b.devPath, syscall.O_RDWR|syscall.O_NOCTTY, 0)
	if err != nil {
		return fmt.Errorf("open %s: %w", b.devPath, err)
	}

	// Put TTY ports into raw mode if supported (SMD char devices return ENOTTY — safely ignored)
	var t linuxTermios
	if _, _, errno := syscall.Syscall(syscall.SYS_IOCTL, uintptr(fd), ioctlTCGETS, uintptr(unsafe.Pointer(&t))); errno == 0 {
		t.Iflag &^= 0x0001 | 0x0002 | 0x0008 | 0x0020 | 0x0040 | 0x0080 | 0x0100 | 0x0400
		t.Oflag &^= 0x0001
		t.Lflag &^= 0x0008 | 0x0040 | 0x0002 | 0x0001 | 0x8000
		t.Cflag &^= 0x0030 | 0x0100
		t.Cflag |= 0x0030 | 0x0080 | 0x0800
		t.Cc[6] = 1 // VMIN = 1
		t.Cc[5] = 0 // VTIME = 0
		syscall.Syscall(syscall.SYS_IOCTL, uintptr(fd), ioctlTCSETS, uintptr(unsafe.Pointer(&t)))
	}

	b.fd = fd
	addLog("INFO", "at_broker", "Opened AT device "+b.devPath)
	return nil
}

func (b *ATBroker) closeLocked() {
	if b.fd >= 0 {
		_ = syscall.Close(b.fd)
		b.fd = -1
	}
}

func (b *ATBroker) drainLocked() {
	if b.fd < 0 {
		return
	}
	buf := make([]byte, 1024)
	for i := 0; i < 16; i++ {
		ready, err := pollReadFd(b.fd, 5)
		if err != nil || !ready {
			break
		}
		n, rerr := syscall.Read(b.fd, buf)
		if n <= 0 || rerr != nil {
			break
		}
	}
}

// Send executes a single AT command and returns the cleaned response text.
func (b *ATBroker) Send(cmd string, timeout time.Duration) (string, error) {
	b.mu.Lock()
	defer b.mu.Unlock()

	if timeout <= 0 {
		timeout = 4 * time.Second
	}
	if err := b.openLocked(); err != nil {
		return "", err
	}

	b.drainLocked()

	payload := []byte(strings.TrimSpace(cmd) + "\r\n")
	if _, err := syscall.Write(b.fd, payload); err != nil {
		b.closeLocked()
		return "", fmt.Errorf("write %s: %w", cmd, err)
	}

	return b.readUntilDoneLocked(cmd, timeout)
}

// SendSMSRaw sends an AT command that waits for `> ` prompt (like AT+CMGS) and then sends body + Ctrl-Z.
func (b *ATBroker) SendSMSRaw(cmd string, body string, timeout time.Duration) (string, error) {
	b.mu.Lock()
	defer b.mu.Unlock()

	if timeout <= 0 {
		timeout = 20 * time.Second
	}
	if err := b.openLocked(); err != nil {
		return "", err
	}
	b.drainLocked()

	if _, err := syscall.Write(b.fd, []byte(strings.TrimSpace(cmd)+"\r\n")); err != nil {
		b.closeLocked()
		return "", err
	}

	// Wait for '>' prompt (up to 4s)
	promptDeadline := time.Now().Add(4 * time.Second)
	var acc bytes.Buffer
	buf := make([]byte, 512)
	gotPrompt := false
	for time.Now().Before(promptDeadline) {
		remMs := int(time.Until(promptDeadline).Milliseconds())
		if remMs <= 0 {
			break
		}
		if remMs > 200 {
			remMs = 200
		}
		ready, perr := pollReadFd(b.fd, remMs)
		if perr != nil {
			b.closeLocked()
			return "", perr
		}
		if !ready {
			continue
		}
		n, err := syscall.Read(b.fd, buf)
		if n > 0 {
			acc.Write(buf[:n])
			s := acc.String()
			if strings.Contains(s, ">") {
				gotPrompt = true
				break
			}
			if hasATError(s) {
				return strings.TrimSpace(s), errors.New("modem rejected SMS prompt")
			}
		} else if err != nil && err != syscall.EAGAIN && err != syscall.EWOULDBLOCK && err != syscall.EINTR {
			b.closeLocked()
			return "", err
		}
	}

	if !gotPrompt {
		// Send ESC (0x1B) to cancel pending prompt
		_, _ = syscall.Write(b.fd, []byte{0x1B})
		return strings.TrimSpace(acc.String()), errors.New("timeout waiting for SMS prompt")
	}

	// Write message body + Ctrl-Z (0x1A)
	msgBytes := append([]byte(body), 0x1A)
	if _, err := syscall.Write(b.fd, msgBytes); err != nil {
		b.closeLocked()
		return "", err
	}

	return b.readUntilDoneLocked(cmd, timeout)
}

func (b *ATBroker) readUntilDoneLocked(cmd string, timeout time.Duration) (string, error) {
	deadline := time.Now().Add(timeout)
	var acc bytes.Buffer
	buf := make([]byte, 2048)

	for time.Now().Before(deadline) {
		remMs := int(time.Until(deadline).Milliseconds())
		if remMs <= 0 {
			break
		}
		if remMs > 250 {
			remMs = 250
		}
		ready, perr := pollReadFd(b.fd, remMs)
		if perr != nil {
			b.closeLocked()
			return strings.TrimSpace(acc.String()), perr
		}
		if !ready {
			continue
		}
		n, err := syscall.Read(b.fd, buf)
		if n > 0 {
			acc.Write(buf[:n])
			text := acc.String()
			if isATComplete(text) {
				cleaned := cleanATOutput(text, cmd)
				if hasATError(text) {
					return cleaned, errors.New("AT ERROR")
				}
				return cleaned, nil
			}
			continue
		}
		if err != nil && err != syscall.EAGAIN && err != syscall.EWOULDBLOCK && err != syscall.EINTR {
			b.closeLocked()
			return strings.TrimSpace(acc.String()), err
		}
	}

	out := cleanATOutput(acc.String(), cmd)
	if out == "" {
		return "", fmt.Errorf("timeout waiting for %s", cmd)
	}
	return out, fmt.Errorf("timeout waiting for OK on %s", cmd)
}

func isATComplete(s string) bool {
	lines := strings.Split(strings.ReplaceAll(s, "\r", "\n"), "\n")
	for _, raw := range lines {
		l := strings.TrimSpace(raw)
		if l == "OK" || l == "ERROR" || strings.HasPrefix(l, "+CME ERROR:") || strings.HasPrefix(l, "+CMS ERROR:") {
			return true
		}
	}
	return false
}

func hasATError(s string) bool {
	lines := strings.Split(strings.ReplaceAll(s, "\r", "\n"), "\n")
	for _, raw := range lines {
		l := strings.TrimSpace(raw)
		if l == "ERROR" || strings.HasPrefix(l, "+CME ERROR:") || strings.HasPrefix(l, "+CMS ERROR:") {
			return true
		}
	}
	return false
}

func cleanATOutput(raw, cmd string) string {
	cmdUpper := strings.ToUpper(strings.TrimSpace(cmd))
	lines := strings.Split(strings.ReplaceAll(raw, "\r", "\n"), "\n")
	var out []string
	for _, l := range lines {
		t := strings.TrimSpace(l)
		if t == "" {
			continue
		}
		if len(out) == 0 && strings.ToUpper(t) == cmdUpper {
			continue
		}
		out = append(out, t)
	}
	return strings.Join(out, "\n")
}
