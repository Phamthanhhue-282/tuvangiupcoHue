-- Kiểm thử bảo mật & thống kê (AC-SEC-01..03, 07, 08, 15; AC-QB-01, 02; AC-AN-01; AC-SV-02)
-- Chạy trên CSDL đã nạp mock_supabase.sql + toàn bộ migration.
\set ON_ERROR_STOP 1
\set QUIET 1

create or replace function pg_temp.ok(cond boolean, label text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FAIL: %', label; end if;
  raise notice 'PASS: %', label;
end $$;

-- Hai tài khoản: GV (đầu tiên) và một tài khoản lạ
insert into auth.users(id, email, raw_user_meta_data) values
  ('11111111-1111-1111-1111-111111111111', 'gv@example.edu.vn', '{"full_name":"Giảng viên A"}'),
  ('22222222-2222-2222-2222-222222222222', 'la@example.com', '{}');

select pg_temp.ok((select count(*) from public.profiles) = 1, 'Chỉ tài khoản đầu tiên có hồ sơ');
select pg_temp.ok((select count(*) from public.questions where owner_id = '11111111-1111-1111-1111-111111111111') = 36,
                  'AC-QB-01: có đủ 36 câu A01–A11, B01–B11, C01–C14');
select pg_temp.ok((select count(*) from public.survey_templates where is_default) = 3, 'AC-QB-01: 3 mẫu mặc định');
select pg_temp.ok((select count(*) from public.template_questions tq join public.survey_templates t on t.id = tq.template_id where t.kind='A') = 7, 'Mẫu A có 7 câu');

-- ===== Giảng viên thiết lập dữ liệu =====
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","iat":' || extract(epoch from now())::bigint || '}', false);

insert into public.semesters(id, owner_id, name, academic_year, start_date, end_date, is_current)
values ('aaaaaaaa-0000-0000-0000-000000000001', auth.uid(), 'HK1 2026–2027', '2026–2027', '2026-09-01', '2027-01-15', true);
insert into public.courses(id, owner_id, code, name, credits)
values ('aaaaaaaa-0000-0000-0000-000000000002', auth.uid(), 'QTVP201', 'Nhập môn Quản trị văn phòng', 3);
insert into public.learning_outcomes(course_id, code, content, sort_order) values
  ('aaaaaaaa-0000-0000-0000-000000000002', 'CLO1', 'Trình bày được chức năng văn phòng', 1),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'CLO2', 'Soạn thảo được văn bản hành chính', 2);
insert into public.chapters(id, course_id, chapter_no, title)
values ('aaaaaaaa-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000002', 1, 'Tổng quan về văn phòng'),
       ('aaaaaaaa-0000-0000-0000-000000000013', 'aaaaaaaa-0000-0000-0000-000000000002', 2, 'Soạn thảo văn bản');
insert into public.topics(chapter_id, title, sort_order) values
  ('aaaaaaaa-0000-0000-0000-000000000003', 'Khái niệm văn phòng', 1),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'Chức năng văn phòng', 2);
insert into public.classes(id, owner_id, course_id, semester_id, class_code, display_name, expected_size)
values ('aaaaaaaa-0000-0000-0000-000000000004', auth.uid(), 'aaaaaaaa-0000-0000-0000-000000000002',
        'aaaaaaaa-0000-0000-0000-000000000001', 'N02', 'QTVP201 – Nhóm 02', 40);
insert into public.class_sessions(id, class_id, session_no, session_date, chapter_id, content, format)
values ('aaaaaaaa-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000004', 1, '2026-09-08',
        'aaaaaaaa-0000-0000-0000-000000000003', 'Khái niệm văn phòng', 'theory'),
       ('aaaaaaaa-0000-0000-0000-000000000006', 'aaaaaaaa-0000-0000-0000-000000000004', 2, '2026-09-15',
        'aaaaaaaa-0000-0000-0000-000000000003', 'Chức năng văn phòng', 'mixed');

-- AC-SEC-08
do $$ begin
  update public.app_settings set min_group_size = 3;
  raise exception 'FAIL: min_group_size < 5 được chấp nhận';
exception when check_violation then raise notice 'PASS: AC-SEC-08 không đặt được k < 5';
end $$;

