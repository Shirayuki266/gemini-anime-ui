# Gemini Live Background UI (`gemini-anime-ui`)

Extension **Manifest V3** cho Chrome/Chromium giúp chèn hình nền động (**Video / GIF / WebP**) hoặc ảnh tĩnh (**PNG / JPG**) phía sau giao diện [Google Gemini](https://gemini.google.com/), kết hợp hiệu ứng **glassmorphism** tối giản cho sidebar, khung chat và ô nhập prompt.

> Phiên bản hiện tại: **`3.1.1`** · Giấy phép: **MIT**

---

## Tính năng nổi bật

- **Hỗ trợ đa định dạng media:** `.mp4`, `.webm`, `.gif`, `.webp`, `.png`, `.jpg`, `.jpeg` với mọi tên file.
- **2 nguồn quản lý hình nền** (trong tab **Kho Hình Nền**):
  - **`ASSETS`:** Tự động quét mọi file media nằm trong thư mục `assets/` của extension (không có nút xóa trong popup).
  - **`UPLOAD`:** Nút **+ Tải file lên** lưu trực tiếp vào **IndexedDB** (`gemini_anime_ui_media`), cho phép xóa ngay trong popup và stream file dung lượng lớn theo từng chunk `512 KB` qua `background.js` sang trang Gemini.
- **Xem trước trực quan:** Rê chuột vào card video trong popup để xem trước chuyển động.
- **Tùy chỉnh hiệu ứng thời gian thực** (trong tab **Hiệu ứng**):
  - Công tắc **Bật / Tắt** nền custom.
  - **Độ tối lớp phủ nền:** `0%` – `90%` (mặc định `45%`).
  - **Độ mờ nền (blur):** `0px` – `15px` (mặc định `0px` để giữ video sắc nét và nhẹ máy).
  - **Độ trong suốt khung chat & prompt:** `0.20` – `0.95` (mặc định `0.68`).
  - Nút **Khôi phục mặc định** (chỉ đặt lại thông số hiệu ứng, không xóa kho hình nền).
- **Đồng bộ & tương thích SPA:** Tự đồng bộ cài đặt giữa các tab Gemini qua `chrome.storage.local` và duy trì nền ổn định khi chuyển đoạn chat (hook `pushState`, `replaceState`, `popstate`, `hashchange`).
- **Quyền hạn tối giản:** Chỉ yêu cầu quyền `storage` và chạy trên `https://gemini.google.com/*`.

---

## Cài đặt

1. Tải hoặc clone repository này về máy:
   ```bash
   git clone <url-repo-cua-ban>
   ```
2. Mở trình duyệt Chromium (Chrome, Edge, Brave, ...) và truy cập:
   ```text
   chrome://extensions/
   ```
3. Bật **Developer mode** (Chế độ nhà phát triển).
4. Nhấn **Load unpacked** (Tải tiện ích đã giải nén) và chọn thư mục `gemini-anime-ui`.
5. Mở [https://gemini.google.com/](https://gemini.google.com/) (hoặc nhấn F5 nếu đang mở sẵn) và click biểu tượng extension trên thanh công cụ để chọn nền.

---

## Cách thêm & đổi hình nền

Bạn có thể chọn **1 trong 2 cách**:

### Cách 1: Thả file vào thư mục `assets/`
- Chép bất kỳ file `.mp4`, `.webm`, `.gif`, `.webp`, `.png`, `.jpg`, `.jpeg` nào vào `assets/`.
- Mở lại popup của extension — file sẽ tự động xuất hiện với nhãn `ASSETS`.
- Hình nền mặc định khi chưa chọn thủ công là `assets/bg.mp4` (nếu thiếu sẽ thử fallback sang `assets/bg.gif`).

> **Lưu ý:** `.gitignore` đã bỏ qua các file media trong `assets/` để repository nhẹ gọn. Khi mới clone repo, thư mục `assets/` sẽ chưa có sẵn video/ảnh mẫu — bạn chỉ cần tự thêm file của mình vào `assets/` hoặc dùng Cách 2.

### Cách 2: Tải lên trực tiếp qua Popup
- Mở popup → tab **Kho Hình Nền** → nhấn **+ Tải file lên**.
- File được lưu cục bộ trong IndexedDB của trình duyệt (nhãn `UPLOAD`) và tự động áp dụng ngay.
- Nhấn biểu tượng thùng rác trên góc card để xóa file khỏi IndexedDB.

---

## Cấu trúc dự án

```text
gemini-anime-ui/
├── manifest.json          # Khai báo extension (Manifest V3)
├── background.js          # Service worker stream media từ IndexedDB (chunk 512 KB)
├── content.js             # Chèn lớp nền/overlay, đồng bộ storage & điều hướng SPA
├── db.js                  # Helper quản lý IndexedDB (gemini_anime_ui_media)
├── popup.html             # Giao diện popup (Kho Hình Nền & Hiệu ứng)
├── popup.js               # Quét assets/, upload/xóa IndexedDB, điều khiển hiệu ứng
├── style.css              # CSS nền, overlay và giao diện glassmorphism cho Gemini
├── assets/                # Thư mục chứa file media nền cục bộ (đã gitignore)
│   └── README.txt
├── backup-now.bat         # Script tạo commit backup Git cục bộ (Windows)
├── restore-backup.bat     # Script khôi phục từ 10 mốc backup gần nhất (Windows)
├── HUONG_DAN_BACKUP.txt   # Hướng dẫn sử dụng script backup/restore
└── LICENSE                # MIT License
```

---

## Backup & khôi phục (Windows)

Dự án có sẵn 2 script Git local (offline) để sao lưu nhanh trước khi chỉnh sửa code:

- **Tạo backup:** Chạy `backup-now.bat`, nhập ghi chú ngắn (hoặc Enter để tự đặt tên theo ngày giờ).
- **Khôi phục:** Chạy `restore-backup.bat`, chọn mã commit (7 ký tự) trong 10 mốc gần nhất và xác nhận `Y`. Sau đó vào `chrome://extensions/` nhấn **Reload** và F5 trang Gemini.

Vì `.gitignore` đã loại trừ các file media trong `assets/`, quá trình backup/restore rất nhanh và không làm mất video/ảnh nền của bạn. Chi tiết xem thêm tại [HUONG_DAN_BACKUP.txt](HUONG_DAN_BACKUP.txt).

---

## Giấy phép

Phát hành theo [MIT License](LICENSE) — Copyright (c) 2026 Shirayuki.
