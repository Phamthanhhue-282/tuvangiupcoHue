-- =====================================================================
-- Nhịp Lớp – 0003: Hàm nghiệp vụ, thống kê có ngưỡng k, trigger bảo vệ
-- =====================================================================

-- ---------------------------------------------------------------------
-- Tiện ích nội bộ (không cấp quyền cho client)
-- ---------------------------------------------------------------------
create or replace function public._k_for(p_owner uuid) returns int
language sql stable security definer set search_path = public as $$
  select greatest(5, coalesce((select min_group_size from public.app_settings where owner_id = p_owner), 5))::int;
$$;

create or replace function public._visible_n(p_survey uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.responses where survey_id = p_survey and not is_hidden;
$$;

-- Thống kê Likert gộp cho một tập khảo sát: {n, mean, criteria{...}}
create or replace function public._group_likert(p_surveys uuid[]) returns jsonb
language sql stable security definer set search_path = public as $$
  with r as (
    select r.id from public.responses r
    where r.survey_id = any(p_surveys) and not r.is_hidden
  ), v as (
    select sq.criterion,
           case when sq.reverse_scored then 6 - a.likert_value else a.likert_value end as val
    from public.answers a
    join r on r.id = a.response_id
    join public.survey_questions sq on sq.id = a.survey_question_id
    where a.likert_value is not null and not a.is_hidden
  )
  select jsonb_build_object(
    'n', (select count(*) from r),
    'mean', (select round(avg(val)::numeric, 2) from v),
    'criteria', coalesce((select jsonb_object_agg(criterion, m) from
                  (select criterion, round(avg(val)::numeric, 2) m from v group by criterion) c), '{}'::jsonb)
  );
$$;

create or replace function public._gen_public_code() returns text
language plpgsql volatile set search_path = public, extensions as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  b bytea;
  code text;
  i int;
begin
  loop
    b := gen_random_bytes(8);
    code := '';
    for i in 0..7 loop
      code := code || substr(alphabet, (get_byte(b, i) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.surveys where public_code = code);
  end loop;
  return code;
end $$;

create or replace function public._require_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Bạn không có quyền thực hiện thao tác này.' using errcode = '42501';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Tài khoản giảng viên: tài khoản ĐẦU TIÊN trở thành chủ sở hữu.
-- Các tài khoản tạo sau (nếu lỡ bật đăng ký) không có hồ sơ => không có quyền.
-- ---------------------------------------------------------------------
create or replace function public.bootstrap_owner(p_user uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.profiles) then
    return;
  end if;
  insert into public.profiles(id, full_name) values (p_user, coalesce(p_name, ''));
  insert into public.app_settings(owner_id) values (p_user);
  perform public.seed_owner_defaults(p_user);
end $$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.bootstrap_owner(new.id, coalesce(new.raw_user_meta_data->>'full_name', ''));
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- Nhật ký
-- ---------------------------------------------------------------------
create or replace function public.log_action(p_action text, p_entity text default null,
                                             p_entity_id text default null, p_meta jsonb default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  insert into public.audit_logs(owner_id, action, entity, entity_id, meta)
  values (auth.uid(), left(p_action, 50), left(p_entity, 50), left(p_entity_id, 100), p_meta);
end $$;

-- ---------------------------------------------------------------------
-- Học kỳ hiện tại
-- ---------------------------------------------------------------------
create or replace function public.set_current_semester(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  if not exists (select 1 from public.semesters where id = p_id and owner_id = auth.uid()) then
    raise exception 'Không tìm thấy học kỳ.' using errcode = 'P0002';
  end if;
  update public.semesters set is_current = false where owner_id = auth.uid() and is_current and id <> p_id;
  update public.semesters set is_current = true where id = p_id;
end $$;

-- ---------------------------------------------------------------------
-- Bảo vệ dữ liệu: không xóa học phần đã có lớp (FK restrict đã chặn),
-- không xóa khảo sát đã có phản hồi, không sửa câu hỏi đã có dữ liệu.
-- ---------------------------------------------------------------------
create or replace function public._guard_survey_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.responses where survey_id = old.id)
     and coalesce(current_setting('nhiplop.allow_delete', true), '') <> 'on' then
    raise exception 'Khảo sát đã có phản hồi nên không thể xóa, chỉ có thể lưu trữ.' using errcode = '23503';
  end if;
  return old;
end $$;
create trigger guard_survey_delete before delete on public.surveys
  for each row execute function public._guard_survey_delete();

create or replace function public.question_has_responses(p_question uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.survey_questions sq
    join public.answers a on a.survey_question_id = sq.id
    where sq.source_question_id = p_question);
$$;

create or replace function public._guard_question_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.text, coalesce(new.help_text,''), new.type, coalesce(new.likert_labels,'null'::jsonb),
      coalesce(new.options,'null'::jsonb), new.allow_other, coalesce(new.max_choices,0),
      new.reverse_scored, new.uses_outcomes)
     is distinct from
     (old.text, coalesce(old.help_text,''), old.type, coalesce(old.likert_labels,'null'::jsonb),
      coalesce(old.options,'null'::jsonb), old.allow_other, coalesce(old.max_choices,0),
      old.reverse_scored, old.uses_outcomes)
     and public.question_has_responses(old.id) then
    raise exception 'Câu hỏi đã có dữ liệu phản hồi: hãy tạo phiên bản mới thay vì sửa trực tiếp.' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger guard_question_update before update on public.questions
  for each row execute function public._guard_question_update();

create or replace function public._guard_survey_questions() returns trigger
language plpgsql security definer set search_path = public as $$
declare sid uuid := coalesce(new.survey_id, old.survey_id);
begin
  if exists (select 1 from public.responses where survey_id = sid)
     and coalesce(current_setting('nhiplop.allow_delete', true), '') <> 'on' then
    raise exception 'Khảo sát đã có phản hồi nên không thể sửa câu hỏi.' using errcode = '23514';
  end if;
  return coalesce(new, old);
end $$;
create trigger guard_survey_questions before insert or update or delete on public.survey_questions
  for each row execute function public._guard_survey_questions();

-- Thống kê sử dụng câu hỏi (cho ngân hàng câu hỏi)
create or replace function public.get_question_usage()
returns table(question_id uuid, survey_count int, has_responses boolean)
language sql stable security definer set search_path = public as $$
  select q.id,
         (select count(distinct sq.survey_id)::int from public.survey_questions sq where sq.source_question_id = q.id),
         public.question_has_responses(q.id)
  from public.questions q where q.owner_id = auth.uid() and public.is_admin();
$$;

-- Tạo phiên bản mới cho câu hỏi đã có dữ liệu
create or replace function public.new_question_version(p_id uuid, p_patch jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  q public.questions;
  new_id uuid;
begin
  perform public._require_admin();
  select * into q from public.questions where id = p_id and owner_id = auth.uid();
  if not found then raise exception 'Không tìm thấy câu hỏi.' using errcode = 'P0002'; end if;

  -- giải phóng mã cho phiên bản mới
  update public.questions set code = case when code is null then null else code || '@v' || version end,
                              is_archived = true
   where id = p_id;

  insert into public.questions(owner_id, code, text, help_text, type, likert_labels, options, options_source,
     allow_other, max_choices, max_length, criterion, scopes, reverse_scored, uses_outcomes,
     version, previous_version_id, is_seed)
  values (auth.uid(), q.code,
     coalesce(p_patch->>'text', q.text),
     case when p_patch ? 'help_text' then p_patch->>'help_text' else q.help_text end,
     coalesce(p_patch->>'type', q.type),
     case when p_patch ? 'likert_labels' then p_patch->'likert_labels' else q.likert_labels end,
     case when p_patch ? 'options' then p_patch->'options' else q.options end,
     case when p_patch ? 'options_source' then p_patch->>'options_source' else q.options_source end,
     coalesce((p_patch->>'allow_other')::boolean, q.allow_other),
     case when p_patch ? 'max_choices' then (p_patch->>'max_choices')::smallint else q.max_choices end,
     coalesce((p_patch->>'max_length')::smallint, q.max_length),
     coalesce(p_patch->>'criterion', q.criterion),
     coalesce(array(select jsonb_array_elements_text(p_patch->'scopes')), q.scopes),
     coalesce((p_patch->>'reverse_scored')::boolean, q.reverse_scored),
     coalesce((p_patch->>'uses_outcomes')::boolean, q.uses_outcomes),
     q.version + 1, q.id, q.is_seed)
  returning id into new_id;

  -- mẫu khảo sát chuyển sang dùng phiên bản mới
  update public.template_questions set question_id = new_id where question_id = p_id;
  return new_id;
end $$;

-- Nhân bản mẫu khảo sát
create or replace function public.clone_template(p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare t public.survey_templates; new_id uuid;
begin
  perform public._require_admin();
  select * into t from public.survey_templates where id = p_id and owner_id = auth.uid();
  if not found then raise exception 'Không tìm thấy mẫu.' using errcode = 'P0002'; end if;
  insert into public.survey_templates(owner_id, name, kind, description, intro_text, thanks_text, is_default)
  values (auth.uid(), 'Bản sao – ' || t.name, t.kind, t.description, t.intro_text, t.thanks_text, false)
  returning id into new_id;
  insert into public.template_questions(template_id, question_id, sort_order, section)
  select new_id, question_id, sort_order, section from public.template_questions where template_id = p_id;
  return new_id;
end $$;

-- ---------------------------------------------------------------------
-- Khảo sát: tạo từ mẫu, phát hành, đóng/mở, đổi mã, nhân bản
-- ---------------------------------------------------------------------
create or replace function public.create_survey_from_template(
  p_template uuid, p_class uuid, p_kind text,
  p_session uuid default null, p_chapter uuid default null, p_topic uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  k public.classes;
  co public.courses;
  se public.class_sessions;
  ch public.chapters;
  tp public.topics;
  t public.survey_templates;
  st public.app_settings;
  v_title text;
  v_intro text;
  v_thanks text;
  sid uuid;
  ord int := 0;
  r record;
  o record;
  dyn jsonb;
begin
  perform public._require_admin();
  if p_kind not in ('A','B','C') then raise exception 'Loại phiếu không hợp lệ.'; end if;
  select * into k from public.classes where id = p_class and owner_id = auth.uid();
  if not found then raise exception 'Không tìm thấy lớp.' using errcode = 'P0002'; end if;
  select * into co from public.courses where id = k.course_id;
  select * into st from public.app_settings where owner_id = auth.uid();

  if p_session is not null then
    select * into se from public.class_sessions where id = p_session and class_id = p_class;
    if not found then raise exception 'Buổi học không thuộc lớp này.'; end if;
  end if;
  if p_kind = 'A' and p_session is null then
    raise exception 'Phiếu sau tiết học cần chọn buổi học.';
  end if;
  if p_kind = 'B' then
    p_chapter := coalesce(p_chapter, se.chapter_id);
    if p_chapter is null then raise exception 'Phiếu sau chương cần chọn chương.'; end if;
  end if;
  if p_kind = 'A' then
    p_chapter := coalesce(p_chapter, se.chapter_id);
    p_topic := coalesce(p_topic, se.topic_id);
  end if;
  if p_chapter is not null then
    select * into ch from public.chapters where id = p_chapter and course_id = k.course_id;
    if not found then raise exception 'Chương không thuộc học phần của lớp.'; end if;
  end if;
  if p_topic is not null then
    select * into tp from public.topics where id = p_topic and chapter_id = p_chapter;
    if not found then p_topic := null; end if;
  end if;

  if p_template is null then
    select * into t from public.survey_templates where owner_id = auth.uid() and kind = p_kind and is_default;
  else
    select * into t from public.survey_templates where id = p_template and owner_id = auth.uid();
  end if;
  if t.id is null then raise exception 'Không tìm thấy mẫu khảo sát.' using errcode = 'P0002'; end if;

  v_title := case p_kind
    when 'A' then 'Buổi ' || se.session_no || ' – ' ||
                  coalesce(nullif(se.content, ''), tp.title, ch.title, to_char(se.session_date, 'DD/MM/YYYY')) ||
                  ' – ' || k.class_code
    when 'B' then 'Chương ' || ch.chapter_no || ': ' || ch.title || coalesce(' / ' || tp.title, '') || ' – ' || k.class_code
    else 'Cuối học phần – ' || co.name || ' – ' || k.class_code
  end;
  v_intro := coalesce(t.intro_text, st.default_intro);
  v_intro := replace(replace(v_intro, '{tên chương}', coalesce(ch.title, '')), '{tên học phần}', co.name);
  v_thanks := coalesce(t.thanks_text, st.default_thanks);

  insert into public.surveys(owner_id, class_id, kind, session_id, chapter_id, topic_id, template_id,
                             title, intro_text, thanks_text, max_responses, allow_resubmit)
  values (auth.uid(), p_class, p_kind, p_session, p_chapter, p_topic, t.id,
          left(v_title, 200), v_intro, v_thanks,
          case when k.expected_size is not null then ceil(k.expected_size * 1.5)::int end,
          coalesce(st.allow_resubmit_default, false))
  returning id into sid;

  for r in
    select q.*, tq.section as tq_section from public.template_questions tq
    join public.questions q on q.id = tq.question_id
    where tq.template_id = t.id
    order by tq.sort_order
  loop
    if r.uses_outcomes then
      for o in select * from public.learning_outcomes where course_id = k.course_id order by sort_order, code limit 6 loop
        ord := ord + 1;
        insert into public.survey_questions(survey_id, source_question_id, outcome_id, sort_order, section,
          text, help_text, type, likert_labels, options, allow_other, max_choices, max_length, criterion, reverse_scored)
        values (sid, r.id, o.id, ord, r.tq_section, left(o.code || ': ' || o.content, 300), r.text, r.type,
          r.likert_labels, r.options, r.allow_other, r.max_choices, r.max_length, r.criterion, r.reverse_scored);
      end loop;
      continue;
    end if;

    dyn := null;
    if r.options_source = 'chapter_topics' and p_chapter is not null then
      select jsonb_agg(jsonb_build_object('value', 'topic_' || rn, 'label', title) order by rn) into dyn
      from (select title, row_number() over (order by sort_order, title) rn
            from public.topics where chapter_id = p_chapter) x;
    elsif r.options_source = 'course_chapters' then
      select jsonb_agg(jsonb_build_object('value', 'chapter_' || chapter_no, 'label', 'Chương ' || chapter_no || ': ' || title)
                       order by chapter_no) into dyn
      from public.chapters where course_id = k.course_id;
    end if;
    -- Bỏ câu phụ thuộc danh sách động nếu không có dữ liệu và không có phương án tĩnh có nghĩa
    if r.options_source is not null and dyn is null and coalesce(jsonb_array_length(r.options), 0) = 0 and not r.allow_other then
      continue;
    end if;

    ord := ord + 1;
    insert into public.survey_questions(survey_id, source_question_id, sort_order, section,
      text, help_text, type, likert_labels, options, allow_other, max_choices, max_length, criterion, reverse_scored)
    values (sid, r.id, ord, r.tq_section, r.text, r.help_text, r.type, r.likert_labels,
      case when dyn is null then r.options else dyn || coalesce(r.options, '[]'::jsonb) end,
      r.allow_other, r.max_choices, r.max_length, r.criterion, r.reverse_scored);
  end loop;

  return sid;
end $$;

-- Cập nhật trạng thái theo thời gian (pg_cron gọi mỗi phút; giao diện cũng gọi khi tải)
create or replace function public.refresh_survey_statuses() returns void
language sql security definer set search_path = public as $$
  update public.surveys set status = 'open'
   where status = 'scheduled' and opens_at <= now() and (closes_at is null or closes_at > now());
  update public.surveys set status = 'closed', closed_at = now()
   where status in ('open','scheduled') and closes_at <= now();
$$;

create or replace function public.publish_survey(p_id uuid, p_opens_at timestamptz default null,
                                                 p_closes_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s public.surveys;
  st public.app_settings;
  v_open timestamptz;
  v_close timestamptz;
  hrs int;
begin
  perform public._require_admin();
  select * into s from public.surveys where id = p_id and owner_id = auth.uid() for update;
  if not found then raise exception 'Không tìm thấy khảo sát.' using errcode = 'P0002'; end if;
  if s.status not in ('draft','scheduled') then raise exception 'Khảo sát đã được phát hành.'; end if;
  if not exists (select 1 from public.survey_questions where survey_id = p_id) then
    raise exception 'Khảo sát chưa có câu hỏi nào.';
  end if;
  select * into st from public.app_settings where owner_id = auth.uid();
  hrs := case s.kind when 'A' then st.default_hours_a when 'B' then st.default_hours_b else st.default_hours_c end;
  v_open := coalesce(p_opens_at, now());
  if v_open < now() then v_open := now(); end if;
  v_close := coalesce(p_closes_at, v_open + make_interval(hours => hrs));
  if v_close <= v_open then raise exception 'Thời gian đóng phải sau thời gian mở.'; end if;

  update public.surveys
     set public_code = coalesce(public_code, public._gen_public_code()),
         opens_at = v_open, closes_at = v_close,
         status = case when v_open <= now() then 'open' else 'scheduled' end,
         published_at = now()
   where id = p_id
  returning * into s;
  return jsonb_build_object('id', s.id, 'public_code', s.public_code, 'status', s.status,
                            'opens_at', s.opens_at, 'closes_at', s.closes_at);
end $$;

create or replace function public.close_survey(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  update public.surveys set status = 'closed', closed_at = now(),
         closes_at = case when closes_at > now() then now() else closes_at end
   where id = p_id and owner_id = auth.uid() and status in ('open','scheduled');
  if not found then raise exception 'Khảo sát không ở trạng thái đang mở.'; end if;
end $$;

create or replace function public.reopen_survey(p_id uuid, p_closes_at timestamptz) returns void
language plpgsql security definer set search_path = public as $$
declare s public.surveys;
begin
  perform public._require_admin();
  select * into s from public.surveys where id = p_id and owner_id = auth.uid();
  if not found then raise exception 'Không tìm thấy khảo sát.' using errcode = 'P0002'; end if;
  if s.status <> 'closed' then raise exception 'Chỉ mở lại được khảo sát đã đóng.'; end if;
  if coalesce(s.closed_at, s.closes_at) < now() - interval '7 days' then
    raise exception 'Chỉ mở lại được khảo sát đóng chưa quá 7 ngày.';
  end if;
  if p_closes_at is null or p_closes_at <= now() then raise exception 'Thời gian đóng mới phải ở tương lai.'; end if;
  update public.surveys set status = 'open', closes_at = p_closes_at, closed_at = null,
         opens_at = least(opens_at, now())
   where id = p_id;
end $$;

create or replace function public.archive_survey(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  update public.surveys set status = 'archived'
   where id = p_id and owner_id = auth.uid() and status in ('closed','draft');
  if not found then raise exception 'Chỉ lưu trữ được khảo sát đã đóng hoặc bản nháp.'; end if;
end $$;

create or replace function public.rotate_survey_code(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  perform public._require_admin();
  c := public._gen_public_code();
  update public.surveys set public_code = c
   where id = p_id and owner_id = auth.uid() and status <> 'draft';
  if not found then raise exception 'Khảo sát chưa phát hành.'; end if;
  perform public.log_action('rotate_code', 'survey', p_id::text, null);
  return c;
end $$;

create or replace function public.duplicate_survey(p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare s public.surveys; new_id uuid;
begin
  perform public._require_admin();
  select * into s from public.surveys where id = p_id and owner_id = auth.uid();
  if not found then raise exception 'Không tìm thấy khảo sát.' using errcode = 'P0002'; end if;
  insert into public.surveys(owner_id, class_id, kind, session_id, chapter_id, topic_id, template_id, title,
                             intro_text, thanks_text, max_responses, allow_resubmit)
  values (auth.uid(), s.class_id, s.kind, s.session_id, s.chapter_id, s.topic_id, s.template_id,
          left('Bản sao – ' || s.title, 200), s.intro_text, s.thanks_text, s.max_responses, s.allow_resubmit)
  returning id into new_id;
  insert into public.survey_questions(survey_id, source_question_id, outcome_id, sort_order, section, text, help_text,
     type, likert_labels, options, allow_other, max_choices, max_length, criterion, reverse_scored)
  select new_id, source_question_id, outcome_id, sort_order, section, text, help_text,
     type, likert_labels, options, allow_other, max_choices, max_length, criterion, reverse_scored
  from public.survey_questions where survey_id = p_id;
  return new_id;
end $$;

-- ---------------------------------------------------------------------
-- Hàm chỉ dành cho Edge Function (service role)
-- ---------------------------------------------------------------------
create or replace function public.hit_rate(p_key text, p_limit int) returns boolean
language plpgsql security definer set search_path = public as $$
declare h int;
begin
  insert into public.rate_buckets(bucket_key, window_start, hits)
  values (p_key, date_trunc('minute', now()), 1)
  on conflict (bucket_key, window_start) do update set hits = public.rate_buckets.hits + 1
  returning hits into h;
  return h <= p_limit;
end $$;

create or replace function public.public_get_survey(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s record; qs jsonb;
begin
  select sv.id, sv.kind, sv.title, sv.intro_text, sv.thanks_text, sv.allow_resubmit, sv.closes_at,
         co.name as course_name, co.code as course_code, st.app_name
    into s
  from public.surveys sv
  join public.classes k on k.id = sv.class_id
  join public.courses co on co.id = k.course_id
  left join public.app_settings st on st.owner_id = sv.owner_id
  where sv.public_code = p_code
    and sv.status = 'open'
    and sv.opens_at <= now() and sv.closes_at > now()
    and (sv.max_responses is null or sv.response_count < sv.max_responses);
  if not found then return null; end if;

  select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'id', id, 'section', section, 'type', type, 'text', text, 'help_text', help_text,
           'likert_labels', likert_labels, 'options', options, 'allow_other', allow_other,
           'max_choices', max_choices, 'max_length', max_length,
           'grid', outcome_id is not null)) order by sort_order)
    into qs
  from public.survey_questions where survey_id = s.id;

  return jsonb_build_object(
    'survey', jsonb_build_object(
      'id', s.id, 'kind', s.kind, 'title', s.title, 'course_name', s.course_name,
      'course_code', s.course_code, 'app_name', coalesce(s.app_name, 'Nhịp Lớp'),
      'intro_text', s.intro_text, 'thanks_text', s.thanks_text,
      'allow_resubmit', s.allow_resubmit,
      'estimated_minutes', greatest(1, ceil(coalesce(jsonb_array_length(qs), 0) / 3.5)),
      'closes_at', s.closes_at),
    'questions', coalesce(qs, '[]'::jsonb));
end $$;

-- p_answers: [{question_id, likert?, choices?[], other?, text?, pii?}]
-- Trả về: 'ok' | 'unavailable' | 'full' | 'invalid'
create or replace function public.insert_response(p_survey uuid, p_code text, p_answers jsonb, p_hidden boolean default false)
returns text language plpgsql security definer set search_path = public as $$
declare
  s public.surveys;
  rid uuid;
  a jsonb;
  q public.survey_questions;
  allowed text[];
  ch text[];
  n_ins int := 0;
  blocked text[];
  v_text text;
  v_other text;
  v_hide boolean;
begin
  select * into s from public.surveys where id = p_survey and public_code = p_code for update;
  if not found or s.status <> 'open' or s.opens_at > now() or s.closes_at <= now() then
    return 'unavailable';
  end if;
  if s.max_responses is not null and s.response_count >= s.max_responses then
    return 'full';
  end if;
  if jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) > 60 then
    return 'invalid';
  end if;
  select blocked_words into blocked from public.app_settings where owner_id = s.owner_id;

  insert into public.responses(survey_id, submitted_hour) values (p_survey, date_trunc('hour', now()))
  returning id into rid;

  for a in select * from jsonb_array_elements(p_answers) loop
    select * into q from public.survey_questions
     where id = (a->>'question_id')::uuid and survey_id = p_survey;
    if not found then raise exception 'invalid_question'; end if;

    if q.type = 'likert5' then
      if a->'likert' is null or jsonb_typeof(a->'likert') = 'null' then continue; end if;
      if (a->>'likert')::int not between 1 and 5 then raise exception 'invalid_value'; end if;
      insert into public.answers(response_id, survey_question_id, likert_value)
      values (rid, q.id, (a->>'likert')::smallint);
      n_ins := n_ins + 1;

    elsif q.type in ('single_choice','multi_choice') then
      ch := coalesce(array(select jsonb_array_elements_text(coalesce(a->'choices', '[]'::jsonb))), '{}');
      v_other := nullif(btrim(coalesce(a->>'other', '')), '');
      if cardinality(ch) = 0 and v_other is null then continue; end if;
      allowed := array(select jsonb_array_elements(coalesce(q.options, '[]'::jsonb))->>'value');
      if q.allow_other then allowed := allowed || array['__other__']; end if;
      if not (ch <@ allowed) then raise exception 'invalid_choice'; end if;
      if v_other is not null and not q.allow_other then raise exception 'invalid_other'; end if;
      if v_other is not null and not ('__other__' = any(ch)) then ch := ch || array['__other__']; end if;
      if q.type = 'single_choice' and cardinality(ch) > 1 then raise exception 'invalid_choice_count'; end if;
      if q.type = 'multi_choice' and q.max_choices is not null and cardinality(ch) > q.max_choices then
        raise exception 'invalid_choice_count';
      end if;
      v_hide := v_other is not null and exists (select 1 from unnest(coalesce(blocked, '{}')) w
                                                where w <> '' and lower(v_other) like '%' || lower(w) || '%');
      insert into public.answers(response_id, survey_question_id, choice_values, other_text, pii_redacted, is_hidden)
      values (rid, q.id, (select array_agg(distinct x) from unnest(ch) x), left(v_other, 200),
              coalesce((a->>'pii')::boolean, false), v_hide);
      n_ins := n_ins + 1;

    else -- open_text
      v_text := nullif(btrim(coalesce(a->>'text', '')), '');
      if v_text is null then continue; end if;
      v_hide := exists (select 1 from unnest(coalesce(blocked, '{}')) w
                        where w <> '' and lower(v_text) like '%' || lower(w) || '%');
      insert into public.answers(response_id, survey_question_id, text_value, pii_redacted, is_hidden)
      values (rid, q.id, left(v_text, least(q.max_length, 1000)), coalesce((a->>'pii')::boolean, false), v_hide);
      n_ins := n_ins + 1;
    end if;
  end loop;

  if n_ins = 0 then
    -- phiếu trống: không ghi nhận
    delete from public.responses where id = rid;
    return 'invalid';
  end if;

  if p_hidden then
    update public.responses set is_hidden = true, hidden_reason = 'spam' where id = rid;
  end if;

  update public.surveys set response_count = response_count + 1,
         status = case when max_responses is not null and response_count + 1 >= max_responses then 'closed' else status end,
         closed_at = case when max_responses is not null and response_count + 1 >= max_responses then now() else closed_at end
   where id = p_survey;
  return 'ok';
exception
  when others then
    if sqlerrm like 'invalid%' or sqlstate in ('22P02','22003','23514') then
      return 'invalid';
    end if;
    raise;
end $$;

-- ---------------------------------------------------------------------
-- THỐNG KÊ – mọi hàm kiểm tra chủ sở hữu và ngưỡng k (SRS 7.4)
-- ---------------------------------------------------------------------
create or replace function public.get_survey_stats(p_survey uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  k int;
  n int;
  meta jsonb;
begin
  if not public.owns_survey(p_survey) or not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  k := public._k_for(auth.uid());
  n := public._visible_n(p_survey);

  select jsonb_build_object('id', s.id, 'title', s.title, 'kind', s.kind, 'status', s.status,
           'class_id', k2.id, 'class_code', k2.class_code, 'class_name', k2.display_name,
           'course_id', co.id, 'course_code', co.code, 'course_name', co.name,
           'expected_size', k2.expected_size, 'response_count', s.response_count,
           'opens_at', s.opens_at, 'closes_at', s.closes_at, 'published_at', s.published_at,
           'session_no', se.session_no, 'session_date', se.session_date, 'chapter_id', s.chapter_id)
    into meta
  from public.surveys s
  join public.classes k2 on k2.id = s.class_id
  join public.courses co on co.id = k2.course_id
  left join public.class_sessions se on se.id = s.session_id
  where s.id = p_survey;

  if n < k then
    return jsonb_build_object('suppressed', true, 'k', k, 'n_bucket', '<' || k, 'survey', meta);
  end if;

  return jsonb_build_object(
    'suppressed', false, 'k', k, 'n', n, 'survey', meta,
    'overall', public._group_likert(array[p_survey]),
    'questions', (
      select coalesce(jsonb_agg(qs order by sort_order), '[]'::jsonb) from (
        select sq.sort_order, jsonb_build_object(
          'id', sq.id, 'text', sq.text, 'help_text', sq.help_text, 'section', sq.section,
          'type', sq.type, 'criterion', sq.criterion,
          'reverse_scored', sq.reverse_scored, 'grid', sq.outcome_id is not null,
          'outcome_id', sq.outcome_id,
          'likert_labels', sq.likert_labels, 'options', sq.options, 'allow_other', sq.allow_other,
          'answered', count(a.id),
          'mean', round(avg(case when sq.reverse_scored then 6 - a.likert_value else a.likert_value end)::numeric, 2),
          'sd', round(stddev_samp(a.likert_value)::numeric, 2),
          'agree_pct', case when count(a.likert_value) > 0 then
              round(100.0 * count(*) filter (where (case when sq.reverse_scored then 6 - a.likert_value else a.likert_value end) >= 4)
                    / count(a.likert_value), 1) end,
          'dist', case when sq.type = 'likert5' then jsonb_build_object(
             '1', count(*) filter (where a.likert_value = 1),
             '2', count(*) filter (where a.likert_value = 2),
             '3', count(*) filter (where a.likert_value = 3),
             '4', count(*) filter (where a.likert_value = 4),
             '5', count(*) filter (where a.likert_value = 5)) end,
          'choices', case when sq.type in ('single_choice','multi_choice') then (
             select coalesce(jsonb_object_agg(v, c), '{}'::jsonb) from (
               select x as v, count(*) c
               from public.answers a2
               join public.responses r2 on r2.id = a2.response_id and not r2.is_hidden
               cross join lateral unnest(a2.choice_values) x
               where a2.survey_question_id = sq.id and not a2.is_hidden
               group by x) cc) end
        ) as qs
        from public.survey_questions sq
        left join (public.answers a join public.responses r on r.id = a.response_id and not r.is_hidden)
               on a.survey_question_id = sq.id and not a.is_hidden
        where sq.survey_id = p_survey
        group by sq.id
      ) t)
  );
end $$;

-- Ý kiến mở (câu open_text và phần "Khác"), thứ tự ngẫu nhiên theo seed, không kèm thời gian
create or replace function public.get_open_answers(p_survey uuid, p_question uuid default null,
  p_search text default null, p_tag uuid default null, p_seed text default 'nhiplop',
  p_include_hidden boolean default false)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare k int; n int;
begin
  if not public.owns_survey(p_survey) or not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  k := public._k_for(auth.uid());
  n := public._visible_n(p_survey);
  if n < k then
    return jsonb_build_object('suppressed', true, 'k', k);
  end if;
  return jsonb_build_object('suppressed', false, 'k', k, 'items', coalesce((
    select jsonb_agg(item order by ord) from (
      select md5(a.id::text || coalesce(p_seed, '')) as ord,
             jsonb_build_object(
               'id', a.id, 'question_id', sq.id, 'question_text', sq.text,
               'text', coalesce(a.text_value, a.other_text), 'is_other', a.text_value is null,
               'pii_redacted', a.pii_redacted, 'is_hidden', a.is_hidden or r.is_hidden,
               'is_handled', a.is_handled,
               'tags', coalesce((select jsonb_agg(jsonb_build_object('id', tg.id, 'name', tg.name, 'color', tg.color))
                                 from public.answer_tags at join public.tags tg on tg.id = at.tag_id
                                 where at.answer_id = a.id), '[]'::jsonb)) as item
      from public.answers a
      join public.responses r on r.id = a.response_id
      join public.survey_questions sq on sq.id = a.survey_question_id
      where sq.survey_id = p_survey
        and (a.text_value is not null or a.other_text is not null)
        and (p_question is null or sq.id = p_question)
        and (p_include_hidden or (not a.is_hidden and not r.is_hidden))
        and (p_search is null or p_search = '' or
             coalesce(a.text_value, a.other_text) ilike '%' || p_search || '%')
        and (p_tag is null or exists (select 1 from public.answer_tags at where at.answer_id = a.id and at.tag_id = p_tag))
    ) x), '[]'::jsonb));
end $$;

-- Tần suất từ khóa (bỏ stopword), chỉ trên khảo sát đã đủ k
create or replace function public.get_keyword_freq(p_surveys uuid[], p_question uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  k int;
  ok_surveys uuid[];
  stop text[] := array['và','là','của','có','không','thì','mà','những','các','được','cho','với','này','đó','kia',
    'em','mình','tôi','thầy','cô','bạn','anh','chị','rất','cũng','nên','để','trong','khi','hơn','như','vì','về',
    'ra','vào','lại','đã','đang','sẽ','một','nhiều','hay','hoặc','nữa','thêm','ạ','ở','từ','theo','bị','do','nếu',
    'còn','vẫn','chỉ','rồi','thế','nào','gì','ai','đến','tới','cần','phải','muốn','mong','thấy','làm','sự','việc',
    'điều','người','qua','trên','dưới','sau','trước','lúc','nhưng','tuy','đi','ko','k','hok','khá','quá','lắm',
    'ạh','nha','nhé','ơi','vậy','thôi','luôn','ạa','hết','bằng','nhất','mọi','cả','vừa','vẫn','đều','chưa',
    'the','a','an','of','to','and','is','in'];
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  k := public._k_for(auth.uid());
  select array_agg(s.id) into ok_surveys from public.surveys s
   where s.id = any(p_surveys) and s.owner_id = auth.uid() and public._visible_n(s.id) >= k;
  if ok_surveys is null then
    return jsonb_build_object('suppressed', true, 'k', k);
  end if;

  return jsonb_build_object('suppressed', false, 'k', k,
  'words', coalesce((
    with docs as (
      select string_to_array(btrim(regexp_replace(lower(coalesce(a.text_value, a.other_text)),
                                   '[^[:alpha:]]+', ' ', 'g')), ' ') as w
      from public.answers a
      join public.responses r on r.id = a.response_id and not r.is_hidden
      join public.survey_questions sq on sq.id = a.survey_question_id
      where sq.survey_id = any(ok_surveys) and not a.is_hidden
        and (a.text_value is not null or a.other_text is not null)
        and (p_question is null or sq.id = p_question)
    ), toks as (
      select d.w[i] as t1, d.w[i+1] as t2 from docs d, generate_subscripts(d.w, 1) i
    ), uni as (
      select t1 as term, count(*) c from toks
      where char_length(t1) > 1 and not (t1 = any(stop)) group by t1
    )
    select jsonb_agg(jsonb_build_object('term', term, 'count', c) order by c desc, term)
    from (select * from uni order by c desc, term limit 20) u), '[]'::jsonb),
  'phrases', coalesce((
    with docs as (
      select string_to_array(btrim(regexp_replace(lower(coalesce(a.text_value, a.other_text)),
                                   '[^[:alpha:]]+', ' ', 'g')), ' ') as w
      from public.answers a
      join public.responses r on r.id = a.response_id and not r.is_hidden
      join public.survey_questions sq on sq.id = a.survey_question_id
      where sq.survey_id = any(ok_surveys) and not a.is_hidden
        and (a.text_value is not null or a.other_text is not null)
        and (p_question is null or sq.id = p_question)
    ), toks as (
      select d.w[i] as t1, d.w[i+1] as t2 from docs d, generate_subscripts(d.w, 1) i
    ), bi as (
      select t1 || ' ' || t2 as term, count(*) c from toks
      where t2 is not null and char_length(t1) > 0 and char_length(t2) > 0
        and not (t1 = any(stop)) and not (t2 = any(stop))
      group by t1, t2 having count(*) >= 2
    )
    select jsonb_agg(jsonb_build_object('term', term, 'count', c) order by c desc, term)
    from (select * from bi order by c desc, term limit 20) b), '[]'::jsonb));
end $$;

-- Xu hướng theo buổi của một lớp (mỗi điểm = một khảo sát A hoặc B), điểm < k bị ẩn
create or replace function public.get_class_trend(p_class uuid, p_kind text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare k int;
begin
  if not public.owns_class(p_class) or not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  k := public._k_for(auth.uid());
  return jsonb_build_object('k', k, 'points', coalesce((
    select jsonb_agg(pt order by sort_key) from (
      select coalesce(se.session_date, s.opens_at::date) as sort_key,
        case when public._visible_n(s.id) >= k then
          jsonb_build_object('survey_id', s.id, 'title', s.title, 'kind', s.kind,
            'label', case when se.session_no is not null then 'B' || se.session_no else left(s.title, 18) end,
            'date', coalesce(se.session_date, s.opens_at::date),
            'suppressed', false) || public._group_likert(array[s.id])
        else
          jsonb_build_object('survey_id', s.id, 'title', s.title, 'kind', s.kind,
            'label', case when se.session_no is not null then 'B' || se.session_no else left(s.title, 18) end,
            'date', coalesce(se.session_date, s.opens_at::date),
            'suppressed', true)
        end as pt
      from public.surveys s
      left join public.class_sessions se on se.id = s.session_id
      where s.class_id = p_class and s.status in ('open','closed','archived')
        and (p_kind is null or s.kind = p_kind)
    ) x), '[]'::jsonb));
end $$;

-- So sánh nhóm: p_scope = 'chapters' (ids = chương; p_class lọc theo lớp nếu có)
--               | 'classes' (ids = lớp) | 'semesters' (ids = học kỳ, p_course bắt buộc)
create or replace function public.get_compare(p_scope text, p_ids uuid[], p_class uuid default null,
                                              p_course uuid default null, p_kind text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare k int; res jsonb := '[]'::jsonb; gid uuid; sids uuid[]; lbl text; g jsonb;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  k := public._k_for(auth.uid());
  foreach gid in array coalesce(p_ids, '{}') loop
    sids := null; lbl := null;
    if p_scope = 'chapters' then
      select 'Chương ' || ch.chapter_no || ': ' || ch.title into lbl
        from public.chapters ch where ch.id = gid and public.owns_chapter(ch.id);
      select array_agg(s.id) into sids from public.surveys s
        left join public.class_sessions se on se.id = s.session_id
       where s.owner_id = auth.uid() and coalesce(s.chapter_id, se.chapter_id) = gid
         and (p_class is null or s.class_id = p_class) and (p_kind is null or s.kind = p_kind)
         and s.status <> 'draft';
    elsif p_scope = 'classes' then
      select k2.display_name into lbl from public.classes k2 where k2.id = gid and k2.owner_id = auth.uid();
      select array_agg(s.id) into sids from public.surveys s
       where s.owner_id = auth.uid() and s.class_id = gid and (p_kind is null or s.kind = p_kind)
         and s.status <> 'draft';
    elsif p_scope = 'semesters' then
      select sm.name into lbl from public.semesters sm where sm.id = gid and sm.owner_id = auth.uid();
      select array_agg(s.id) into sids from public.surveys s join public.classes k2 on k2.id = s.class_id
       where s.owner_id = auth.uid() and k2.semester_id = gid and (p_course is null or k2.course_id = p_course)
         and (p_kind is null or s.kind = p_kind) and s.status <> 'draft';
    else
      raise exception 'Phạm vi so sánh không hợp lệ.';
    end if;
    if lbl is null then continue; end if;
    g := public._group_likert(coalesce(sids, '{}'));
    if (g->>'n')::int >= k then
      res := res || jsonb_build_array(jsonb_build_object('id', gid, 'label', lbl, 'suppressed', false,
                                                         'surveys', coalesce(cardinality(sids), 0)) || g);
    else
      res := res || jsonb_build_array(jsonb_build_object('id', gid, 'label', lbl, 'suppressed', true,
                                                         'surveys', coalesce(cardinality(sids), 0)));
    end if;
  end loop;
  return jsonb_build_object('k', k, 'groups', res);
end $$;

-- Mức đạt CLO từ phiếu C (gộp theo CLO trên các lớp đã chọn)
create or replace function public.get_clo_attainment(p_classes uuid[])
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare k int; sids uuid[]; n int;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  k := public._k_for(auth.uid());
  select array_agg(s.id) into sids from public.surveys s
   where s.owner_id = auth.uid() and s.class_id = any(p_classes) and s.kind = 'C' and s.status <> 'draft';
  select count(*) into n from public.responses r where r.survey_id = any(coalesce(sids,'{}')) and not r.is_hidden;
  if n < k then return jsonb_build_object('suppressed', true, 'k', k); end if;
  return jsonb_build_object('suppressed', false, 'k', k, 'n', n, 'items', coalesce((
    select jsonb_agg(jsonb_build_object('outcome_id', o.id, 'code', o.code, 'content', o.content,
                                        'answered', x.c, 'mean', x.m) order by o.sort_order, o.code)
    from (
      select sq.outcome_id, count(*) c, round(avg(a.likert_value)::numeric, 2) m
      from public.answers a
      join public.responses r on r.id = a.response_id and not r.is_hidden
      join public.survey_questions sq on sq.id = a.survey_question_id
      where sq.survey_id = any(sids) and sq.outcome_id is not null and a.likert_value is not null and not a.is_hidden
      group by sq.outcome_id
    ) x join public.learning_outcomes o on o.id = x.outcome_id), '[]'::jsonb));
end $$;

-- Dashboard
create or replace function public.get_dashboard(p_semester uuid default null, p_class uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  k int;
  sids uuid[];
  ok_sids uuid[];
  g jsonb;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  k := public._k_for(auth.uid());
  select array_agg(s.id) into sids from public.surveys s join public.classes c on c.id = s.class_id
   where s.owner_id = auth.uid() and s.status <> 'draft'
     and (p_semester is null or c.semester_id = p_semester)
     and (p_class is null or s.class_id = p_class);
  sids := coalesce(sids, '{}');
  select array_agg(id) into ok_sids from unnest(sids) id where public._visible_n(id) >= k;
  ok_sids := coalesce(ok_sids, '{}');
  g := public._group_likert(ok_sids);

  return jsonb_build_object(
    'k', k,
    'open_count', (select count(*) from public.surveys where id = any(sids) and status = 'open'),
    'total_responses', (select coalesce(sum(response_count), 0) from public.surveys where id = any(sids)),
    'avg_rate', (select round(avg(least(1.0, s.response_count::numeric / c.expected_size)) * 100, 1)
                   from public.surveys s join public.classes c on c.id = s.class_id
                  where s.id = any(sids) and c.expected_size > 0 and s.status in ('closed','archived','open')),
    'avg_score', case when cardinality(ok_sids) > 0 then g->'mean' end,
    'criteria', case when cardinality(ok_sids) > 0 then g->'criteria' end,
    'actions_open', (select count(*) from public.improvement_actions a join public.improvement_plans p on p.id = a.plan_id
                      where p.owner_id = auth.uid() and a.status in ('todo','doing')
                        and (p_class is null or p.class_id = p_class or p.class_id is null)),
    'actions_overdue', (select count(*) from public.improvement_actions a join public.improvement_plans p on p.id = a.plan_id
                      where p.owner_id = auth.uid() and a.status in ('todo','doing') and a.due_date < current_date
                        and (p_class is null or p.class_id = p_class or p.class_id is null)),
    'open_surveys', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title, 'class_code', c.class_code,
                         'response_count', s.response_count, 'expected_size', c.expected_size,
                         'closes_at', s.closes_at, 'public_code', s.public_code) order by s.closes_at)
                      from public.surveys s join public.classes c on c.id = s.class_id
                      where s.id = any(sids) and s.status = 'open'), '[]'::jsonb),
    'recent_answers', coalesce((select jsonb_agg(x.item) from (
                      select jsonb_build_object('id', a.id, 'text', a.text_value, 'survey_id', s.id, 'survey_title', s.title,
                                                'question_text', sq.text) as item
                      from public.answers a
                      join public.responses r on r.id = a.response_id and not r.is_hidden
                      join public.survey_questions sq on sq.id = a.survey_question_id
                      join public.surveys s on s.id = sq.survey_id
                      where s.id = any(ok_sids) and a.text_value is not null and not a.is_hidden and not a.is_handled
                      order by s.published_at desc, md5(a.id::text) limit 5) x), '[]'::jsonb),
    'due_actions', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'description', a.description, 'due_date', a.due_date,
                         'status', a.status, 'plan_id', p.id, 'plan_title', p.title,
                         'overdue', a.due_date < current_date) order by a.due_date)
                      from public.improvement_actions a join public.improvement_plans p on p.id = a.plan_id
                      where p.owner_id = auth.uid() and a.status in ('todo','doing')
                        and a.due_date <= current_date + 7), '[]'::jsonb),
    'retention_due', (select coalesce(jsonb_agg(jsonb_build_object('id', sm.id, 'name', sm.name)), '[]'::jsonb)
                      from public.semesters sm join public.app_settings st on st.owner_id = sm.owner_id
                      where sm.owner_id = auth.uid() and sm.end_date < current_date - make_interval(years => st.retention_years)
                        and exists (select 1 from public.classes c join public.surveys s on s.class_id = c.id
                                    join public.responses r on r.survey_id = s.id where c.semester_id = sm.id))
  );
end $$;

-- So sánh trước/sau của kế hoạch cải tiến
create or replace function public.get_before_after(p_plan uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare p public.improvement_plans; k int; b jsonb; f jsonb;
begin
  select * into p from public.improvement_plans where id = p_plan and owner_id = auth.uid();
  if not found or not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  k := public._k_for(auth.uid());
  if p.baseline_survey_id is not null then
    b := public._group_likert(array[p.baseline_survey_id]);
    if (b->>'n')::int < k then b := jsonb_build_object('suppressed', true); else b := b || '{"suppressed":false}'; end if;
    b := b || jsonb_build_object('survey_id', p.baseline_survey_id,
           'title', (select title from public.surveys where id = p.baseline_survey_id));
  end if;
  if p.followup_survey_id is not null then
    f := public._group_likert(array[p.followup_survey_id]);
    if (f->>'n')::int < k then f := jsonb_build_object('suppressed', true); else f := f || '{"suppressed":false}'; end if;
    f := f || jsonb_build_object('survey_id', p.followup_survey_id,
           'title', (select title from public.surveys where id = p.followup_survey_id));
  end if;
  return jsonb_build_object('k', k, 'criterion', p.criterion, 'before', b, 'after', f);
end $$;

-- ---------------------------------------------------------------------
-- Quản lý ý kiến
-- ---------------------------------------------------------------------
create or replace function public.answer_taggable(p_answer bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.answers a
    join public.survey_questions sq on sq.id = a.survey_question_id
    join public.surveys s on s.id = sq.survey_id
    where a.id = p_answer and s.owner_id = auth.uid()
      and public._visible_n(s.id) >= public._k_for(auth.uid()));
$$;

create policy answer_tags_owner_select on public.answer_tags for select to authenticated
  using (public.answer_taggable(answer_id));
create policy answer_tags_owner_insert on public.answer_tags for insert to authenticated
  with check (public.answer_taggable(answer_id)
              and exists (select 1 from public.tags t where t.id = tag_id and t.owner_id = auth.uid()));
create policy answer_tags_owner_delete on public.answer_tags for delete to authenticated
  using (public.answer_taggable(answer_id));

create or replace function public.set_answer_flags(p_answer bigint, p_is_hidden boolean default null,
                                                   p_is_handled boolean default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.answer_taggable(p_answer) then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.answers set is_hidden = coalesce(p_is_hidden, is_hidden),
                            is_handled = coalesce(p_is_handled, is_handled)
   where id = p_answer;
end $$;

-- Ẩn toàn bộ phiếu chứa ý kiến (spam/test); giảng viên không bao giờ thấy id phiếu
create or replace function public.set_response_hidden_by_answer(p_answer bigint, p_hidden boolean, p_reason text default 'spam')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.answer_taggable(p_answer) then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.responses r set is_hidden = p_hidden, hidden_reason = case when p_hidden then p_reason end
    from public.answers a where a.id = p_answer and r.id = a.response_id;
end $$;

-- ---------------------------------------------------------------------
-- Xóa vĩnh viễn phản hồi của một học kỳ (cần đăng nhập lại trong 5 phút)
-- ---------------------------------------------------------------------
create or replace function public.purge_semester_responses(p_semester uuid, p_confirm_name text)
returns int language plpgsql security definer set search_path = public as $$
declare sm public.semesters; cnt int; iat bigint;
begin
  perform public._require_admin();
  select * into sm from public.semesters where id = p_semester and owner_id = auth.uid();
  if not found then raise exception 'Không tìm thấy học kỳ.' using errcode = 'P0002'; end if;
  if p_confirm_name is distinct from sm.name then raise exception 'Tên học kỳ xác nhận không khớp.'; end if;
  iat := nullif(auth.jwt()->>'iat', '')::bigint;
  if iat is null or iat < extract(epoch from now())::bigint - 300 then
    raise exception 'Vui lòng nhập lại mật khẩu để xác nhận (phiên xác thực quá 5 phút).' using errcode = '42501';
  end if;
    delete from public.responses r using public.surveys s, public.classes c
   where r.survey_id = s.id and s.class_id = c.id and c.semester_id = p_semester and s.owner_id = auth.uid();
  get diagnostics cnt = row_count;
  update public.surveys s set response_count = 0 from public.classes c
   where s.class_id = c.id and c.semester_id = p_semester and s.owner_id = auth.uid();
  perform public.log_action('delete_semester_data', 'semester', p_semester::text, jsonb_build_object('deleted', cnt));
  return cnt;
end $$;

-- ---------------------------------------------------------------------
-- Quyền thực thi
-- ---------------------------------------------------------------------
revoke execute on all functions in schema public from anon, public;

grant execute on function
  public.log_action(text, text, text, jsonb),
  public.set_current_semester(uuid),
  public.question_has_responses(uuid),
  public.get_question_usage(),
  public.new_question_version(uuid, jsonb),
  public.clone_template(uuid),
  public.create_survey_from_template(uuid, uuid, text, uuid, uuid, uuid),
  public.refresh_survey_statuses(),
  public.publish_survey(uuid, timestamptz, timestamptz),
  public.close_survey(uuid),
  public.reopen_survey(uuid, timestamptz),
  public.archive_survey(uuid),
  public.rotate_survey_code(uuid),
  public.duplicate_survey(uuid),
  public.get_survey_stats(uuid),
  public.get_open_answers(uuid, uuid, text, uuid, text, boolean),
  public.get_keyword_freq(uuid[], uuid),
  public.get_class_trend(uuid, text),
  public.get_compare(text, uuid[], uuid, uuid, text),
  public.get_clo_attainment(uuid[]),
  public.get_dashboard(uuid, uuid),
  public.get_before_after(uuid),
  public.answer_taggable(bigint),
  public.set_answer_flags(bigint, boolean, boolean),
  public.set_response_hidden_by_answer(bigint, boolean, text),
  public.purge_semester_responses(uuid, text),
  public.is_admin(), public.owns_survey(uuid), public.owns_course(uuid), public.owns_class(uuid),
  public.owns_chapter(uuid), public.owns_plan(uuid), public.owns_template(uuid), public.survey_has_responses(uuid)
to authenticated;

-- Chỉ service role (Edge Function)
grant execute on function public.hit_rate(text, int), public.public_get_survey(text),
  public.insert_response(uuid, text, jsonb, boolean), public.refresh_survey_statuses() to service_role;

-- ---------------------------------------------------------------------
-- pg_cron (nếu có): tự mở/đóng khảo sát, dọn rate_buckets
-- ---------------------------------------------------------------------
do $$
begin
  begin
    create extension if not exists pg_cron;
  exception when others then
    raise notice 'pg_cron không khả dụng: %', sqlerrm;
  end;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('nhiplop_refresh_statuses', '* * * * *', 'select public.refresh_survey_statuses()');
    perform cron.schedule('nhiplop_cleanup_rate', '7 * * * *',
      $c$delete from public.rate_buckets where window_start < now() - interval '1 hour'$c$);
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Storage: bucket riêng tư cho minh chứng
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets(id, name, public) values ('evidence', 'evidence', false)
    on conflict (id) do nothing;
    execute $p$
      create policy evidence_owner on storage.objects for all to authenticated
        using (bucket_id = 'evidence' and (storage.foldername(name))[1] = auth.uid()::text)
        with check (bucket_id = 'evidence' and (storage.foldername(name))[1] = auth.uid()::text)
    $p$;
  end if;
exception when duplicate_object then null;
end $$;
