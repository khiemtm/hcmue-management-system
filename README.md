# Hệ thống Quản lý Hoạt động Nhà trường (HCMUE)

Hệ thống quản lý tập trung cho **Trường Đại học Sư phạm Thành phố Hồ Chí Minh (HCMUE)**: quản lý hồ sơ sinh viên và cán bộ, điểm danh đa nền tảng (Web, Windows, CLI, Android) qua NFC/QR/mã định danh, quản lý hội nghị và sơ đồ chỗ ngồi, hoạt động tình nguyện theo ca/nhóm và đăng ký mượn phòng.

- **Kho mã nguồn:** https://github.com/khiemtm/hcmue-management-system
- **Địa chỉ vận hành:** https://tinhnguyen.tmkhiem.id.vn
- **Tác giả:** Trương Minh Khiêm (`khiemtm`)

---

## Thành phần hệ thống

<p align="center">
  <img src="docs/assets/architecture.webp" alt="Sơ đồ kiến trúc hệ thống HCMUE Management System" width="100%" />
</p>

| Thành phần | Công nghệ | Thư mục |
| --- | --- | --- |
| Backend API & Realtime | Node.js, Express, TypeScript, Prisma, PostgreSQL, Socket.IO | `backend/` |
| Giao diện Web | React 19, TypeScript, Vite, Tailwind CSS v4 | `frontend/` |
| Ứng dụng Windows Desktop | Python, PyQt6, `pyscard` (NFC), Serial/HID QR, PyInstaller | `attendance-desktop/` |
| Ứng dụng CLI (Windows & Linux) | Rust (`ureq`, `rustls`), PC/SC NFC, Serial QR | `attendance-cli/` |
| Ứng dụng Android | Kotlin, CameraX, ML Kit Barcode, Android NFC `ReaderMode` | `mobile/android/` |
| Cầu nối NFC cục bộ | Python PC/SC Bridge | `nfc-bridge/` |
| Reverse Proxy & Vận hành | Nginx, kịch bản sao lưu và triển khai | `nginx/`, `scripts/` |

---

## Chức năng chính

### Xác thực và phân quyền
- Đăng nhập tập trung tại `/login`, tự động điều hướng theo vai trò: Quản trị viên, Cán bộ/Giảng viên, Sinh viên.
- Ủy quyền chi tiết theo tính năng (`canManageAttendance`, `canManageVolunteer`, `canCreateActivity`, `canBookRoom`, `canManageRooms`).
- Tài khoản cán bộ thường truy cập riêng cổng hội nghị (`/admin/my-conferences`) để xem lịch hội nghị, vị trí chỗ ngồi và tự điểm danh khi hội nghị đang mở.
- Bảo mật phiên bằng `HttpOnly` cookie, mã hóa mật khẩu `bcrypt`, giới hạn tần suất truy cập và ghi nhận nhật ký kiểm toán (`AuditLog`).

### Hội nghị và điểm danh trực tuyến
- Quản lý danh sách đại biểu (cán bộ và sinh viên), nhập/xuất Excel, phân bổ và hoán đổi vị trí ghế theo sơ đồ hội trường.
- Gộp luồng điểm danh NFC, QR Code và MSSV/Mã cán bộ; đồng bộ thời gian thực qua Socket.IO từ Web, Windows, CLI và Android.
- Màn hình trình chiếu trực tiếp (`/conference-live/:token`): hiển thị sơ đồ chỗ ngồi, trạng thái check-in theo đơn vị và thẻ chào mừng khi quét thẻ.
- Màn hình trình chiếu ảnh tuyên dương (`?mode=honor`): tách riêng ảnh chân dung điểm danh (`photo_url`) và ảnh tuyên dương thiết kế (`honor_photo_url`), hỗ trợ tải ảnh theo lô, giữ ảnh khi quét thẻ 30 giây và tự động xoay vòng mỗi 30 giây.
- Trang tra cứu công khai (`/conference-seat/:code`): tra cứu chỗ ngồi trên điện thoại, hỗ trợ đổi mẫu nền, tải thẻ đại biểu dạng PNG và in thẻ kèm mã QR.

### Hoạt động tình nguyện và buổi điểm danh
- Tổ chức hoạt động theo ca và phân nhóm, giới hạn số lượng từng nhóm, cấu hình số ngày tình nguyện riêng cho từng nhóm và lưu nhật ký đăng ký/hủy/chuyển nhóm.
- Hỗ trợ buổi điểm danh 1 lượt hoặc 2 lượt (đầu ca/cuối ca), trạng thái có mặt/vắng, tự động liên kết và lưu lịch sử đổi thẻ RFID.

### Hồ sơ và tiện ích
- Quản lý danh sách sinh viên, cán bộ kèm ảnh thẻ.
- Quản lý danh mục phòng theo cơ sở, lọc theo sức chứa và duyệt lịch mượn phòng.

---

## Cài đặt và phát triển

### Yêu cầu môi trường
- Node.js `>= 20`, PostgreSQL `>= 15`
- Python `>= 3.11` (cho ứng dụng Windows PyQt6)
- Rust `>= 1.80` (cho ứng dụng CLI)
- JDK 17, Android SDK, Gradle 8.7 (cho ứng dụng Android)

### Chạy cục bộ

```bash
git clone https://github.com/khiemtm/hcmue-management-system.git
cd hcmue-management-system
```

**Backend**
```bash
cd backend
cp ../.env.example .env
npm install
npx prisma generate
npx prisma db push
npm run seed
npm run dev
```

**Frontend**
```bash
cd frontend
npm install
npm run dev
```

**Windows Desktop**
```bash
cd attendance-desktop
pip install -r requirements.txt
python hcmue_nfc_portable.py
```

**CLI Scanner**
```bash
cd attendance-cli
cargo build --release
```

**Android APK**
```bash
cd mobile/android
gradle assembleRelease
```

---

## Biến môi trường

| Biến | Mô tả |
| --- | --- |
| `DATABASE_URL` | Chuỗi kết nối PostgreSQL |
| `PORT` | Cổng chạy Backend API (mặc định `3001`) |
| `SESSION_SECRET` | Khóa bí mật ký phiên đăng nhập (tối thiểu 32 ký tự ở môi trường production) |
| `CORS_ORIGIN` | Danh sách tên miền được phép truy cập API |
| `TZ` | Múi giờ hệ thống (`Asia/Ho_Chi_Minh`) |

---

## Lưu ý bảo mật

- Không commit tệp `.env`, chứng chỉ SSL, bản sao lưu dữ liệu (`backups/`), tệp Excel chứa thông tin cá nhân (`*.xlsx`), ảnh thẻ hoặc tệp thực thi đóng gói (`.exe`, `.apk`).
- Cấu hình `Cache-Control: no-cache, no-store, must-revalidate` cho `index.html` trên Nginx.
- Kiểm tra trạng thái dịch vụ tại `GET /api/health`.

---

## Bản quyền

Phần mềm quản lý nội bộ phát triển cho Trường Đại học Sư phạm Thành phố Hồ Chí Minh (HCMUE).  
© 2026 Trương Minh Khiêm.