-- Tạo khảo sát A, B, C
select public.create_survey_from_template(null, 'aaaaaaaa-0000-0000-0000-000000000004', 'A',
       'aaaaaaaa-0000-0000-0000-000000000005') as sa \gset
select public.create_survey_from_template(null, 'aaaaaaaa-0000-0000-0000-000000000004', 'A',
       'aaaaaaaa-0000-0000-0000-000000000006') as sa2 \gset
select public.create_survey_from_template(null, 'aaaaaaaa-0000-0000-0000-000000000004', 'B',
       null, 'aaaaaaaa-0000-0000-0000-000000000003') as sb \gset
select public.create_survey_from_template(null, 'aaaaaaaa-0000-0000-0000-000000000004', 'C') as sc \gset

select pg_temp.ok((select count(*) from public.survey_questions where survey_id = :'sa') = 7, 'Phiếu A có 7 câu');
select pg_temp.ok((select title from public.surveys where id = :'sa') = 'Buổi 1 – Khái niệm văn phòng – N02', 'Tiêu đề tự sinh');
select pg_temp.ok((select jsonb_array_length(options) from public.survey_questions where survey_id = :'sb' and sort_order = 2) = 2,
                  'B02 sinh phương án từ chủ đề của chương');
select pg_temp.ok((select jsonb_array_length(options) from public.survey_questions where survey_id = :'sb' and sort_order = 3) = 3,
                  'B03 = chủ đề + "Không có"');
select pg_temp.ok((select count(*) from public.survey_questions where survey_id = :'sc' and outcome_id is not null) = 2,
                  'C02 lặp theo từng CLO');
select pg_temp.ok((select count(*) from public.survey_questions where survey_id = :'sc') = 12, 'Phiếu C = 10 câu + 2 dòng CLO');
select pg_temp.ok((select intro_text from public.surveys where id = :'sc') like '%Nhập môn Quản trị văn phòng%', 'Lời mở đầu thay {tên học phần}');

select public.publish_survey(:'sa') ->> 'public_code' as code_a \gset
select public.publish_survey(:'sa2') ->> 'public_code' as code_a2 \gset
select public.publish_survey(:'sb') ->> 'public_code' as code_b \gset
select public.publish_survey(:'sc') ->> 'public_code' as code_c \gset
select pg_temp.ok(:'code_a' ~ '^[A-HJ-NP-Z2-9]{8}$', 'AC-SV-02: public_code đúng định dạng');
select pg_temp.ok((select status from public.surveys where id = :'sa') = 'open', 'Phát hành ngay => open');

-- ===== Sinh viên gửi qua service role (Edge Function) =====
reset role;
set role service_role;
select pg_temp.ok(public.public_get_survey('ZZZZZZZZ') is null, 'Mã sai => null');
select pg_temp.ok((public.public_get_survey(:'code_a') -> 'survey' ->> 'id') = :'sa', 'Lấy phiếu theo mã');
select pg_temp.ok(not (public.public_get_survey(:'code_a') -> 'survey' ? 'response_count'), 'Phiếu công khai không lộ số phản hồi');

-- 4 phản hồi cho phiếu A
do $$
declare
  sid uuid := (select id from public.surveys where title like 'Buổi 1%');
  code text := (select public_code from public.surveys where title like 'Buổi 1%');
  q1 uuid := (select id from public.survey_questions where survey_id = sid and sort_order = 1);
  q2 uuid := (select id from public.survey_questions where survey_id = sid and sort_order = 2);
  q6 uuid := (select id from public.survey_questions where survey_id = sid and sort_order = 6);
  vals int[] := array[5,4,4,3];
  i int;
begin
  for i in 1..4 loop
    if public.insert_response(sid, code, jsonb_build_array(
         jsonb_build_object('question_id', q1, 'likert', vals[i]),
         jsonb_build_object('question_id', q2, 'choices', jsonb_build_array(case when i <= 2 then 'ok' else 'fast' end)),
         jsonb_build_object('question_id', q6, 'text', 'Cần thêm ví dụ công văn thực tế ' || i))) <> 'ok' then
      raise exception 'insert fail';
    end if;
  end loop;
end $$;

