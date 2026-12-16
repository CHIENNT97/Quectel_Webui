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

> **Lưu ý:** Quectel WebUI là giao diện tĩnh siêu nhẹ viết mới hoàn toàn bằng **Vite + React + Tailwind CSS**, chạy trực tiếp trên nền tảng CGI `/cgi-bin/quecmanager/*` của [QManager-RM520N](https://github.com/dr-dolomite/QManager-RM520N). Nếu modem chưa cài QManager, bộ cài `install.sh` sẽ tự nhận diện và hỗ trợ cài QManager trước.

---

## Tính năng nổi bật

- **Siêu nhẹ & không treo trình duyệt:** Tổng dung lượng gói build chỉ **~450 KB** (~125 KB gzip — nhẹ hơn **32 lần** so với bản Next.js gốc).
- **Chuyển tab tức thì (0ms):** Keep-Alive + bộ nhớ đệm SWR tránh tranh cổng AT trên CPU đơn nhân của modem.
- **Song ngữ VI / EN + Giao diện OLED Dark/Light + 5 màu nhấn** (Cyan, Indigo, Emerald, Amber, Signal Blue).
- **Tổng quan trực quan:** Nhà mạng, 5G/4G, cột sóng 5 vạch, 4 thẻ KPI lớn (Sóng, Ping, Nhiệt độ/CPU/RAM, Lưu lượng), chi tiết trạm 4G LTE & 5G NR (RSRP/RSRQ/SINR, PCI, EARFCN, 4 ăng-ten), thanh Cộng gộp sóng mang (CA), Sparkline Ping & WAN IP/APN/DNS.
- **Khóa Band & Khóa Trạm:** Khóa 4G LTE / 5G NSA / 5G SA + Band Failover; Khóa trạm LTE (tối đa 3 cell) & 5G SA + giữ khóa sau reboot + Tower Failover.
- **Quét Trạm phát:** Quét toàn dải (`AT+QSCAN`) & trạm lân cận nhanh, hỗ trợ khóa trạm 1 chạm.
- **Di động & SIM:** Chế độ mạng, 5G NSA/SA, chuyển khe SIM 1/2, CFUN/Chế độ máy bay, Roaming, quản lý APN, đọc/ghi IMEI, Kết nối lại sóng & Reboot.
- **Tin nhắn SMS:** Hộp thư hội thoại, tìm kiếm, soạn/trả lời, xóa tin/hội thoại/tất cả, xem bộ nhớ SIM/Modem.
- **IP Web, Mạng & DNS:** Đổi địa chỉ **IP LAN vào Web + Subnet**, đổi **Cổng HTTP/HTTPS**, trạng thái & giới hạn tốc độ Ethernet, thiết bị LAN, TTL/HL, MTU, Custom DNS (Cloudflare / Google / Quad9 / AdGuard).
- **Công cụ & Bảo mật:** Đo tốc độ Ookla Speedtest, AT Terminal, Nhật ký hệ thống, **Đổi mật khẩu Web & SSH**, Thông tin thiết bị.

---

## Cài đặt nhanh (Quick Install)

Kết nối **SSH** hoặc **ADB shell** vào modem và chạy **1 lệnh duy nhất**:

```sh
curl -fsSL -o /tmp/webui-install.sh \
  https://raw.githubusercontent.com/CHIENNT97/Quectel_Webui/main/install.sh && \
  sh /tmp/webui-install.sh
```

Trình cài đặt sẽ tự động:
1. Lấy bản phát hành (Release) mới nhất từ GitHub và xác thực checksum **SHA-256**.
2. Sao lưu giao diện QManager gốc tại `/usrdata/qmanager/www.orig` (nếu chưa có).
3. Giữ nguyên toàn bộ backend `cgi-bin` & quyền thực thi, thay thế nguyên tử không gián đoạn và khởi động lại `lighttpd`.

> **Nếu modem chưa có `curl` nhưng có `wget`:**
> ```sh
> wget -O /tmp/webui-install.sh \
>   https://raw.githubusercontent.com/CHIENNT97/Quectel_Webui/main/install.sh && \
>   sh /tmp/webui-install.sh
> ```
>
> **Nếu cài nhanh không cần bấm menu xác nhận:**
> ```sh
> curl -fsSL -o /tmp/webui-install.sh \
>   https://raw.githubusercontent.com/CHIENNT97/Quectel_Webui/main/install.sh && \
>   sh /tmp/webui-install.sh --install
> ```
>
> **Nếu modem không có cả `curl` lẫn `wget` — đẩy qua ADB từ Windows PowerShell:**
> ```powershell
> curl.exe -fsSL -o webui-install.sh `
>   https://raw.githubusercontent.com/CHIENNT97/Quectel_Webui/main/install.sh; `
>   adb push .\webui-install.sh /tmp/; `
>   adb shell "sh /tmp/webui-install.sh"
> ```

Sau khi cài xong, mở trình duyệt vào **https://192.168.225.1/** (nhấn **`Ctrl + F5`** lần đầu để xóa cache cũ).

---

## Khôi phục giao diện QManager gốc

Chạy lệnh sau trên SSH / ADB shell:

```sh
sh /tmp/webui-install.sh --restore
```

*(Hoặc tải lại `install.sh` và chọn mục `[2] Khoi phuc giao dien QManager goc` — dữ liệu `cgi-bin` và cấu hình modem được giữ nguyên 100%).*

---

## Dành cho nhà phát triển (Build & Tạo Release mới)

### Chạy thử & Build cục bộ
```bash
npm install
npm run dev      # Dev local (proxy /cgi-bin -> https://192.168.225.1)
npm run build    # Build bản production ra dist/
```

### Đẩy trực tiếp bản build cục bộ lên modem qua USB ADB (Windows)
```powershell
powershell -ExecutionPolicy Bypass -File .\deploy.ps1
```

### Phát hành phiên bản mới lên GitHub Releases (Tự động qua GitHub Actions)
Chỉ cần gắn tag bắt đầu bằng `v` và push — GitHub Actions (`.github/workflows/release.yml`) sẽ tự động build `quectel-webui.tar.gz`, tạo `sha256sum.txt` và xuất bản GitHub Release để lệnh `install.sh` tải về ngay lập tức:

```bash
git add .
git commit -m "Release v2.0.0"
git tag v2.0.0
git push origin main --tags
```
