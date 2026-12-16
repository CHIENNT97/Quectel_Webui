# QManager 5G Web V2

Giao diện web quản trị siêu nhẹ, hiện đại viết mới hoàn toàn bằng **Vite + React 19 + TypeScript + Tailwind CSS v4** dành cho modem 5G Quectel (**RM502Q / RM520N / SDX55 / SDX62**) đang chạy hệ thống backend CGI `/cgi-bin/quecmanager/*`.

- **Siêu nhẹ (~450 KB tổng bản build, ~125 KB gzip)** — nhẹ hơn ~32 lần so với bản Next.js gốc, không lag/treo trình duyệt.
- **Chuyển tab tức thì** nhờ cơ chế Keep-Alive + bộ nhớ đệm SWR tránh tranh cổng AT trên CPU modem.
- **Mặc định Tiếng Việt**, hỗ trợ chuyển **VI / EN** tức thì.
- **OLED Dark / Light Mode** + **5 màu nhấn** (Cyan, Indigo, Emerald, Amber, Signal Blue).

## Tính năng chính

- **Trạng thái nhanh (`#/`) & Đăng nhập (`#/login`):** xem sóng 5G/4G, băng tần, nhiệt độ, uptime trước khi đăng nhập.
- **Tổng quan (`#/dashboard`):** trạng thái nhà mạng, cột sóng 5 vạch, 4 KPI lớn (Sóng, Ping, Nhiệt độ/CPU/RAM, Lưu lượng), chi tiết trạm 4G LTE & 5G NR (RSRP/RSRQ/SINR, PCI, EARFCN, 4 ăng-ten), thanh Cộng gộp sóng mang (CA), Sparkline Ping & WAN IP/APN/DNS, cùng mục mở rộng *Lịch sử sóng, IMEI/ICCID & Sự kiện mạng*.
- **Khóa Band & Trạm (`#/bands`):** khóa band 4G LTE / 5G NSA / 5G SA (chấm xanh báo band đang dùng), Band Failover; khóa trạm LTE (tối đa 3 cell) & 5G SA, giữ khóa sau reboot và Tower Failover.
- **Di động & SIM (`#/cellular`):** chế độ mạng, 5G NSA/SA, khe SIM 1/2, chế độ máy bay (CFUN), Roaming, quản lý APN (bảo vệ CID IMS), đọc/ghi IMEI, Kết nối lại sóng (`AT+COPS`) và Reboot.
- **Tin nhắn SMS (`#/sms`):** hộp thư theo hội thoại, tìm kiếm, soạn/trả lời, xóa tin/hội thoại/tất cả, xem bộ nhớ SIM/Modem.
- **Thêm (`#/more`):**
  - **IP Web, Mạng & DNS:** đổi địa chỉ IP LAN vào Web + Subnet, đổi cổng HTTP/HTTPS, trạng thái & giới hạn tốc độ cổng Ethernet, thiết bị LAN, TTL/HL, MTU, Custom DNS (Cloudflare / Google / Quad9 / AdGuard).
  - **Quét Trạm phát:** quét toàn dải (`AT+QSCAN`) & trạm lân cận nhanh, hỗ trợ khóa trạm 1 chạm.
  - **Speedtest & Hệ thống:** đo tốc độ Ookla Speedtest, AT Terminal, Nhật ký hệ thống, **Đổi mật khẩu Web & SSH**, Thông tin thiết bị.

## Cài đặt & Build

```bash
# Cài dependencies (hỗ trợ cả npm và bun)
npm install

# Chạy dev local (proxy /cgi-bin tới https://192.168.225.1)
npm run dev

# Biên dịch bản production ra thư mục dist/
npm run build
```

## Triển khai lên Modem qua ADB (Windows PowerShell)

Cắm modem qua USB (kiểm tra bằng `adb devices`), build xong chạy:

```powershell
powershell -ExecutionPolicy Bypass -File .\deploy.ps1
```

Script sẽ tự động:
1. Sao lưu bản QManager gốc tại `/usrdata/qmanager/www.orig` (nếu chưa có).
2. Giữ nguyên toàn bộ `/usrdata/qmanager/www/cgi-bin` (đúng quyền thực thi) và `locales-packs`.
3. Thay thế nguyên tử (atomic swap) không làm gián đoạn và khởi động lại `lighttpd`.

### Khôi phục bản gốc (nếu cần)

```powershell
adb shell "mv /usrdata/qmanager/www /usrdata/qmanager/www.v2 && cp -a /usrdata/qmanager/www.orig /usrdata/qmanager/www && sync && systemctl restart lighttpd"
```
