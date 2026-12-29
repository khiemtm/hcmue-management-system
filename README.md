# 🏛️ Hệ thống Quản lý Hoạt động Nhà trường — HCMUE Management System

<p align="left">
  <img src="https://img.shields.io/badge/Phiên%20bản-v2.5.0-1e3a5f?style=for-the-badge" alt="Version v2.5.0" />
  <img src="https://img.shields.io/badge/React-19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5-007ACC?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Node.js-Express-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js" />
  <img src="https://img.shields.io/badge/PostgreSQL-Prisma-316192?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL & Prisma" />
  <img src="https://img.shields.io/badge/Socket.IO-Realtime-010101?style=for-the-badge&logo=socketdotio&logoColor=white" alt="Socket.IO" />
  <img src="https://img.shields.io/badge/Python-PyQt6-3776AB?style=for-the-badge&logo=python&logoColor=FFD43B" alt="Python PyQt6" />
  <img src="https://img.shields.io/badge/Rust-CLI-000000?style=for-the-badge&logo=rust&logoColor=white" alt="Rust CLI" />
  <img src="https://img.shields.io/badge/Android-Kotlin-3DDC84?style=for-the-badge&logo=android&logoColor=white" alt="Android Kotlin" />
</p>

Nền tảng quản lý toàn diện dành cho **Trường Đại học Sư phạm Thành phố Hồ Chí Minh (HCMUE)**, tích hợp quản lý hồ sơ Sinh viên & Cán bộ, điểm danh đa nền tảng (**Web, Windows Desktop, CLI Windows/Linux, Android Native**) bằng **NFC (ACR1252U), QR Code, MSSV / Mã cán bộ**, quản lý **Hội nghị & Sơ đồ chỗ ngồi Hội trường B (822 ghế)**, **Màn hình Live Check-in & Trình chiếu Ảnh Tuyên dương**, **Hoạt động Tình nguyện phân nhóm theo ca** và **Đăng ký mượn phòng đa cơ sở**.

