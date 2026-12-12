-- =====================================================================
-- Nhịp Lớp – 0004: Bộ câu hỏi chuẩn và 3 mẫu khảo sát (SRS mục 10)
-- Được nạp tự động cho tài khoản giảng viên khi tài khoản được tạo.
-- =====================================================================

create or replace function public.seed_owner_defaults(p_owner uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  dy constant jsonb := '["Rất không đồng ý","Không đồng ý","Phân vân","Đồng ý","Rất đồng ý"]';
  md constant jsonb := '["Rất thấp","Thấp","Trung bình","Cao","Rất cao"]';
  cl constant jsonb := '["Rất kém","Kém","Trung bình","Tốt","Rất tốt"]';
  ta uuid; tb uuid; tc uuid;
begin
  if exists (select 1 from public.questions where owner_id = p_owner and is_seed) then
    return;
  end if;

  insert into public.questions(owner_id, code, text, type, likert_labels, options, options_source, allow_other,
                               max_choices, criterion, scopes, uses_outcomes, is_seed) values
  -- Mẫu A – sau tiết học
  (p_owner,'A01','Nội dung tiết học hôm nay dễ hiểu đối với tôi.','likert5',dy,null,null,false,null,'clarity','{A}',false,true),
  (p_owner,'A02','Tốc độ giảng bài hôm nay đối với bạn thế nào?','single_choice',null,
    '[{"value":"too_slow","label":"Quá chậm"},{"value":"slow","label":"Hơi chậm"},{"value":"ok","label":"Vừa phải"},{"value":"fast","label":"Hơi nhanh"},{"value":"too_fast","label":"Quá nhanh"}]',
    null,false,null,'pace','{A}',false,true),
  (p_owner,'A03','Cách trình bày (bài giảng, slide, bảng) rõ ràng, dễ theo dõi.','likert5',dy,null,null,false,null,'presentation','{A}',false,true),
  (p_owner,'A04','Các ví dụ, tình huống thực tiễn giúp tôi hiểu bài hơn.','likert5',dy,null,null,false,null,'examples','{A}',false,true),
  (p_owner,'A05','Tôi có cơ hội đặt câu hỏi, thảo luận hoặc tham gia hoạt động trong tiết học.','likert5',dy,null,null,false,null,'interaction','{A}',false,true),
  (p_owner,'A06','Nội dung nào hôm nay bạn thấy còn khó hiểu?','open_text',null,null,null,false,null,'difficulty','{A}',false,true),
  (p_owner,'A07','Bạn mong muốn điều gì cho tiết học tiếp theo?','open_text',null,null,null,false,null,'suggestion','{A}',false,true),
  (p_owner,'A08','Hoạt động nào hôm nay giúp bạn học hiệu quả nhất? (chọn tối đa 2)','multi_choice',null,
    '[{"value":"lecture","label":"Nghe giảng"},{"value":"examples","label":"Ví dụ/tình huống"},{"value":"group","label":"Thảo luận nhóm"},{"value":"computer","label":"Thực hành trên máy"},{"value":"qa","label":"Hỏi đáp"},{"value":"game","label":"Trò chơi/câu đố"}]',
    null,true,2,'activities','{A}',false,true),
  (p_owner,'A09','Sau tiết học, tôi tự tin có thể làm được nội dung đã học (VD soạn một văn bản, sắp xếp một lịch công tác).','likert5',dy,null,null,false,null,'mastery','{A}',false,true),
  (p_owner,'A10','Lượng kiến thức trong tiết học hôm nay','single_choice',null,
    '[{"value":"too_little","label":"Quá ít"},{"value":"little","label":"Hơi ít"},{"value":"ok","label":"Vừa đủ"},{"value":"much","label":"Hơi nhiều"},{"value":"too_much","label":"Quá nhiều"}]',
    null,false,null,'pace','{A}',false,true),
  (p_owner,'A11','Tài liệu/học liệu của tiết học hữu ích.','likert5',dy,null,null,false,null,'materials','{A}',false,true),
  -- Mẫu B – sau chương/chủ đề
  (p_owner,'B01','Mức độ nắm vững kiến thức của chương này của tôi','likert5',md,null,null,false,null,'mastery','{B}',false,true),
  (p_owner,'B02','Những nội dung nào của chương bạn thấy hữu ích nhất? (chọn tối đa 3)','multi_choice',null,
    '[]','chapter_topics',true,3,'usefulness','{B}',false,true),
  (p_owner,'B03','Những nội dung nào bạn thấy khó tiếp thu? (chọn tối đa 3)','multi_choice',null,
    '[{"value":"none","label":"Không có"}]','chapter_topics',true,3,'difficulty','{B}',false,true),
  (p_owner,'B04','Các buổi thảo luận và bài tập của chương giúp tôi hiểu sâu hơn.','likert5',dy,null,null,false,null,'activities','{B}',false,true),
  (p_owner,'B05','Tôi có thể vận dụng kiến thức của chương vào công việc văn phòng thực tế.','likert5',dy,null,null,false,null,'application','{B}',false,true),
  (p_owner,'B06','Khối lượng bài tập của chương','single_choice',null,
    '[{"value":"too_little","label":"Quá ít"},{"value":"little","label":"Hơi ít"},{"value":"ok","label":"Vừa phải"},{"value":"much","label":"Hơi nhiều"},{"value":"too_much","label":"Quá nhiều"}]',
    null,false,null,'activities','{B}',false,true),
  (p_owner,'B07','Vì sao phần khó tiếp thu lại khó? (nếu có)','open_text',null,null,null,false,null,'difficulty','{B}',false,true),
  (p_owner,'B08','Bạn đề xuất điều chỉnh gì cho chương này hoặc chương tiếp theo?','open_text',null,null,null,false,null,'suggestion','{B}',false,true),
  (p_owner,'B09','Hình thức bạn muốn tăng cường ở chương sau (chọn tối đa 2)','multi_choice',null,
    '[{"value":"cases","label":"Tình huống thực tế"},{"value":"simulation","label":"Thực hành mô phỏng văn phòng"},{"value":"group","label":"Làm việc nhóm"},{"value":"individual","label":"Bài tập cá nhân"},{"value":"guest","label":"Khách mời/chia sẻ doanh nghiệp"},{"value":"video","label":"Video minh họa"}]',
    null,true,2,'method','{B}',false,true),
  (p_owner,'B10','Mục tiêu học tập của chương được giới thiệu rõ ràng ngay từ đầu.','likert5',dy,null,null,false,null,'objectives','{B}',false,true),
  (p_owner,'B11','Tài liệu của chương (giáo trình, biểu mẫu, văn bản mẫu) đầy đủ và cập nhật.','likert5',dy,null,null,false,null,'materials','{B}',false,true),
  -- Mẫu C – cuối học phần
  (p_owner,'C01','Nhìn chung, tôi hài lòng với học phần này.','likert5',dy,null,null,false,null,'overall','{C}',false,true),
  (p_owner,'C02','Mức độ tôi đạt được từng mục tiêu học tập sau','likert5',md,null,null,false,null,'objectives','{C}',true,true),
  (p_owner,'C03','Chất lượng tài liệu học tập (giáo trình, slide, biểu mẫu, văn bản mẫu)','likert5',cl,null,null,false,null,'materials','{C}',false,true),
  (p_owner,'C04','Phương pháp giảng dạy giúp tôi chủ động và hứng thú học tập.','likert5',dy,null,null,false,null,'method','{C}',false,true),
  (p_owner,'C05','Phương pháp nào bạn thấy hiệu quả nhất? (chọn tối đa 3)','multi_choice',null,
    '[{"value":"lecture","label":"Thuyết giảng có ví dụ"},{"value":"cases","label":"Nghiên cứu tình huống"},{"value":"group","label":"Thảo luận nhóm"},{"value":"roleplay","label":"Đóng vai/mô phỏng văn phòng"},{"value":"software","label":"Thực hành trên phần mềm"},{"value":"project","label":"Dự án/bài tập lớn"},{"value":"lms","label":"Học trực tuyến/LMS"}]',
    null,true,3,'method','{C}',false,true),
  (p_owner,'C06','Các hoạt động thực hành (soạn thảo văn bản, quản lý hồ sơ, tổ chức cuộc họp, sử dụng thiết bị văn phòng…) đủ và sát thực tế.','likert5',dy,null,null,false,null,'practice','{C}',false,true),
  (p_owner,'C07','Thời lượng thực hành so với lý thuyết','single_choice',null,
    '[{"value":"too_little","label":"Quá ít"},{"value":"little","label":"Hơi ít"},{"value":"ok","label":"Hợp lý"},{"value":"much","label":"Hơi nhiều"},{"value":"too_much","label":"Quá nhiều"}]',
    null,false,null,'practice','{C}',false,true),
  (p_owner,'C08','Giảng viên phản hồi bài tập/bài kiểm tra kịp thời và hữu ích.','likert5',dy,null,null,false,null,'method','{C}',false,true),
  (p_owner,'C09','Cách kiểm tra, đánh giá phù hợp với nội dung đã học.','likert5',dy,null,null,false,null,'objectives','{C}',false,true),
  (p_owner,'C10','Tôi sẵn sàng giới thiệu học phần này cho bạn khóa sau.','likert5',dy,null,null,false,null,'overall','{C}',false,true),
  (p_owner,'C11','Những nội dung nào của học phần cần cải thiện? (chọn tối đa 3)','multi_choice',null,
    '[]','course_chapters',true,3,'difficulty','{C}',false,true),
  (p_owner,'C12','Điều bạn thích nhất ở học phần này là gì?','open_text',null,null,null,false,null,'overall','{C}',false,true),
  (p_owner,'C13','Nội dung hoặc cách tổ chức nào cần cải thiện, và cải thiện thế nào?','open_text',null,null,null,false,null,'suggestion','{C}',false,true),
  (p_owner,'C14','Góp ý tổng thể khác dành cho giảng viên','open_text',null,null,null,false,null,'suggestion','{C}',false,true);

  update public.questions set help_text = 'Không ghi tên hoặc thông tin cá nhân.'
   where owner_id = p_owner and is_seed and type = 'open_text';

  insert into public.survey_templates(owner_id, name, kind, description, intro_text, thanks_text, is_default)
  values (p_owner, 'Mẫu A – Sau mỗi tiết học', 'A', '7 câu, khoảng 2 phút',
          'Chỉ khoảng 2 phút! Góp ý của bạn giúp tiết học sau tốt hơn. Phản hồi hoàn toàn ẩn danh, bạn có thể bỏ qua bất kỳ câu nào.',
          'Cảm ơn bạn! Giảng viên sẽ đọc tất cả góp ý và điều chỉnh ở buổi sau.', true)
  returning id into ta;
  insert into public.survey_templates(owner_id, name, kind, description, intro_text, thanks_text, is_default)
  values (p_owner, 'Mẫu B – Sau mỗi chương/chủ đề', 'B', '8 câu, khoảng 3 phút',
          'Chúng ta vừa hoàn thành chương {tên chương}. Hãy cho biết bạn đã nắm vững đến đâu và điều gì cần điều chỉnh. Khoảng 3 phút, hoàn toàn ẩn danh.',
          'Cảm ơn bạn! Góp ý của bạn sẽ được dùng để điều chỉnh các chương tiếp theo.', true)
  returning id into tb;
  insert into public.survey_templates(owner_id, name, kind, description, intro_text, thanks_text, is_default)
  values (p_owner, 'Mẫu C – Cuối học phần', 'C', '11 câu + câu mục tiêu học tập, khoảng 4 phút',
          'Cảm ơn bạn đã đồng hành cùng học phần {tên học phần}. Đánh giá của bạn sẽ được dùng để cải tiến học phần cho các khóa sau. Khoảng 4 phút, hoàn toàn ẩn danh.',
          'Cảm ơn bạn đã dành thời gian! Chúc bạn học tốt các học phần tiếp theo.', true)
  returning id into tc;

  insert into public.template_questions(template_id, question_id, sort_order, section)
  select ta, q.id, x.ord, x.sec from (values
      ('A01',1,'Tiết học hôm nay'),('A02',2,'Tiết học hôm nay'),('A03',3,'Tiết học hôm nay'),
      ('A04',4,'Tiết học hôm nay'),('A05',5,'Tiết học hôm nay'),('A06',6,'Góp ý của bạn'),('A07',7,'Góp ý của bạn')
    ) x(code, ord, sec) join public.questions q on q.owner_id = p_owner and q.code = x.code;

  insert into public.template_questions(template_id, question_id, sort_order, section)
  select tb, q.id, x.ord, x.sec from (values
      ('B01',1,'Mức độ nắm vững'),('B02',2,'Nội dung của chương'),('B03',3,'Nội dung của chương'),
      ('B04',4,'Hoạt động học tập'),('B05',5,'Hoạt động học tập'),('B06',6,'Hoạt động học tập'),
      ('B07',7,'Góp ý của bạn'),('B08',8,'Góp ý của bạn')
    ) x(code, ord, sec) join public.questions q on q.owner_id = p_owner and q.code = x.code;

  insert into public.template_questions(template_id, question_id, sort_order, section)
  select tc, q.id, x.ord, x.sec from (values
      ('C01',1,'Phần 1 – Đánh giá chung'),('C02',2,'Phần 1 – Đánh giá chung'),
      ('C03',3,'Phần 2 – Tài liệu, phương pháp, thực hành'),('C04',4,'Phần 2 – Tài liệu, phương pháp, thực hành'),
      ('C05',5,'Phần 2 – Tài liệu, phương pháp, thực hành'),('C06',6,'Phần 2 – Tài liệu, phương pháp, thực hành'),
      ('C07',7,'Phần 2 – Tài liệu, phương pháp, thực hành'),
      ('C11',8,'Phần 3 – Góp ý'),('C12',9,'Phần 3 – Góp ý'),('C13',10,'Phần 3 – Góp ý'),('C14',11,'Phần 3 – Góp ý')
    ) x(code, ord, sec) join public.questions q on q.owner_id = p_owner and q.code = x.code;

  insert into public.tags(owner_id, name, color) values
    (p_owner, 'Tốc độ nhanh', '#f59e0b'), (p_owner, 'Thiếu ví dụ', '#e11d48'),
    (p_owner, 'Cần thực hành thêm', '#3730a3'), (p_owner, 'Khen ngợi', '#10b981'),
    (p_owner, 'Tài liệu', '#0369a1')
  on conflict do nothing;
end $$;

revoke execute on function public.seed_owner_defaults(uuid) from anon, public, authenticated;

-- Nếu tài khoản giảng viên đã được tạo TRƯỚC khi chạy migration: lấy tài khoản tạo sớm nhất làm chủ sở hữu
do $$
declare u record;
begin
  if not exists (select 1 from public.profiles) then
    select id, coalesce(raw_user_meta_data->>'full_name', '') as nm into u
      from auth.users order by created_at limit 1;
    if found then
      perform public.bootstrap_owner(u.id, u.nm);
    end if;
  end if;
end $$;
