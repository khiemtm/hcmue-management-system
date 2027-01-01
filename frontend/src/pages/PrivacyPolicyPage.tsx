import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, ArrowLeft, Camera, Nfc, Lock, Mail } from 'lucide-react';

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 py-8 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs p-6 sm:p-8 space-y-6 hcmue-page-enter">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <img src="/logo_hcmue.png" alt="HCMUE Portal" className="w-10 h-10 object-contain" />
            <div>
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                Chính sách bảo mật — HCMUE Portal
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Hệ thống Quản lý Hoạt động Nhà trường • Cập nhật: 01/01/2027
              </p>
            </div>
          </div>
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Đăng nhập
          </Link>
        </div>

        <section className="space-y-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#1e3a5f] dark:text-sky-400" />
            1. Phạm vi áp dụng
          </h2>
          <p>
            Chính sách này áp dụng cho ứng dụng di động <strong>HCMUE Portal</strong> (Android), ứng dụng máy tính
            <strong> HCMUE Portal</strong> (Windows) và cổng thông tin web tại{' '}
            <code className="text-xs bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
              https://tinhnguyen.tmkhiem.id.vn
            </code>
            , phục vụ sinh viên, cán bộ và ban tổ chức các hoạt động, hội nghị tại Trường Đại học Sư phạm TP.HCM.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#1e3a5f] dark:text-sky-400" />
            2. Dữ liệu được thu thập và mục đích sử dụng
          </h2>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              <strong>Thông tin tài khoản và hồ sơ học vụ/công tác</strong>: Mã số sinh viên hoặc Mã cán bộ, họ tên,
              đơn vị/khoa, chức danh và lịch sử tham gia hoạt động/hội nghị — dùng để xác thực đăng nhập, tra cứu chỗ
              ngồi, điểm danh và tổng hợp ngày tình nguyện.
            </li>
            <li>
              <strong>Mã định danh thẻ (RFID/NFC, mã QR)</strong>: Chỉ dùng để đối chiếu điểm danh tại các buổi hoạt
              động và hội nghị được cấp quyền.
            </li>
            <li>
              <strong>Phiên đăng nhập cục bộ</strong>: Lưu cookie phiên đăng nhập an toàn trên thiết bị để duy trì trạng
              thái làm việc; bị xóa hoàn toàn khi người dùng đăng xuất.
            </li>
          </ul>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Camera className="w-4 h-4 text-[#1e3a5f] dark:text-sky-400" />
            3. Quyền truy cập thiết bị (Camera &amp; NFC)
          </h2>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              <strong>Camera</strong>: Chỉ kích hoạt khi người dùng mở chức năng quét mã QR điểm danh hoặc tải ảnh đại
              biểu. Ứng dụng không ghi hình nền, không lưu ảnh camera khi quét QR.
            </li>
            <li className="flex items-start gap-1.5">
              <span>
                <strong>NFC</strong>: Chỉ đọc mã UID thẻ sinh viên/cán bộ khi ứng dụng đang mở màn hình điểm danh.
              </span>
            </li>
            <li>
              <strong>Thông báo (Notifications)</strong>: Dùng để hiển thị trạng thái giữ kết nối khi đang mở phiên điểm
              danh trên Android.
            </li>
          </ul>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Nfc className="w-4 h-4 text-[#1e3a5f] dark:text-sky-400" />
            4. Bảo mật, chia sẻ và lưu trữ dữ liệu
          </h2>
          <p>
            Toàn bộ dữ liệu trao đổi giữa ứng dụng và máy chủ được mã hóa qua giao thức <strong>HTTPS (TLS)</strong>.
            Hệ thống <strong>không bán, không cho thuê và không chia sẻ dữ liệu cá nhân</strong> cho bên thứ ba phục vụ
            quảng cáo. Dữ liệu chỉ phục vụ công tác quản lý hoạt động nội bộ của nhà trường.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Mail className="w-4 h-4 text-[#1e3a5f] dark:text-sky-400" />
            5. Quyền của người dùng &amp; Yêu cầu xóa dữ liệu
          </h2>
          <p>
            Người dùng có quyền xem, yêu cầu chỉnh sửa thông tin cá nhân hoặc yêu cầu xóa tài khoản/dữ liệu liên quan
            bằng cách liên hệ quản trị viên hệ thống qua email:{' '}
            <a
              href="mailto:tmkhiem@hcmue.edu.vn"
              className="font-semibold text-[#1e3a5f] dark:text-sky-400 hover:underline"
            >
              tmkhiem@hcmue.edu.vn
            </a>{' '}
            (hoặc liên hệ trực tiếp ban quản trị hệ thống tại Trường ĐH Sư phạm TP.HCM). Yêu cầu sẽ được xử lý trong
            vòng 07 ngày làm việc.
          </p>
        </section>

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-400 text-center">
          © 2026–2027 HCMUE Portal • Phát triển bởi Trương Minh Khiêm
        </div>
      </div>
    </div>
  );
}