select pg_temp.ok(public.insert_response(:'sa', 'WRONGCOD', '[]') = 'unavailable', 'Sai mã => unavailable');
select pg_temp.ok(public.insert_response(:'sa', :'code_a',
   jsonb_build_array(jsonb_build_object('question_id', (select id from public.survey_questions where survey_id = :'sa' and sort_order = 1), 'likert', 9))) = 'invalid',
   'Likert ngoài 1–5 bị từ chối');
select pg_temp.ok(public.insert_response(:'sa', :'code_a',
   jsonb_build_array(jsonb_build_object('question_id', (select id from public.survey_questions where survey_id = :'sb' limit 1), 'likert', 3))) = 'invalid',
   'Câu hỏi không thuộc khảo sát bị từ chối');
select pg_temp.ok(public.insert_response(:'sa', :'code_a',
   jsonb_build_array(jsonb_build_object('question_id', (select id from public.survey_questions where survey_id = :'sa' and sort_order = 2), 'choices', '["hack"]'::jsonb))) = 'invalid',
   'Phương án lạ bị từ chối');
select pg_temp.ok((select count(*) from public.responses where survey_id = :'sa') = 4, 'Phiếu lỗi không để lại dòng nào');
select pg_temp.ok((select bool_and(submitted_hour = date_trunc('hour', submitted_hour)) from public.responses), 'AC-SEC-15: submitted_hour làm tròn giờ');
select pg_temp.ok(public.hit_rate('test', 2) and public.hit_rate('test', 2) and not public.hit_rate('test', 2), 'Rate limit chặn lượt thứ 3/2');

-- ===== GV xem thống kê khi n = 4 < k =====
reset role;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","iat":' || extract(epoch from now())::bigint || '}', false);
select pg_temp.ok((public.get_survey_stats(:'sa') ->> 'suppressed')::boolean, 'AC-SEC-07: 4 phản hồi => suppressed');
select pg_temp.ok(not (public.get_survey_stats(:'sa') ? 'questions'), 'AC-SEC-07: không có số liệu khi < k');
select pg_temp.ok((public.get_open_answers(:'sa') ->> 'suppressed')::boolean, 'Ý kiến mở bị khóa khi < k');

-- AC-SEC-02: không đọc trực tiếp responses/answers
do $$ begin
  perform * from public.responses;
  raise exception 'FAIL: GV đọc được responses';
exception when insufficient_privilege then raise notice 'PASS: AC-SEC-02 responses bị từ chối';
end $$;
do $$ begin
  perform * from public.answers;
  raise exception 'FAIL: GV đọc được answers';
exception when insufficient_privilege then raise notice 'PASS: AC-SEC-02 answers bị từ chối';
end $$;

-- Thêm phản hồi thứ 5
reset role;
set role service_role;
select public.insert_response(:'sa', :'code_a', jsonb_build_array(
  jsonb_build_object('question_id', (select id from public.survey_questions where survey_id = :'sa' and sort_order = 1), 'likert', 2),
  jsonb_build_object('question_id', (select id from public.survey_questions where survey_id = :'sa' and sort_order = 6), 'text', 'Tốc độ hơi nhanh, mong thêm ví dụ công văn'))) as r5 \gset
select pg_temp.ok(:'r5' = 'ok', 'Phản hồi thứ 5 ghi được');

reset role;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","iat":' || extract(epoch from now())::bigint || '}', false);
select public.get_survey_stats(:'sa') as st \gset
select pg_temp.ok(not (:'st'::jsonb ->> 'suppressed')::boolean, 'AC-SEC-07: 5 phản hồi => có số liệu');
-- AC-AN-01: likert 5,4,4,3,2 => mean 3.60, sd 1.14, agree 60%
select pg_temp.ok((:'st'::jsonb -> 'questions' -> 0 ->> 'mean')::numeric = 3.60, 'AC-AN-01: trung bình 3,60');
select pg_temp.ok((:'st'::jsonb -> 'questions' -> 0 ->> 'sd')::numeric = 1.14, 'AC-AN-01: độ lệch chuẩn 1,14');
select pg_temp.ok((:'st'::jsonb -> 'questions' -> 0 ->> 'agree_pct')::numeric = 60.0, 'AC-AN-01: % đồng ý 60');
select pg_temp.ok((:'st'::jsonb -> 'questions' -> 1 -> 'choices' ->> 'ok')::int = 2, 'Đếm lựa chọn "Vừa phải" = 2');
select pg_temp.ok(jsonb_array_length(public.get_open_answers(:'sa') -> 'items') = 5, 'Có 5 ý kiến mở');
select pg_temp.ok(not ((public.get_open_answers(:'sa') -> 'items' -> 0) ? 'submitted_hour'), 'Ý kiến mở không kèm thời gian');
select pg_temp.ok(jsonb_array_length(public.get_open_answers(:'sa', null, 'nhanh') -> 'items') = 1, 'Lọc theo từ khóa');
select public.get_keyword_freq(array[:'sa']::uuid[]) as kw \gset
select pg_temp.ok(exists (select 1 from jsonb_array_elements(:'kw'::jsonb -> 'phrases') e where e->>'term' = 'ví dụ'), 'Từ khóa: cụm "ví dụ"');
select pg_temp.ok(not exists (select 1 from jsonb_array_elements(:'kw'::jsonb -> 'words') e where e->>'term' in ('và','là','của','thêm')), 'Từ khóa bỏ stopword');

