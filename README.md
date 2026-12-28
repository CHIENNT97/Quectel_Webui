<div align="center">
  <img src="public/favicon.svg" alt="Quectel 5G WebUI" width="84" />
  <h1>Quectel 5G WebUI (Standalone)</h1>
  <p>Hệ thống quản trị modem 5G Quectel <strong>độc lập 100%</strong> — chỉ 1 file thực thi ARMv7 duy nhất (~7.5 MB) tích hợp sẵn Web Server HTTPS, AT Broker & giao diện React siêu mượt</p>

  ![Go](https://img.shields.io/badge/Go-1.24%20Static%20ARMv7-00ADD8?style=flat-square)
  ![React](https://img.shields.io/badge/React-19%20Embedded-61DAFB?style=flat-square)
  ![Tailwind](https://img.shields.io/badge/Tailwind-v4-06B6D4?style=flat-square)
  ![Platform](https://img.shields.io/badge/Quectel-RM502Q%20%7C%20RM520N-orange?style=flat-square)
</div>

---

## Hình ảnh giao diện

<p align="center">
  <img src="docs/screenshots/dashboard.png" alt="Tổng quan 5G — Nền công nghệ 5G" width="100%" />
</p>

| Trạng thái nhanh (chưa đăng nhập) | Thiết lập mật khẩu lần đầu |
|:---:|:---:|
| <img src="docs/screenshots/overview.png" alt="Trạng thái nhanh" /> | <img src="docs/screenshots/setup.png" alt="Thiết lập mật khẩu" /> |

<p align="center">
  <img src="docs/screenshots/network.png" alt="IP Web, Mạng, TTL toàn cổng và DNS" width="100%" />
</p>

### Bộ sưu tập Hình nền & Tùy chỉnh độ đậm UI

| Tết Nguyên Đán *(kèm menu chọn nền & độ đậm UI)* | Giáng Sinh |
|:---:|:---:|
| <img src="docs/screenshots/theme-tet.png" alt="Nền Tết Nguyên Đán" /> | <img src="docs/screenshots/theme-christmas.png" alt="Nền Giáng Sinh" /> |

| Cờ Việt Nam | Lễ Tình Yêu |
|:---:|:---:|
| <img src="docs/screenshots/theme-vn.png" alt="Nền Cờ Việt Nam" /> | <img src="docs/screenshots/theme-valentine.png" alt="Nền Lễ Tình Yêu" /> |

---

## Tại sao chọn bản Độc lập (Standalone)?

- **100% Độc lập — Không phụ thuộc bất kỳ nguồn bên thứ 3 nào:** Không cần Entware (`/opt`), không cần `lighttpd`, không cần `jq`, không cần `curl`, không cần cài nền tảng web nào trước.
- **Cài thẳng lên card mới tinh / card trắng không cần SIM hay Internet trên card:** Chỉ cần cắm USB ADB vào máy tính Windows, chạy **1 dòng lệnh** — xong trong **5 giây**, không cần khởi động lại card!
- **Kiến trúc 1 file duy nhất (`qwebui-armv7` ~7.5 MB):** Toàn bộ backend Go (HTTP/HTTPS tự ký TLS, AT port broker trực tiếp `/dev/smd11`, bộ đo sóng/ping nền, SMS UCS2 Tiếng Việt, quản lý LAN IP/DNS/TTL/MTU, Cloudflare Speedtest) và frontend Vite + React đều được đóng gói vào **1 binary tĩnh duy nhất**.
- **Siêu nhẹ & chuyển tab tức thì (0ms):** Tiêu thụ chỉ ~10–15 MB RAM, Keep-Alive + SWR cache giúp không treo trình duyệt trên CPU của modem.
- **Tự bảo vệ WAN:** Tự động thêm luật tường lửa `QWEBUI_FW` chặn truy cập trái phép từ mạng di động (`rmnet+`), chỉ cho phép truy cập từ mạng LAN/USB/Ethernet.

---

## Tính năng đầy đủ

- **Thiết lập mật khẩu lần đầu ngay trên Web:** Cài xong mở trình duyệt đặt mật khẩu quản trị ngay, có nút đổi mật khẩu Web & SSH và lệnh đặt lại mật khẩu qua ADB nếu quên.
- **Song ngữ Tiếng Việt (mặc định) / English** + **6 hình nền tùy chọn** *(Công nghệ 5G, Tết Nguyên Đán, Giáng Sinh, Cờ Việt Nam, Lễ Tình Yêu, Tối giản)* + **chỉnh độ đậm/mờ nền UI (25%–100%)** + **OLED Dark / Crisp Light** + **5 màu chủ đạo**.
- **Tổng quan trực quan:** Nhà mạng, 5G NSA/SA / 4G LTE, 5 vạch sóng, 4 thẻ KPI (Sóng, Ping, Nhiệt độ/CPU/RAM, Lưu lượng), chi tiết trạm 4G LTE & 5G NR (RSRP/RSRQ/SINR, PCI, EARFCN, 4 ăng-ten), Cộng gộp sóng mang (CA), Sparkline Ping, Lịch sử sóng, Sự kiện mạng & WAN IP/APN/DNS.
- **Khóa Band & Khóa Trạm:** Khóa 4G LTE / 5G NSA / 5G SA + Band Failover; Khóa trạm LTE (tối đa 3 cell) & 5G SA + giữ khóa sau khi khởi động lại + Tower Failover.
- **Quét Trạm phát:** Quét toàn dải (`AT+QSCAN`) & quét trạm lân cận nhanh (`AT+QENG`), hỗ trợ khóa trạm 1 chạm.
- **Di động & SIM:** Chế độ mạng, 5G NSA/SA, khe SIM 1/2, CFUN/Chế độ máy bay, Roaming, quản lý APN, đọc/ghi IMEI, Kết nối lại sóng & Reboot.
- **Tin nhắn SMS:** Đọc/gửi SMS Tiếng Việt có dấu (UCS2 Unicode) & ASCII, xem theo hội thoại, tìm kiếm, xóa tin/hội thoại/tất cả, theo dõi bộ nhớ SIM/Modem.
- **IP Web, Mạng & DNS:** Đổi **IP LAN vào Web + Subnet** (`/etc/data/mobileap_cfg.xml`), đổi **Cổng HTTP/HTTPS** tức thì, trạng thái & giới hạn tốc độ Ethernet (`ethtool`), danh sách thiết bị LAN, **TTL/HL trên toàn bộ cổng mạng** (`iptables`/`ip6tables` tự động giữ rule), MTU, Custom DNS (`dnsmasq` — Cloudflare / Google / Quad9 / AdGuard).
- **Công cụ, Cập nhật OTA & Hệ thống:** Cập nhật trực tiếp trên WebUI từ GitHub Releases (tự xác thực SHA-256 & phá cache CDN), đo tốc độ tích hợp sẵn (Cloudflare Speedtest — không cần cài Ookla), AT Terminal trực tiếp, Nhật ký hệ thống, Đổi mật khẩu Web & SSH, Thông tin thiết bị.

---

## Cài đặt nhanh qua ADB (Khuyên dùng — Cài cả card trắng lẫn card cũ!)

Cắm cáp USB modem vào máy tính Windows (đảm bảo `adb devices` đã nhận card), mở **PowerShell** và dán **1 dòng lệnh duy nhất**:

```powershell
irm https://raw.githubusercontent.com/CHIENNT97/Quectel_Webui/main/install-adb.ps1 | iex
```

1. Chọn **`[1]`** — Máy tính tự tải `qwebui-armv7` từ GitHub Releases, kiểm tra **SHA-256**, đẩy thẳng vào `/usrdata/qwebui/qwebui` qua ADB, tạo dịch vụ tự chạy `qwebui.service` (tự động tắt các web server cũ xung đột cổng 80/443 nếu có) và khởi chạy ngay lập tức!
2. Mở trình duyệt vào **<https://192.168.225.1/>** *(chấp nhận chứng chỉ tự ký lần đầu)* → đặt mật khẩu quản trị lần đầu và sử dụng ngay!

### Quên mật khẩu hoặc Gỡ cài đặt sạch qua ADB

Chạy lại đúng 1 lệnh PowerShell ở trên:

- Chọn **`[2]`** — **Đặt lại mật khẩu quản trị Web** (xóa mật khẩu cũ để tạo lại mật khẩu mới trên trình duyệt).
- Chọn **`[3]`** — **Gỡ cài đặt sạch hoàn toàn** (dừng & xóa `qwebui.service`, dọn sạch tường lửa `QWEBUI_FW`, dọn cấu hình DNS và xóa toàn bộ `/usrdata/qwebui`).

Hoặc chạy trực tiếp bằng tham số dòng lệnh:

```powershell
# Cài đặt / cập nhật trực tiếp
powershell -ExecutionPolicy Bypass -File .\install-adb.ps1 -Action install

# Đặt lại mật khẩu Web
powershell -ExecutionPolicy Bypass -File .\install-adb.ps1 -Action reset-password

# Gỡ sạch hoàn toàn
powershell -ExecutionPolicy Bypass -File .\install-adb.ps1 -Action uninstall

# Kiểm tra trạng thái & RAM
powershell -ExecutionPolicy Bypass -File .\install-adb.ps1 -Action status
```

---

## Cách 1b: Cài bằng lệnh `adb shell` trên Windows (card không cần mạng)

Máy Windows tải file về, đẩy vào card bằng `adb push`, rồi chạy `install.sh` bằng `adb shell`. Dán vào **PowerShell**:

```powershell
$r="https://github.com/CHIENNT97/Quectel_Webui/releases/latest/download"; iwr "$r/qwebui-armv7" -OutFile "$env:TEMP\qwebui-armv7"; iwr "https://raw.githubusercontent.com/CHIENNT97/Quectel_Webui/main/install.sh" -OutFile "$env:TEMP\qwebui-install.sh"; adb push "$env:TEMP\qwebui-armv7" /tmp/qwebui-armv7; adb push "$env:TEMP\qwebui-install.sh" /tmp/qwebui-install.sh; adb shell "WEBUI_USE_PUSHED=1 sh /tmp/qwebui-install.sh --install"
```

Gỡ cài đặt / đặt lại mật khẩu / kiểm tra trạng thái (cần `install.sh` đã push như trên):

```powershell
adb shell "sh /tmp/qwebui-install.sh --uninstall"
adb shell "sh /tmp/qwebui-install.sh --reset-password"
adb shell "sh /tmp/qwebui-install.sh --status"
```

> Nếu file `install.sh` trong `/tmp` đã mất (sau khi card khởi động lại), chỉ cần `adb push` lại `install.sh` rồi chạy lệnh trên.

---

## Cách 1c: Cài online (card tự tải từ GitHub qua `adb shell`)

Dùng khi card đã có mạng (SIM có data) và có `curl`. Dán vào PowerShell:

```powershell
adb shell -t -t "PATH=/opt/bin:/usr/bin:/bin:/sbin:/usr/sbin; curl -fsSL -o /tmp/qwebui-install.sh https://raw.githubusercontent.com/CHIENNT97/Quectel_Webui/main/install.sh && sh /tmp/qwebui-install.sh"
```

Nếu báo `curl: not found` hoặc lỗi SSL, card chưa có `curl` hoặc chưa có mạng. Dùng **Cách 1b** ở trên hoặc 1 dòng `irm ... | iex` ở đầu mục cài đặt.

---

## Cách 2: Cài trực tiếp trong SSH / ADB Shell (khi modem đã có mạng + `curl`/`wget`)

```sh
curl -fsSL -o /tmp/qwebui-install.sh \
  https://raw.githubusercontent.com/CHIENNT97/Quectel_Webui/main/install.sh && \
  sh /tmp/qwebui-install.sh
```

Hỗ trợ cờ chạy nhanh: `--install`, `--reset-password`, `--uninstall`, `--status`.

---

## Dành cho nhà phát triển (Build cục bộ & Phát hành bản mới)

### Build toàn bộ (React + Go ARMv7) và đẩy thẳng lên modem qua ADB

Yêu cầu: Node.js 20+ và Go 1.24+.

```powershell
powershell -ExecutionPolicy Bypass -File .\deploy.ps1
```

### Phát hành phiên bản mới lên GitHub Releases (Tự động qua GitHub Actions)

Mỗi khi push lên `main` hoặc đẩy tag `v*`, GitHub Actions (`.github/workflows/release.yml`) sẽ tự động build giao diện, biên dịch chéo `qwebui-armv7` + `sha256sum.txt` và đăng lên Releases:

```powershell
git add .
git commit -m "Release v2.0.0 standalone"
git tag v2.0.0
git push origin main --tags
```
