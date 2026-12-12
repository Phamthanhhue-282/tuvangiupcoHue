import { Link } from "react-router-dom";
import { ArrowLeft, Check, X } from "lucide-react";
import { BrandLockup } from "@/components/Brand";
import { Footer } from "./HomePage";

const collected = [
  "Câu trả lời bạn chọn hoặc viết trong phiếu",
  "Thời điểm gửi, chỉ làm tròn tới giờ (ví dụ 14:00), để không thể đoán ai gửi lúc nào",
];
const notCollected = [
  "Họ tên, email, mã sinh viên, số điện thoại",
  "Địa chỉ IP, loại máy, trình duyệt, vị trí",
  "Cookie theo dõi, công cụ quảng cáo hay thống kê của bên thứ ba",
];

export default function PrivacyPage() {
  return (
    <div className="min-h-dvh bg-surface">
      <header className="hero-pattern py-6 text-white">
        <div className="mx-auto max-w-3xl px-5"><Link to="/"><BrandLockup light /></Link></div>
      </header>
      <main className="mx-auto max-w-3xl px-5 py-8">
        <Link to="/" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><ArrowLeft className="size-4" /> Trang chủ</Link>
        <h1 className="text-3xl font-extrabold">Quyền riêng tư</h1>
        <p className="mt-2 text-muted">Nhịp Lớp được thiết kế theo nguyên tắc “không thu thập thì không thể lộ”.</p>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <section className="rounded-2xl bg-white p-5 shadow-soft ring-1 ring-slate-200">
            <h2 className="font-bold">Những gì được lưu</h2>
            <ul className="mt-3 space-y-2 text-sm">{collected.map((x) => <li key={x} className="flex gap-2"><Check className="size-4 shrink-0 text-emerald-600" />{x}</li>)}</ul>
          </section>
          <section className="rounded-2xl bg-white p-5 shadow-soft ring-1 ring-slate-200">
            <h2 className="font-bold">Những gì KHÔNG được lưu</h2>
            <ul className="mt-3 space-y-2 text-sm">{notCollected.map((x) => <li key={x} className="flex gap-2"><X className="size-4 shrink-0 text-accent-600" />{x}</li>)}</ul>
          </section>
        </div>

        <div className="mt-6 space-y-4 rounded-2xl bg-white p-6 text-[15px] leading-relaxed shadow-soft ring-1 ring-slate-200">
          <p><b>Ngưỡng ẩn danh 5 người.</b> Giảng viên chỉ xem được thống kê và ý kiến khi một phiếu có từ 5 phản hồi trở lên. Quy tắc này được thực thi ngay trong cơ sở dữ liệu, không chỉ ở giao diện.</p>
          <p><b>Tự động che thông tin cá nhân.</b> Nếu bạn lỡ ghi email, số điện thoại, mã số hay “em tên là…”, hệ thống tự thay bằng “[đã ẩn]” trước khi lưu. Ý kiến được hiển thị theo thứ tự ngẫu nhiên, không kèm thời gian.</p>
          <p><b>Không đăng nhập, không cookie.</b> Trang phiếu không đặt cookie. Trình duyệt của bạn chỉ tự ghi nhớ “đã gửi phiếu này” để nhắc bạn, thông tin đó không được gửi lên máy chủ.</p>
          <p><b>Thời gian lưu.</b> Phản hồi được lưu tối đa 3 năm (giảng viên có thể cấu hình), sau đó có thể bị xóa vĩnh viễn.</p>
          <p><b>Lưu ý trung thực.</b> Ứng dụng không lưu định danh của bạn. Tuy vậy, nhà cung cấp hạ tầng (Vercel, Supabase) có thể giữ nhật ký truy cập kỹ thuật trong thời gian ngắn, ngoài phạm vi của ứng dụng; giảng viên không có giao diện hay quyền truy cập các nhật ký đó. Văn phong của ý kiến viết tay cũng có thể khiến người quen nhận ra, vì vậy bạn chỉ nên viết những gì mình thấy thoải mái.</p>
          <p><b>Trí tuệ nhân tạo (AI).</b> Tính năng AI mặc định tắt. Nếu sau này giảng viên bật, chỉ các ý kiến đã được che thông tin cá nhân và đủ ngưỡng 5 người mới có thể được gửi để tóm tắt.</p>
        </div>
      </main>
      <Footer />
    </div>
  );
}