-- Trend: buổi 1 có số liệu, buổi 2 bị ẩn
select public.get_class_trend('aaaaaaaa-0000-0000-0000-000000000004', 'A') as tr \gset
select pg_temp.ok(jsonb_array_length(:'tr'::jsonb -> 'points') = 2, 'Xu hướng có 2 điểm');
select pg_temp.ok((:'tr'::jsonb -> 'points' -> 1 ->> 'suppressed')::boolean and not ((:'tr'::jsonb -> 'points' -> 1) ? 'mean'), 'Điểm < k bị ẩn');
select pg_temp.ok((public.get_compare('chapters', array['aaaaaaaa-0000-0000-0000-000000000003','aaaaaaaa-0000-0000-0000-000000000013']::uuid[]) -> 'groups' -> 1 ->> 'suppressed')::boolean,
                  'So sánh chương: nhóm < k bị ẩn');
select pg_temp.ok((public.get_dashboard('aaaaaaaa-0000-0000-0000-000000000001') ->> 'open_count')::int = 4, 'Dashboard đếm 4 phiếu đang mở');
select pg_temp.ok((public.get_dashboard('aaaaaaaa-0000-0000-0000-000000000001') ->> 'avg_score')::numeric = 3.60, 'Dashboard điểm TB chỉ từ khảo sát ≥ k');

-- Quản lý ý kiến: ẩn một ý kiến
select (public.get_open_answers(:'sa', null, 'nhanh') -> 'items' -> 0 ->> 'id')::bigint as aid \gset
select public.set_answer_flags(:aid, true, true);
select pg_temp.ok(jsonb_array_length(public.get_open_answers(:'sa') -> 'items') = 4, 'Ý kiến bị ẩn không còn trong danh sách');
insert into public.answer_tags(answer_id, tag_id) select :aid, id from public.tags where name = 'Thiếu ví dụ';
select pg_temp.ok(jsonb_array_length(public.get_open_answers(:'sa', null, null, (select id from public.tags where name='Thiếu ví dụ'), 'x', true) -> 'items') = 1, 'Lọc theo nhãn');

-- Khóa câu hỏi đã có dữ liệu (FR-QB-04)
do $$ begin
  update public.questions set text = 'Sửa đổi' where code = 'A01' and owner_id = auth.uid();
  raise exception 'FAIL: sửa được câu đã có dữ liệu';
exception when check_violation then raise notice 'PASS: AC-QB-02 câu đã có dữ liệu bị khóa';
end $$;
select public.new_question_version((select id from public.questions where code = 'A01'), '{"text":"Nội dung hôm nay dễ hiểu (v2)."}') as qv \gset
select pg_temp.ok((select version from public.questions where id = :'qv') = 2, 'AC-QB-02: tạo phiên bản 2');
select pg_temp.ok((select text from public.survey_questions where survey_id = :'sa' and sort_order = 1) = 'Nội dung tiết học hôm nay dễ hiểu đối với tôi.', 'AC-QB-02: khảo sát cũ giữ nội dung cũ');
select pg_temp.ok(exists (select 1 from public.template_questions where question_id = :'qv'), 'Mẫu chuyển sang phiên bản mới');

-- Không xóa khảo sát có phản hồi, không sửa câu hỏi của nó
do $$ begin
  delete from public.surveys where title like 'Buổi 1%';
  raise exception 'FAIL: xóa được khảo sát có phản hồi';
