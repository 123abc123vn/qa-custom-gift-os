# QA Custom & Gift Desktop OS v3.0

Hệ điều hành cá nhân dạng **Electron không viền đè toàn màn hình Windows** được thiết kế riêng cho **QA Custom & Gift**, đóng gói thành 1 tệp chạy di động duy nhất `QA-Custom-Gift-OS-Portable.exe`.

## Tính năng nổi bật

- **Electron không viền đè Windows & Phím thoát khẩn cấp `Ctrl+Alt+Shift+Q`**:
  - Khởi chạy toàn màn hình không viền đè thanh tác vụ Windows, quản lý đa cửa sổ nổi kéo/thả/phóng to/thu nhỏ.
  - Phím tắt khẩn cấp toàn cục `Ctrl+Alt+Shift+Q` thoát ngay lập tức về Windows trong mọi tình huống.
- **Mở trực tiếp các ứng dụng Web trong cửa sổ nổi (lưu phiên đăng nhập `persist:qa-os-apps`)**:
  - **Đơn Hàng QA** (`https://wedshop16.pages.dev`)
  - **Zalo Web** (`https://chat.zalo.me`)
  - **KhungIn Studio** (`https://khungin-studio.pages.dev`)
  - **Canva** (`https://www.canva.com`)
  - **Facebook** (`https://www.facebook.com`)
- **Cài Đặt Sâu (Deep Settings)**:
  - **Cắt/Kéo hình nền trực tiếp**: Trình chỉnh sửa Canvas tương tác cho phép chọn ảnh từ máy, kéo vị trí, phóng to, chọn tỉ lệ 16:9 / 16:10 / 21:9, chỉnh độ mờ/tối và cắt lưu hình nền HD.
  - **Tab Cập nhật OS**: Hỗ trợ kéo thả hoặc chọn tệp `.zip`, `.qaupdate`, `.exe` để kiểm tra SHA-256, giải nén bản vá hoặc khởi chạy bản `.exe` mới, kèm kiểm tra trực tuyến GitHub Releases.
- **QA Store**:
  - Tự động quét mọi phần mềm Windows đang cài từ Registry & Start Menu.
  - Ghim bất kỳ file `.EXE` nào ra Dock & Màn hình chính để mở 1 chạm.
- **QA Music Offline**:
  - Thêm nhạc từ máy tính hoặc dán link **YouTube** để tải âm thanh lưu về máy nghe **100% Offline không cần Internet** (`yt-dlp` + fallback `@distube/ytdl-core`).
  - Trình phát tích hợp Visualizer, danh sách yêu thích và Widget mini trên màn hình chính.
- **QA Personal Cloud**:
  - Gộp nhiều kho **Google Drive / OneDrive / NAS SMB / WebDAV / Ổ cứng ngoài** thành 1 không gian lưu trữ thống nhất.
  - Trình duyệt tệp hợp nhất & công cụ **Sao lưu toàn máy** (đồng bộ trực tiếp hoặc nén Snapshot `.ZIP`).
- **Trợ Lý AI QA (`Alt+Space`)**:
  - Tự động thao tác mở/đóng/ngủ đông ứng dụng, dọn RAM, bật Eco Mode, sao lưu Cloud.
  - Nhận diện & phản hồi **giọng nói tiếng Việt**.
  - **Đọc & Trả lời tin nhắn Zalo Web / Facebook** trực tiếp trên cửa sổ nổi kèm mẫu câu trả lời nhanh cho shop QA Custom & Gift.
- **QA Boost**:
  - Khóa trần bộ nhớ đệm trình duyệt ở mức **50MB** (`--disk-cache-size=52428800` + watchdog tự xả cache).
  - **Ngủ đông app nền** giải phóng RAM mà vẫn giữ URL & phiên đăng nhập.
  - **Eco Mode** tắt hiệu ứng blur/animation nặng và kích hoạt Power Saver trên Windows.
- **QA Remote (Offline 100%)**:
  - Điều khiển PC từ điện thoại **không cần Internet** qua Wi-Fi hoặc Mobile Hotspot.
  - Tự sinh **mã QR + mã PIN bảo mật 4 số**, hỗ trợ Touchpad chuột, gõ phím, mở app, điều khiển nhạc, ra lệnh AI QA & xem ảnh màn hình PC.

## Tải file Windows Portable

Tải trực tiếp `QA-Custom-Gift-OS-Portable.exe` từ mục [GitHub Releases](https://github.com/123abc123vn/qa-custom-gift-os/releases).

## Phát triển & Đóng gói

```bash
npm install
npm start          # Chạy chế độ phát triển
npm run build:win  # Đóng gói dist/QA-Custom-Gift-OS-Portable.exe
```
