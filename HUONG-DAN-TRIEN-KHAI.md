# Hướng dẫn đưa Nhịp Lớp lên mạng (dành cho người không lập trình)

Bạn cần 3 tài khoản miễn phí: **GitHub** (giữ mã nguồn), **Supabase** (cơ sở dữ liệu và đăng nhập), **Vercel** (đưa trang web lên mạng). Làm lần lượt từ Bước 1 đến Bước 6, mất khoảng 30–45 phút. Giao diện các trang có thể khác một chút theo thời gian, nhưng tên mục thường giữ nguyên.

> **Quy tắc an toàn quan trọng nhất:** Supabase có hai loại khóa. Khóa **publishable/anon** (công khai) được phép dán vào Vercel. Khóa **secret/service_role** (bí mật) **không bao giờ** dán vào Vercel, vào mã nguồn, hay gửi cho bất kỳ ai (kể cả Claude). Các Edge Function tự có sẵn khóa bí mật, bạn không cần làm gì với nó.

---

## Bước 1. Tạo dự án Supabase và cơ sở dữ liệu

1. Vào **supabase.com** → **Start your project** → đăng nhập (có thể dùng tài khoản GitHub).
2. Bấm **New project**:
   - *Name*: `nhip-lop`
   - *Database Password*: bấm **Generate**, rồi lưu mật khẩu này vào nơi an toàn.
   - *Region*: **Southeast Asia (Singapore)**.
   - Bấm **Create new project** và chờ khoảng 2 phút.
3. Ở thanh bên trái chọn **SQL Editor** → **New query**.
4. Mở file `supabase/setup.sql` trong thư mục mã nguồn (bằng Notepad hoặc TextEdit), chọn tất cả (Ctrl+A), sao chép, rồi dán vào ô soạn thảo.
5. Bấm **Run**. Khi thấy dòng *Success. No rows returned* là xong. Chỉ chạy **một lần**.

## Bước 2. Tạo hai Edge Function (nơi nhận phiếu của sinh viên)

Làm hai lần, mỗi lần cho một hàm:

| Lần | Tên hàm (gõ chính xác) | File cần dán |
|---|---|---|
| 1 | `get-public-survey` | `supabase/functions/get-public-survey/index.ts` |
| 2 | `submit-response` | `supabase/functions/submit-response/index.ts` |

1. Thanh bên trái chọn **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Đặt tên hàm theo bảng trên.
3. Xóa hết mã mẫu trong ô soạn thảo, dán toàn bộ nội dung file tương ứng.
4. Bấm **Deploy function**.
5. Mở hàm vừa tạo → thẻ **Details** (hoặc **Settings**) → **tắt** mục **Verify JWT / Enforce JWT verification** → **Save**. Bước này bắt buộc, vì sinh viên không đăng nhập.

## Bước 3. Tạo tài khoản giảng viên và khóa đăng ký

1. **Authentication** → **Users** → **Add user** → **Create new user**:
   - Email của bạn, mật khẩu ít nhất 12 ký tự.
   - Đánh dấu **Auto Confirm User**.
   - Bấm **Create user**. Tài khoản đầu tiên tự động trở thành giảng viên quản trị, kèm sẵn 36 câu hỏi và 3 mẫu phiếu A, B, C.
2. **Authentication** → **Sign In / Providers** (hoặc *Providers*):
   - **Tắt** mục **Allow new users to sign up** để không ai tự đăng ký được.
   - **Giữ nguyên** nhà cung cấp **Email** ở trạng thái bật. Nếu tắt Email thì chính bạn cũng không đăng nhập được.
3. Lấy hai thông tin dùng ở Bước 5: **Project Settings** → **API Keys** (hoặc *Data API*):
   - **Project URL**, có dạng `https://abcdxyz.supabase.co`.
   - **Publishable key** (`sb_publishable_…`) hoặc **anon public** key (`eyJ…`).
   - Không sao chép khóa *secret* hay *service_role*.

## Bước 4. Đưa mã nguồn lên GitHub

1. Vào **github.com**, đăng ký hoặc đăng nhập.
2. Bấm **+** (góc trên phải) → **New repository**:
   - *Repository name*: `nhip-lop`
   - Chọn **Private**.
   - Bấm **Create repository**.
