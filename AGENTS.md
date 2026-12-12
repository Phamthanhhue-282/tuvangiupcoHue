# Hướng dẫn cho trợ lý lập trình (AI agents)

Đọc `docs/SRS.md` trước khi sửa. Các ràng buộc **bắt buộc**:
- Không thêm cột, header hay log nào chứa định danh sinh viên (IP, user-agent, fingerprint, email, MSSV, session token). Test `src/lib/redact.test.ts` (AC-SEC-05) sẽ grep các Edge Function.
- Không tạo policy RLS cho `anon`. Ghi phản hồi chỉ qua `submit-response` → RPC `insert_response`.
- Không đọc bảng `responses`/`answers` trực tiếp từ giao diện. Dùng hàm SQL (`get_survey_stats`, `get_open_answers`, …), vì các hàm này áp dụng k ≥ 5.
- Không dùng `SUPABASE_SERVICE_ROLE_KEY` hay khóa AI trong `src/` hoặc biến `VITE_*`. Chạy `npm run check:secrets` sau khi build.
- Khối `redactPII` trong `supabase/functions/submit-response/index.ts` phải giống hệt `src/lib/redact.ts` (đã có test).
- Edge Function giữ dạng một file, không import thư viện ngoài (triển khai bằng cách dán vào Dashboard).
- Giao diện tiếng Việt. Màu thương hiệu dùng token `brand-*` (navy #1e1b4b) và `accent-*` (đỏ #e11d48) trong `src/index.css`.
- Kiểm thử SQL: `supabase/tests/rls_and_stats.test.sql` (chạy với `mock_supabase.sql` trên Postgres 16+ hoặc Supabase cục bộ).
