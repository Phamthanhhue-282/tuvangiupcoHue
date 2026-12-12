# Nhịp Lớp – Lắng nghe để dạy tốt hơn

Web-app thu phản hồi **ẩn danh** của sinh viên sau tiết học, chương và học phần. Giảng viên dùng phản hồi để xem thống kê, phân tích, lập kế hoạch cải tiến và xuất báo cáo. Giao diện theo bộ nhận diện APAG (Học viện Hành chính và Quản trị công).

- **Người không lập trình:** đọc [HUONG-DAN-TRIEN-KHAI.md](HUONG-DAN-TRIEN-KHAI.md).
- **Đặc tả yêu cầu:** [docs/SRS.md](docs/SRS.md).

## Công nghệ
React 18 + TypeScript + Vite · Tailwind CSS 4 · Recharts · Supabase (Postgres, Auth, RLS, Edge Functions, Storage) · Vercel.

## Cấu trúc
```
src/public/        Trang sinh viên: nhập mã, làm phiếu, quyền riêng tư (không dùng supabase-js)
src/admin/         Khu giảng viên (tải lười): tổng quan, học phần, lớp, khảo sát, phân tích, cải tiến, báo cáo, cài đặt
src/components/    UI dùng chung, biểu đồ, logo APAG
src/lib/           Supabase client (chỉ khóa anon), API công khai, che PII, định dạng
supabase/migrations/  0001 schema · 0002 RLS · 0003 hàm SQL (k-ẩn danh) · 0004 dữ liệu mẫu
supabase/setup.sql    Gộp 0001–0004 để dán một lần vào SQL Editor
supabase/functions/   get-public-survey, submit-response (một file, không phụ thuộc thư viện ngoài)
supabase/tests/       Kiểm thử SQL (RLS, k-ẩn danh, chống sửa dữ liệu)
```

## Chạy trên máy
```bash
npm install
cp .env.example .env.local      # điền VITE_SUPABASE_URL và VITE_SUPABASE_ANON_KEY
npm run dev
```
Supabase cục bộ (cần Docker): `npx supabase start`, rồi `npx supabase functions serve`.

## Kiểm tra trước khi triển khai
```bash
npm run typecheck && npm test && npm run build && npm run check:secrets
```

## Nguyên tắc bảo mật (không được phá vỡ)
1. Không lưu bất kỳ định danh nào của sinh viên: IP, thiết bị, email, mã SV, token phiên. Thời điểm gửi chỉ làm tròn theo giờ.
2. Vai trò `anon` không có quyền trên bảng nào. Sinh viên chỉ đi qua hai Edge Function.
3. Khóa `service_role`/secret chỉ nằm trong Supabase Secrets, **không bao giờ** đặt trong biến `VITE_*` hay mã giao diện.
4. Mọi số liệu tổng hợp đều lấy qua hàm SQL có ngưỡng k ≥ 5.