3. Trên trang kho vừa tạo, bấm liên kết **uploading an existing file**.
4. Giải nén file `nhip-lop-source.zip`. Mở thư mục `nhip-lop`, chọn **tất cả file và thư mục bên trong** (không chọn chính thư mục `nhip-lop`), rồi kéo thả vào trang GitHub.
5. Chờ tải xong, bấm **Commit changes**.

> Nếu bạn kết nối GitHub với Claude, Claude có thể làm thay bước này.

## Bước 5. Đưa trang web lên Vercel

1. Vào **vercel.com** → **Sign Up** → **Continue with GitHub**.
2. **Add New…** → **Project** → chọn kho `nhip-lop` → **Import**. Nếu không thấy kho, bấm **Adjust GitHub App Permissions** và cho phép truy cập kho này.
3. *Framework Preset* sẽ tự nhận **Vite**. Giữ nguyên.
4. Mở **Environment Variables** và thêm hai biến:

| Name | Value |
|---|---|
| `VITE_SUPABASE_URL` | Project URL ở Bước 3 |
| `VITE_SUPABASE_ANON_KEY` | Publishable/anon key ở Bước 3 |

5. Bấm **Deploy** và chờ khoảng 1 phút. Vercel sẽ cấp địa chỉ dạng `https://nhip-lop-xxxx.vercel.app`. Hãy sao chép địa chỉ này.

## Bước 6. Nối Vercel với Supabase (bắt buộc)

1. Supabase → **Edge Functions** → **Secrets** (hoặc *Manage secrets*) → **Add new secret**:
   - Name: `ALLOWED_ORIGIN`
   - Value: địa chỉ Vercel, ví dụ `https://nhip-lop-xxxx.vercel.app` (không có dấu `/` ở cuối)
   - Bấm **Save**.
2. Supabase → **Authentication** → **URL Configuration**:
   - *Site URL*: địa chỉ Vercel.
   - *Redirect URLs*: thêm `https://nhip-lop-xxxx.vercel.app/reset-password`.
   - Bấm **Save**.

## Bước 7. Dùng thử

1. Mở `https://…vercel.app/login` và đăng nhập bằng tài khoản ở Bước 3.
2. **Cài đặt**: điền họ tên, đơn vị. Nên **bật xác thực 2 lớp**.
3. **Lớp & học kỳ** → tạo học kỳ (đánh dấu là học kỳ hiện tại).
4. **Học phần** → thêm học phần, chuẩn đầu ra (CLO), các chương.
5. **Lớp & học kỳ** → thêm lớp → vào lớp → thêm buổi học.
6. Bấm **Phiếu nhanh** → chiếu mã QR cho sinh viên quét.
7. Khi có từ 5 phản hồi trở lên, vào **Khảo sát** → **Kết quả** để xem thống kê.

---

## Khi gặp sự cố

| Hiện tượng | Cách xử lý |
|---|---|
| Trang báo “Chưa cấu hình Supabase” | Kiểm tra lại hai biến ở Bước 5. Sửa xong vào Vercel → **Deployments** → **Redeploy**. |
| Sinh viên mở mã báo lỗi / “Hệ thống đang bận” | Kiểm tra `ALLOWED_ORIGIN` (Bước 6) và chắc chắn đã **tắt Verify JWT** cho cả hai hàm (Bước 2). |
| Đăng nhập báo “Email logins are disabled” | Bật lại nhà cung cấp Email (Bước 3, mục 2). |
| Đăng nhập xong báo “không có quyền quản trị” | Tài khoản này không phải tài khoản được tạo đầu tiên. Chỉ tài khoản đầu tiên là giảng viên. |
| Quên mật khẩu | Ở trang đăng nhập chọn “Quên mật khẩu”. Email đặt lại sẽ dẫn về `/reset-password`. |

## Gói miễn phí và sao lưu
- Dự án Supabase miễn phí sẽ **tạm dừng nếu 7 ngày không có ai truy cập**. Khi đó vào supabase.com bấm **Restore** là dùng lại được, dữ liệu vẫn còn.
- Định kỳ vào **Cài đặt → Dữ liệu → Tải bản sao lưu Excel**, và xuất Excel các khảo sát quan trọng.