- 📦 **Kho lưu trữ:** [https://github.com/khiemtm/hcmue-management-system](https://github.com/khiemtm/hcmue-management-system)
- 🌐 **Hệ thống vận hành:** [https://tinhnguyen.tmkhiem.id.vn](https://tinhnguyen.tmkhiem.id.vn)
- 👨‍💻 **Tác giả:** Trương Minh Khiêm (`khiemtm`)
- 🏷️ **Phiên bản ứng dụng đồng bộ:** `v2.5.0`

---

## 🏗️ Kiến trúc hệ thống

```mermaid
flowchart LR
  subgraph Clients["📡 Ứng dụng & Thiết bị điểm danh"]
    direction TB
    WEB["🌐 Web Portal<br/>React 19 · Vite · Tailwind v4"]:::clientWeb
    WIN["💻 Windows Desktop GUI<br/>Python · PyQt6 · NFC / QR"]:::clientWin
    CLI["⌨️ CLI Scanner (Win / Linux)<br/>Rust · PC/SC · Serial QR"]:::clientCli
    AND["📱 Android Native App<br/>Kotlin · CameraX · NFC"]:::clientAnd
  end

  subgraph Edge["🛡️ Cổng biên (Reverse Proxy)"]
    NGX["🔀 Nginx<br/>HTTPS · HTTP/2 · WebSocket"]:::edge
  end

  subgraph Core["⚙️ Máy chủ ứng dụng"]
    direction TB
    API["🚀 Backend API<br/>Node.js · Express · TypeScript"]:::coreApi
    WS["⚡ Socket.IO Realtime<br/>Live Board · Màn hình Ảnh Tuyên dương"]:::coreWs
    PRISMA["🔷 Prisma ORM<br/>Truy vấn & Bảo toàn giao dịch"]:::coreOrm
  end

  subgraph Data["💾 Tầng lưu trữ"]
    direction TB
    PG[("🐘 PostgreSQL<br/>Hồ sơ SV/CB · Hội nghị · Điểm danh")]:::dataDb
    FS[("🖼️ Lưu trữ Tệp & Ảnh<br/>Ảnh thẻ · Ảnh Tuyên dương · Uploads")]:::dataFs
  end

  WEB -- "HTTPS / WS" --> NGX
  WIN -- "NFC / QR" --> NGX
  CLI -- "NFC / Serial" --> NGX
  AND -- "NFC / Camera" --> NGX

  NGX -- "REST API" --> API
  NGX -- "Realtime" --> WS
  API <--> WS
  API --> PRISMA --> PG
  API --> FS

  classDef clientWeb fill:#0ea5e9,stroke:#38bdf8,stroke-width:2px,color:#ffffff,font-weight:bold
  classDef clientWin fill:#2563eb,stroke:#60a5fa,stroke-width:2px,color:#ffffff,font-weight:bold
  classDef clientCli fill:#ea580c,stroke:#fb923c,stroke-width:2px,color:#ffffff,font-weight:bold
  classDef clientAnd fill:#16a34a,stroke:#4ade80,stroke-width:2px,color:#ffffff,font-weight:bold
  classDef edge fill:#0f766e,stroke:#2dd4bf,stroke-width:2px,color:#ffffff,font-weight:bold
  classDef coreApi fill:#4f46e5,stroke:#818cf8,stroke-width:2px,color:#ffffff,font-weight:bold
  classDef coreWs fill:#7c3aed,stroke:#a78bfa,stroke-width:2px,color:#ffffff,font-weight:bold
  classDef coreOrm fill:#1e3a5f,stroke:#60a5fa,stroke-width:2px,color:#ffffff,font-weight:bold
  classDef dataDb fill:#1d4ed8,stroke:#93c5fd,stroke-width:2px,color:#ffffff,font-weight:bold
  classDef dataFs fill:#b45309,stroke:#fbbf24,stroke-width:2px,color:#ffffff,font-weight:bold

  style Clients fill:#0f172a,stroke:#38bdf8,stroke-width:1.5px,color:#e2e8f0
  style Edge fill:#042f2e,stroke:#2dd4bf,stroke-width:1.5px,color:#ccfbf1
  style Core fill:#1e1b4b,stroke:#818cf8,stroke-width:1.5px,color:#e0e7ff
  style Data fill:#172554,stroke:#60a5fa,stroke-width:1.5px,color:#dbeafe
```

### 📂 Cấu trúc thư mục

| Thành phần | Công nghệ chính | Đường dẫn |
| --- | --- | --- |
| 🚀 **Backend API & Realtime** | Node.js, Express, TypeScript, Prisma, PostgreSQL, Socket.IO | `backend/` |
| 🌐 **Web Frontend** | React 19, TypeScript, Vite, Tailwind CSS v4 | `frontend/` |
| 💻 **Windows Desktop (GUI)** | Python, PyQt6, `pyscard` (PC/SC NFC), Serial/USB HID QR, PyInstaller | `attendance-desktop/` |
| ⌨️ **CLI Scanner (Win & Linux)** | Rust (`ureq` + `rustls`), PC/SC NFC, Serial/HID QR | `attendance-cli/` |
| 📱 **Android Native App** | Kotlin, CameraX, ML Kit Barcode, Android NFC `ReaderMode` | `mobile/android/` |
| 🔌 **PC/SC NFC Bridge** | Công cụ cầu nối đầu đọc thẻ cục bộ | `nfc-bridge/` |
| 🛡️ **Reverse Proxy & Deploy** | Nginx config & scripts sao lưu / triển khai | `nginx/`, `scripts/` |

---

## Tính năng nổi bật

### 1. Xác thực hợp nhất & Phân quyền (RBAC)
- **Một cổng đăng nhập duy nhất (`/login`)** tự động điều hướng theo vai trò:
  - **Quản trị viên (`ADMIN` / `SUPER_ADMIN` / `QUAN_TRI`)**: hỗ trợ đăng nhập bằng tên tài khoản hoặc Mã cán bộ (khi liên kết tài khoản Quản trị – Cán bộ).
  - **Cán bộ / Giảng viên (`CAN_BO`)**: đăng nhập lần đầu bằng tên tài khoản chuẩn trường (`tên + chữ cái đầu họ đệm`, VD: `annv`), vào thẳng cổng **Hội nghị & Tự điểm danh** (`/admin/my-conferences`).
  - **Sinh viên (`SINH_VIEN`)**: đăng nhập lần đầu bằng `MSSV / MSSV`, truy cập cổng **Hoạt động Tình nguyện** (`/admin/portal`) và tra cứu ngày tình nguyện.
- **Ủy quyền chi tiết**: `canManageAttendance`, `canManageVolunteer`, `canCreateActivity`, `canBookRoom`, `canManageRooms`.
- **Bảo mật**: mật khẩu mã hóa `bcrypt`, phiên đăng nhập `HttpOnly` cookie, CORS allowlist, rate limiting theo tuyến, nhật ký kiểm toán (`AuditLog`).

### 2. Quản lý Hội nghị, Sơ đồ Hội trường & Trình chiếu Live
- **Sơ đồ chuẩn Hội trường B (822 ghế)**: tích hợp sẵn 4 khu vực (`Khu A`, `Khu B + LIVESTREAM`, `Khu C`, `Khu D`), chọn nhanh Hội trường (A, B, Thư viện), kéo/gán/hoán đổi ghế trực quan và import danh sách đại biểu (Cán bộ & Sinh viên) kèm ghế từ Excel.
- **Điểm danh đa luồng hợp nhất**: gộp NFC, QR Code và MSSV / Mã cán bộ vào một luồng xử lý chung; đồng bộ realtime qua WebSocket từ Web, Windows, Android và CLI.
- **Màn hình Live Check-in (`/admin/conferences/:id/live` & link công khai không cần đăng nhập)**:
  - Toàn bộ sơ đồ Hội trường B hiển thị vừa khít màn hình, có chế độ **Full sơ đồ**.
  - **Popup chào mừng 5 giây**: hiển thị logo Trường, tên Hội nghị, ảnh thẻ đại biểu, họ tên, chức vụ riêng theo Hội nghị, đơn vị, mã số và hiệu ứng tên nhảy vào đúng vị trí ghế sáng lên.
- **Màn hình Ảnh Tuyên dương (`?mode=honor`)**:
  - Tách riêng hoàn toàn **Ảnh thẻ điểm danh** (`photo_url`) và **Ảnh Tuyên dương thiết kế** (`honor_photo_url`), hỗ trợ upload đơn lẻ và upload theo lô.
  - Chế độ toàn màn hình thuần ảnh (không chữ, không logo đè, không nút thừa để chụp ảnh): quét thẻ hiện ngay ảnh tuyên dương của đại biểu trong **30 giây**, sau 30 giây tự động xoay vòng toàn bộ ảnh tuyên dương mỗi **30 giây**.
- **Cổng Tra cứu Chỗ ngồi & Thẻ Đại biểu Online (`/conference-seat/:code`)**:
  - Tối ưu hiển thị điện thoại, hỗ trợ mở thẳng thẻ từng đại biểu qua `?q=<MSSV|MaCB>`, tự cuộn đến đúng vị trí ghế trên sơ đồ.
  - **Bộ chuyển đổi Layout / Nền** (mặc định **Đoàn TNCS HCM 2026–2027**, **Truyền thống HCMUE Navy**, **Trang trọng Đại hội Đỏ – Vàng**), tải ảnh Thẻ Đại biểu (PNG) có logo Trường & mã QR, và in thẻ / phiếu đặt ghế giữ nguyên màu nền.
- **Cổng Cán bộ (`/admin/my-conferences`)**: Cán bộ thường chỉ xem mục Hội nghị, xem chỗ ngồi, mở Thẻ đại biểu Online và bấm **Tự điểm danh ngay** khi Hội nghị đang mở.

### 3. Hoạt động Tình nguyện & Điểm danh Buổi
- **Phân nhóm theo ca tình nguyện**: giới hạn số lượng sinh viên từng nhóm/ca, cấu hình số ngày tình nguyện riêng theo nhóm, nhật ký đăng ký / hủy / chuyển nhóm ngay trong từng hoạt động.
- **Điểm danh đa lượt (Đầu ca / Cuối ca)**: hỗ trợ 1 lượt hoặc 2 lượt (Vào / Ra), trạng thái Có mặt / Vắng, tự động cập nhật RFID và lưu lịch sử đổi thẻ (`RfidUpdateLog`).
- **Xuất / Nhập Excel chuẩn hóa**: xuất báo cáo nhiều sheet, chuẩn hóa định dạng ngày `dd/mm/yyyy` toàn hệ thống.

### 4. Quản lý Hồ sơ & Tiện ích
- **Danh sách Sinh viên & Cán bộ**: tra cứu nhanh, đồng bộ ảnh thẻ sinh viên & cán bộ (nhấn xem phóng to ảnh thẻ), ẩn hoàn toàn các trường nhạy cảm (CCCD/SĐT/Email/Ngày sinh) ở danh sách cán bộ.
- **Đăng ký mượn phòng đa cơ sở**: quản lý danh mục phòng theo cơ sở, lọc theo sức chứa, phê duyệt lịch mượn.

---

## Cài đặt & Phát triển

### Yêu cầu môi trường
- **Node.js** `>= 20`, **PostgreSQL** `>= 15`
- **Python** `>= 3.11` (nếu build ứng dụng Windows Desktop PyQt6)
- **Rust** `>= 1.80` (nếu build ứng dụng CLI Windows / Linux)
- **JDK 17 + Android SDK + Gradle 8.7** (nếu build ứng dụng Android APK)

### 1. Clone dự án

```bash
git clone https://github.com/khiemtm/hcmue-management-system.git
cd hcmue-management-system
```

### 2. Backend API

```bash
cd backend
cp ../.env.example .env
# Cập nhật DATABASE_URL, SESSION_SECRET, CORS_ORIGIN trong .env
npm install
npx prisma generate
npx prisma db push
npm run seed
npm run dev
```

Build production:
```bash
npm run build
npm start
```

### 3. Web Frontend

```bash
cd frontend
npm install
npm run dev
```

Build production:
```bash
npm run build
```

### 4. Ứng dụng Windows Desktop (PyQt6)

```bash
cd attendance-desktop
pip install -r requirements.txt
python hcmue_nfc_portable.py
```

Đóng gói `.exe`:
```bash
python -m PyInstaller --noconfirm --clean HCMUE-NFC-Portable.spec
```

### 5. Ứng dụng CLI Scanner (Windows & Linux)

```bash
cd attendance-cli
cargo build --release
```

Chạy nhanh:
```bash
./target/release/hcmue-diemdanh-cli --server https://tinhnguyen.tmkhiem.id.vn
```

### 6. Ứng dụng Android Native (Kotlin)

```bash
cd mobile/android
gradle assembleRelease
# Output: app/build/outputs/apk/release/app-release.apk
```

---

## Biến môi trường chính (`.env`)

| Biến | Mô tả |
| --- | --- |
| `DATABASE_URL` | Chuỗi kết nối PostgreSQL (`postgresql://user:pass@host:5432/hcmue_management`) |
| `PORT` | Cổng chạy Backend API (mặc định `3001`) |
| `SESSION_SECRET` | Khóa bí mật ký JWT/Cookie (tối thiểu 32 ký tự ngẫu nhiên ở production) |
| `CORS_ORIGIN` | Danh sách domain được phép gọi API (phân tách bằng dấu phẩy) |
| `TZ` | Múi giờ hệ thống (`Asia/Ho_Chi_Minh`) |

---

## Quy ước bảo mật & triển khai

- **Không bao giờ commit** tệp `.env`, chứng chỉ SSL, bản sao lưu cơ sở dữ liệu (`backups/`), dữ liệu cá nhân (`*.xlsx`), ảnh thẻ hay tệp build nặng (`.exe`, `.apk`).
- Luôn cấu hình `Cache-Control: no-cache, no-store, must-revalidate` cho `index.html` trên Nginx để trình duyệt nhận bản cập nhật mới nhất ngay lập tức.
- Kiểm tra sức khỏe dịch vụ sau triển khai qua endpoint `GET /api/health`.

---

## Bản quyền

Hệ thống quản lý nội bộ phát triển cho **Trường Đại học Sư phạm Thành phố Hồ Chí Minh (HCMUE)**.  
© 2026 Trương Minh Khiêm.
