<div align="center">
  <img src="public/favicon.svg" alt="Quectel WebUI" width="84" />
  <h1>Quectel WebUI (QManager 5G V2)</h1>
  <p>Giao diện quản trị modem 5G Quectel siêu nhẹ (~450 KB), mượt 60fps, mặc định Tiếng Việt + chuyển VI/EN tức thì</p>

  ![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square)
  ![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=flat-square)
  ![Tailwind](https://img.shields.io/badge/Tailwind-v4-06B6D4?style=flat-square)
  ![Platform](https://img.shields.io/badge/Quectel-RM502Q%20%7C%20RM520N-orange?style=flat-square)
</div>

---

> **Lưu ý:** Quectel WebUI là giao diện tĩnh siêu nhẹ viết mới hoàn toàn bằng **Vite + React + Tailwind CSS**, chạy trực tiếp trên nền tảng CGI `/cgi-bin/quecmanager/*` của [QManager-RM520N](https://github.com/dr-dolomite/QManager-RM520N).

---

## Tính năng nổi bật

- **Siêu nhẹ & không treo trình duyệt:** Tổng dung lượng bản build chỉ **~450 KB** (~125 KB gzip — nhẹ hơn **32 lần** bản Next.js gốc).
- **Chuyển tab tức thì (0ms):** Keep-Alive + bộ nhớ đệm SWR tránh tranh cổng AT trên CPU đơn nhân của modem.
- **Song ngữ VI / EN + Giao diện OLED Dark/Light + 5 màu nhấn** (Cyan, Indigo, Emerald, Amber, Signal Blue).
- **Tổng quan trực quan:** Nhà mạng, 5G/4G, cột sóng 5 vạch, 4 thẻ KPI lớn (Sóng, Ping, Nhiệt độ/CPU/RAM, Lưu lượng), chi tiết trạm 4G LTE & 5G NR (RSRP/RSRQ/SINR, PCI, EARFCN, 4 ăng-ten), thanh Cộng gộp sóng mang (CA), Sparkline Ping & WAN IP/APN/DNS.
- **Khóa Band & Khóa Trạm:** Khóa 4G LTE / 5G NSA / 5G SA + Band Failover; Khóa trạm LTE (tối đa 3 cell) & 5G SA + giữ khóa sau reboot + Tower Failover.
- **Quét Trạm phát:** Quét toàn dải (`AT+QSCAN`) & trạm lân cận nhanh, hỗ trợ khóa trạm 1 chạm.
- **Di động & SIM:** Chế độ mạng, 5G NSA/SA, khe SIM 1/2, CFUN/Chế độ máy bay, Roaming, quản lý APN, đọc/ghi IMEI, Kết nối lại sóng & Reboot.
- **Tin nhắn SMS:** Hộp thư hội thoại, tìm kiếm, soạn/trả lời, xóa tin/hội thoại/tất cả, xem bộ nhớ SIM/Modem.
- **IP Web, Mạng & DNS:** Đổi địa chỉ **IP LAN vào Web + Subnet**, đổi **Cổng HTTP/HTTPS**, trạng thái & giới hạn tốc độ Ethernet, thiết bị LAN, TTL/HL, MTU, Custom DNS (Cloudflare / Google / Quad9 / AdGuard).
- **Công cụ & Bảo mật:** Đo tốc độ Ookla Speedtest, AT Terminal, Nhật ký hệ thống, **Đổi mật khẩu Web & SSH**, Thông tin thiết bị.

---

## Cài đặt nhanh qua ADB (Khuyên dùng — 1 lệnh Windows PowerShell)

Cắm cáp USB modem vào máy tính Windows (đã có `adb`), mở **PowerShell** và dán **1 dòng lệnh duy nhất**:

```powershell
irm https://raw.githubusercontent.com/CHIENNT97/Quectel_Webui/main/install-adb.ps1 | iex
```

### Trường hợp 1: Card đã có sẵn QManager
- Chọn **`[1]`** → Máy tính tự tải bản Release mới nhất từ GitHub, kiểm tra **SHA-256**, đẩy qua `adb push`, giữ nguyên `cgi-bin`, tự sao lưu bản gốc tại `/usrdata/qmanager/www.orig` và khởi động lại `lighttpd` (mất ~5 giây, không cần khởi động lại card).

### Trường hợp 2: Card mới tinh **chưa có web / chưa cài QManager**
1. Gắn **SIM có mạng** vào card (để card tải được Entware, `lighttpd`, `jq`, `qmanager_atd`), cắm USB và đảm bảo `adb devices` đã nhận card *(nếu card gốc nhà sản xuất chưa bật ADB thì bật qua cổng AT COM trước)*.
2. Chạy đúng 1 lệnh PowerShell ở trên → chọn **`[2] Cai nen tang QManager goc`** *(hoặc chọn `[1]`, script cũng sẽ tự phát hiện card trắng và hỏi cài QManager trước)*.
3. Đợi QManager cài xong và card tự khởi động lại (~1–2 phút), mở `https://192.168.225.1/` tạo mật khẩu lần đầu (hoặc chạy ngay bước 4).
4. Chạy lại đúng lệnh PowerShell ở trên → chọn **`[1]`** để nạp giao diện siêu nhẹ **Quectel WebUI V2** (~5 giây là xong!).

---

## Cách 2: Cài trực tiếp trong `adb shell` hoặc `SSH` (khi modem đang có mạng)

Chạy ngay từ máy tính Windows qua `adb shell`:

```powershell
adb shell "PATH=/opt/bin:/usr/bin:/bin:/sbin:/usr/sbin; curl -fsSL -o /tmp/webui-install.sh https://raw.githubusercontent.com/CHIENNT97/Quectel_Webui/main/install.sh && sh /tmp/webui-install.sh"
```

Hoặc khi đã vào sẵn trong **ADB shell / SSH** của modem:

```sh
curl -fsSL -o /tmp/webui-install.sh \
  https://raw.githubusercontent.com/CHIENNT97/Quectel_Webui/main/install.sh && \
  sh /tmp/webui-install.sh
```

> **Nếu modem chỉ có `wget` mà chưa có `curl`:**
> ```sh
> wget -O /tmp/webui-install.sh \
>   https://raw.githubusercontent.com/CHIENNT97/Quectel_Webui/main/install.sh && \
>   sh /tmp/webui-install.sh
> ```

Sau khi cài xong, mở trình duyệt vào **https://192.168.225.1/** (nhấn **`Ctrl + F5`** lần đầu để xóa cache cũ).

---

## Khôi phục hoặc Gỡ cài đặt hoàn toàn qua ADB

Mở **PowerShell** và chạy lại đúng 1 dòng lệnh:

```powershell
irm https://raw.githubusercontent.com/CHIENNT97/Quectel_Webui/main/install-adb.ps1 | iex
```

- Chọn **`[3]`** — **Chỉ gỡ Quectel WebUI V2 → quay về giao diện QManager gốc** (giữ nguyên toàn bộ backend, cấu hình, mật khẩu).
- Chọn **`[4]`** — **Gỡ sạch hoàn toàn QManager + Quectel WebUI khỏi card** (sử dụng kịch bản gỡ chuẩn 11 bước `uninstall_rm520n.sh`, hỏi xác nhận giữ hay xóa sạch `/etc/qmanager` `--purge`; Entware `/opt` luôn được giữ an toàn).

Hoặc chạy trực tiếp bằng tham số dòng lệnh:

```powershell
# Chỉ quay về QManager gốc
powershell -ExecutionPolicy Bypass -File .\install-adb.ps1 -Action restore

# Gỡ sạch toàn bộ QManager + WebUI (giữ lại cấu hình /etc/qmanager)
powershell -ExecutionPolicy Bypass -File .\install-adb.ps1 -Action uninstall

# Gỡ sạch toàn bộ + xóa luôn mật khẩu & cấu hình (--purge)
powershell -ExecutionPolicy Bypass -File .\install-adb.ps1 -Action uninstall -Purge
```

---

## Dành cho nhà phát triển (Build cục bộ & Phát hành bản mới)

### Build & đẩy trực tiếp bản cục bộ qua ADB (không cần GitHub)
```powershell
npm install
npm run build
powershell -ExecutionPolicy Bypass -File .\deploy.ps1
```

### Phát hành phiên bản mới lên GitHub Releases (Tự động qua GitHub Actions)
Gắn tag `v*` và push — GitHub Actions (`.github/workflows/release.yml`) tự động build `quectel-webui.tar.gz` + `sha256sum.txt` và đăng lên Releases:

```powershell
git add .
git commit -m "Release v2.0.0"
git tag v2.0.0
git push origin main --tags
```