exception when foreign_key_violation then raise notice 'PASS: không xóa được khảo sát có phản hồi';
end $$;
do $$ declare c int; begin
  update public.survey_questions set text = 'x' where survey_id = (select id from public.surveys where title like 'Buổi 1%');
  get diagnostics c = row_count;
  if c > 0 then raise exception 'FAIL: sửa được câu hỏi của khảo sát có phản hồi'; end if;
  raise notice 'PASS: không sửa được câu hỏi của khảo sát đã có phản hồi';
exception when check_violation then raise notice 'PASS: không sửa được câu hỏi của khảo sát đã có phản hồi';
end $$;

-- Đổi mã
select public.rotate_survey_code(:'sa') as newcode \gset
select pg_temp.ok(:'newcode' <> :'code_a', 'Đổi mã tạo mã mới');

-- ===== Tài khoản lạ (AC-SEC-03) =====
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', false);
select pg_temp.ok((select count(*) from public.surveys) = 0, 'AC-SEC-03: tài khoản lạ không thấy khảo sát');
select pg_temp.ok((select count(*) from public.questions) = 0, 'AC-SEC-03: không thấy câu hỏi');
select pg_temp.ok((select count(*) from public.courses) = 0, 'AC-SEC-03: không thấy học phần');
do $$ begin
  perform public.get_survey_stats((select id from public.surveys limit 1));
  perform public.get_survey_stats('00000000-0000-0000-0000-000000000000');
  raise exception 'FAIL';
exception when insufficient_privilege then raise notice 'PASS: AC-SEC-03 không gọi được thống kê';
end $$;
do $$ begin
  insert into public.courses(owner_id, code, name) values (auth.uid(), 'X', 'X');
  raise exception 'FAIL: tài khoản lạ tạo được dữ liệu';
exception when insufficient_privilege then raise notice 'PASS: tài khoản không phải admin không ghi được';
end $$;

-- ===== anon (AC-SEC-01) =====
reset role;
set role anon;
select set_config('request.jwt.claims', '', false);
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    begin
      execute format('select 1 from public.%I limit 1', t);
      raise exception 'FAIL: anon đọc được %', t;
    exception when insufficient_privilege then null;
    end;
  end loop;
  raise notice 'PASS: AC-SEC-01 anon không đọc được bảng nào';
end $$;
do $$ begin
  insert into public.responses(survey_id) values ((select '00000000-0000-0000-0000-000000000000'::uuid));
  raise exception 'FAIL';
exception when insufficient_privilege then raise notice 'PASS: AC-SEC-01 anon không insert được responses';
end $$;
do $$ begin
  perform public.public_get_survey('ABCDEFGH');
  raise exception 'FAIL';
exception when insufficient_privilege then raise notice 'PASS: anon không gọi trực tiếp hàm nội bộ';
end $$;

-- ===== Xóa dữ liệu học kỳ =====
reset role;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","iat":' || (extract(epoch from now())::bigint - 600) || '}', false);
do $$ begin
  perform public.purge_semester_responses('aaaaaaaa-0000-0000-0000-000000000001', 'HK1 2026–2027');
  raise exception 'FAIL';
exception when insufficient_privilege then raise notice 'PASS: AC-ST-02 cần đăng nhập lại';
end $$;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","iat":' || extract(epoch from now())::bigint || '}', false);
select pg_temp.ok(public.purge_semester_responses('aaaaaaaa-0000-0000-0000-000000000001', 'HK1 2026–2027') = 5, 'AC-ST-02: xóa 5 phản hồi');
reset role;
select pg_temp.ok((select count(*) from public.responses) = 0, 'Không còn phản hồi');
select pg_temp.ok((select count(*) from public.audit_logs where action = 'delete_semester_data') = 1, 'Ghi nhật ký xóa');

-- AC-SEC-04: rà schema
select pg_temp.ok(not exists (select 1 from information_schema.columns where table_schema = 'public'
  and table_name in ('responses','answers','rate_buckets')
  and column_name ~* '(ip|user_agent|fingerprint|device|email|student|name|token)'), 'AC-SEC-04: không có cột định danh');

\echo '>>> TẤT CẢ KIỂM THỬ ĐÃ CHẠY'
