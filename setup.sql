-- Nhịp Lớp: toàn bộ cơ sở dữ liệu trong MỘT file. Dán vào Supabase > SQL Editor > Run (chỉ chạy một lần trên dự án mới).

-- ===================== supabase/migrations/0001_schema.sql =====================
-- =====================================================================
-- Nhịp Lớp – 0001: Lược đồ dữ liệu (SRS mục 6)
-- Nguyên tắc: bảng phản hồi (responses, answers, rate_buckets) KHÔNG có
-- bất kỳ cột nào định danh người gửi.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Trigger cập nhật updated_at
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- 6.1 profiles
-- ---------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  academic_title text,
  unit text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 6.2 app_settings
-- ---------------------------------------------------------------------
create table public.app_settings (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  app_name text not null default 'Nhịp Lớp',
  min_group_size smallint not null default 5 check (min_group_size >= 5 and min_group_size <= 50),
  default_hours_a smallint not null default 24 check (default_hours_a between 1 and 720),
  default_hours_b smallint not null default 72 check (default_hours_b between 1 and 720),
  default_hours_c smallint not null default 168 check (default_hours_c between 1 and 720),
  default_intro text,
  default_thanks text,
  allow_resubmit_default boolean not null default false,
  blocked_words text[] not null default '{}',
  ai_enabled boolean not null default false,
  ai_provider text,
  ai_policy_ack_at timestamptz,
  ai_daily_limit smallint not null default 20 check (ai_daily_limit between 0 and 500),
  retention_years smallint not null default 3 check (retention_years between 1 and 10),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ai_requires_ack check (not ai_enabled or ai_policy_ack_at is not null)
);

-- ---------------------------------------------------------------------
-- 6.3 semesters
-- ---------------------------------------------------------------------
create table public.semesters (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  academic_year text not null,
  start_date date not null,
  end_date date not null,
  is_current boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint semesters_dates check (end_date >= start_date)
);
create unique index semesters_one_current on public.semesters(owner_id) where is_current;

-- ---------------------------------------------------------------------
-- 6.4 courses
-- ---------------------------------------------------------------------
create table public.courses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  code text not null,
  name text not null,
  credits smallint check (credits between 1 and 10),
  description text,
  status text not null default 'active' check (status in ('active','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, code)
);

-- 6.5 learning_outcomes
create table public.learning_outcomes (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  code text not null,
  content text not null,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (course_id, code)
);

-- 6.6 chapters, topics, chapter_outcomes
create table public.chapters (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  chapter_no smallint not null,
  title text not null,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (course_id, chapter_no)
);

create table public.topics (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  title text not null,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.chapter_outcomes (
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  outcome_id uuid not null references public.learning_outcomes(id) on delete cascade,
  primary key (chapter_id, outcome_id)
);

-- 6.7 classes
create table public.classes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete restrict,
  semester_id uuid not null references public.semesters(id) on delete restrict,
  class_code text not null,
  display_name text not null,
  expected_size smallint check (expected_size between 1 and 500),
  room text,
  note text,
  status text not null default 'active' check (status in ('active','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (semester_id, class_code)
);

-- 6.8 class_sessions
create table public.class_sessions (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  session_no smallint not null,
  session_date date not null,
  period_start smallint check (period_start between 1 and 15),
  period_end smallint check (period_end between 1 and 15),
  chapter_id uuid references public.chapters(id) on delete set null,
  topic_id uuid references public.topics(id) on delete set null,
  content text,
  format text check (format in ('theory','practice','discussion','assessment','mixed')),
  teaching_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (class_id, session_no)
);

-- ---------------------------------------------------------------------
-- 6.9 questions
-- ---------------------------------------------------------------------
create table public.questions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  code text,
  text text not null check (char_length(text) <= 300),
  help_text text check (char_length(help_text) <= 300),
  type text not null check (type in ('likert5','single_choice','multi_choice','open_text')),
  likert_labels jsonb,
  options jsonb,
  -- Nguồn phương án động khi tạo khảo sát: 'chapter_topics' (chủ đề của chương)
  -- hoặc 'course_chapters' (các chương của học phần). Phương án tĩnh vẫn được giữ.
  options_source text check (options_source in ('chapter_topics','course_chapters')),
  allow_other boolean not null default false,
  max_choices smallint check (max_choices between 1 and 10),
  max_length smallint not null default 1000 check (max_length between 10 and 1000),
  criterion text not null default 'other' check (criterion in ('clarity','pace','presentation','examples','interaction','difficulty','mastery','usefulness','activities','application','objectives','materials','method','practice','overall','suggestion','other')),
  scopes text[] not null default '{A,B,C}' check (scopes <@ array['A','B','C']::text[]),
  reverse_scored boolean not null default false,
  uses_outcomes boolean not null default false,
  version smallint not null default 1,
  previous_version_id uuid references public.questions(id) on delete set null,
  is_archived boolean not null default false,
  is_seed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, code)
);

-- 6.10 survey_templates, template_questions
create table public.survey_templates (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('A','B','C')),
  description text,
  intro_text text,
  thanks_text text,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index survey_templates_one_default on public.survey_templates(owner_id, kind) where is_default;

create table public.template_questions (
  template_id uuid not null references public.survey_templates(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete restrict,
  sort_order smallint not null,
  section text,
  primary key (template_id, question_id)
);

-- ---------------------------------------------------------------------
-- 6.11 surveys
-- ---------------------------------------------------------------------
create table public.surveys (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete restrict,
  kind text not null check (kind in ('A','B','C')),
  session_id uuid references public.class_sessions(id) on delete set null,
  chapter_id uuid references public.chapters(id) on delete set null,
  topic_id uuid references public.topics(id) on delete set null,
  template_id uuid references public.survey_templates(id) on delete set null,
  title text not null,
  intro_text text,
  thanks_text text,
  status text not null default 'draft' check (status in ('draft','scheduled','open','closed','archived')),
  public_code text unique check (public_code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  opens_at timestamptz,
  closes_at timestamptz,
  closed_at timestamptz,
  max_responses integer check (max_responses > 0),
  allow_resubmit boolean not null default false,
  response_count integer not null default 0,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint surveys_time check (closes_at is null or opens_at is null or closes_at > opens_at),
  constraint surveys_code_when_published check (status = 'draft' or public_code is not null)
);
create index surveys_class_status on public.surveys(class_id, status);
create index surveys_owner_created on public.surveys(owner_id, created_at desc);

-- 6.12 survey_questions (snapshot)
create table public.survey_questions (
  id uuid primary key default gen_random_uuid(),
  survey_id uuid not null references public.surveys(id) on delete cascade,
  source_question_id uuid references public.questions(id) on delete set null,
  outcome_id uuid references public.learning_outcomes(id) on delete set null,
  sort_order smallint not null,
  section text,
  text text not null,
  help_text text,
  type text not null check (type in ('likert5','single_choice','multi_choice','open_text')),
  likert_labels jsonb,
  options jsonb,
  allow_other boolean not null default false,
  max_choices smallint,
  max_length smallint not null default 1000,
  criterion text not null default 'other',
  reverse_scored boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index survey_questions_survey on public.survey_questions(survey_id, sort_order);

-- ---------------------------------------------------------------------
-- 6.13 responses (ẩn danh) – CẤM thêm cột định danh
-- ---------------------------------------------------------------------
create table public.responses (
  id uuid primary key default gen_random_uuid(),
  survey_id uuid not null references public.surveys(id) on delete cascade,
  submitted_hour timestamptz not null default date_trunc('hour', now()),
  is_hidden boolean not null default false,
  hidden_reason text check (hidden_reason in ('spam','offensive','test','other')),
  constraint submitted_hour_rounded check (submitted_hour = date_trunc('hour', submitted_hour))
);
create index responses_survey on public.responses(survey_id);

-- 6.14 answers
create table public.answers (
  id bigint generated always as identity primary key,
  response_id uuid not null references public.responses(id) on delete cascade,
  survey_question_id uuid not null references public.survey_questions(id) on delete cascade,
  likert_value smallint check (likert_value between 1 and 5),
  choice_values text[],
  other_text text check (char_length(other_text) <= 200),
  text_value text check (char_length(text_value) <= 1000),
  pii_redacted boolean not null default false,
  is_hidden boolean not null default false,
  is_handled boolean not null default false,
  unique (response_id, survey_question_id),
  constraint answers_one_value check (
    (likert_value is not null)::int + (choice_values is not null)::int + (text_value is not null)::int = 1
  )
);
create index answers_question on public.answers(survey_question_id);
create index answers_response on public.answers(response_id);

-- 6.15 rate_buckets
create table public.rate_buckets (
  bucket_key text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (bucket_key, window_start)
);

-- 6.16 tags, answer_tags
create table public.tags (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  color text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, name)
);

create table public.answer_tags (
  answer_id bigint not null references public.answers(id) on delete cascade,
  tag_id uuid not null references public.tags(id) on delete cascade,
  primary key (answer_id, tag_id)
);

-- ---------------------------------------------------------------------
-- 6.17 improvement_*
-- ---------------------------------------------------------------------
create table public.improvement_plans (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  class_id uuid references public.classes(id) on delete set null,
  chapter_id uuid references public.chapters(id) on delete set null,
  title text not null,
  problem text not null,
  root_cause text,
  goal text,
  criterion text,
  baseline_score numeric(3,2) check (baseline_score between 1 and 5),
  target_score numeric(3,2) check (target_score between 1 and 5),
  baseline_survey_id uuid references public.surveys(id) on delete set null,
  followup_survey_id uuid references public.surveys(id) on delete set null,
  due_date date,
  status text not null default 'planned' check (status in ('planned','in_progress','evaluating','closed')),
  effectiveness text check (effectiveness in ('effective','partial','not_effective')),
  conclusion text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.improvement_actions (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.improvement_plans(id) on delete cascade,
  description text not null,
  due_date date,
  status text not null default 'todo' check (status in ('todo','doing','done','cancelled')),
  done_at date,
  result_note text,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.improvement_evidence (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.improvement_plans(id) on delete cascade,
  kind text not null check (kind in ('survey','answer','file','link','note')),
  survey_id uuid references public.surveys(id) on delete set null,
  answer_id bigint references public.answers(id) on delete set null,
  file_path text,
  url text,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 6.18 ai_analyses [NC], audit_logs
-- ---------------------------------------------------------------------
create table public.ai_analyses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  survey_id uuid references public.surveys(id) on delete set null,
  scope jsonb not null,
  provider text not null,
  model text not null,
  input_count integer not null,
  result jsonb not null,
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  owner_id uuid references public.profiles(id) on delete cascade,
  action text not null,
  entity text,
  entity_id text,
  meta jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_owner on public.audit_logs(owner_id, created_at desc);

-- ---------------------------------------------------------------------
-- Trigger updated_at cho mọi bảng có cột updated_at
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  for t in
    select c.table_name from information_schema.columns c
    where c.table_schema = 'public' and c.column_name = 'updated_at'
  loop
    execute format('create trigger set_updated_at before update on public.%I
                    for each row execute function public.set_updated_at()', t);
  end loop;
end $$;

-- ===================== supabase/migrations/0002_rls.sql =====================
-- =====================================================================
-- Nhịp Lớp – 0002: Phân quyền RLS (SRS mục 7)
-- anon: KHÔNG có policy nào. Sinh viên chỉ đi qua Edge Function.
-- authenticated: chỉ dòng của chính mình (owner_id = auth.uid()) và phải là admin.
-- responses / answers / rate_buckets: không policy => không ai đọc/ghi trực tiếp.
-- =====================================================================

-- Hàm trợ giúp ----------------------------------------------------------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid());
$$;

create or replace function public.owns_survey(p_survey uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.surveys s
                 where s.id = p_survey and s.owner_id = auth.uid());
$$;

create or replace function public.owns_course(p_course uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.courses c
                 where c.id = p_course and c.owner_id = auth.uid());
$$;

create or replace function public.owns_class(p_class uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.classes k
                 where k.id = p_class and k.owner_id = auth.uid());
$$;

create or replace function public.owns_chapter(p_chapter uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.chapters ch join public.courses c on c.id = ch.course_id
                 where ch.id = p_chapter and c.owner_id = auth.uid());
$$;

create or replace function public.owns_plan(p_plan uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.improvement_plans p
                 where p.id = p_plan and p.owner_id = auth.uid());
$$;

create or replace function public.owns_template(p_t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.survey_templates t
                 where t.id = p_t and t.owner_id = auth.uid());
$$;

create or replace function public.survey_has_responses(p_survey uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.responses r where r.survey_id = p_survey);
$$;

-- Bật + ép RLS cho mọi bảng -------------------------------------------
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

-- Thu hồi quyền mặc định ----------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from anon, public;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke execute on functions from anon, public;

-- Giảng viên không được đụng trực tiếp vào bảng phản hồi
revoke all on public.responses, public.answers, public.rate_buckets from authenticated;

-- Cấp lại quyền dùng cho authenticated (RLS vẫn lọc)
grant select, insert, update, delete on
  public.profiles, public.app_settings, public.semesters, public.courses,
  public.learning_outcomes, public.chapters, public.topics, public.chapter_outcomes,
  public.classes, public.class_sessions, public.questions, public.survey_templates,
  public.template_questions, public.surveys, public.survey_questions, public.tags,
  public.answer_tags, public.improvement_plans, public.improvement_actions,
  public.improvement_evidence, public.ai_analyses
to authenticated;
grant select on public.audit_logs to authenticated;

grant execute on function public.is_admin(), public.owns_survey(uuid), public.owns_course(uuid),
  public.owns_class(uuid), public.owns_chapter(uuid), public.owns_plan(uuid),
  public.owns_template(uuid), public.survey_has_responses(uuid) to authenticated;

-- Hồ sơ & cài đặt: chỉ SELECT/UPDATE dòng của mình -----------------------
create policy profiles_self_select on public.profiles for select to authenticated
  using (id = auth.uid());
create policy profiles_self_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy app_settings_self_select on public.app_settings for select to authenticated
  using (owner_id = auth.uid() and public.is_admin());
create policy app_settings_self_update on public.app_settings for update to authenticated
  using (owner_id = auth.uid() and public.is_admin())
  with check (owner_id = auth.uid() and public.is_admin());

-- Bảng có owner_id trực tiếp -------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['semesters','courses','classes','questions','survey_templates',
                           'surveys','tags','improvement_plans'] loop
    execute format($f$
      create policy %1$s_owner_all on public.%1$I for all to authenticated
        using (owner_id = auth.uid() and public.is_admin())
        with check (owner_id = auth.uid() and public.is_admin())
    $f$, t);
  end loop;
end $$;

-- Ràng buộc chéo: lớp phải thuộc học phần & học kỳ của chính mình
create policy classes_parent_check on public.classes as restrictive for all to authenticated
  using (true)
  with check (public.owns_course(course_id)
              and exists (select 1 from public.semesters s where s.id = semester_id and s.owner_id = auth.uid()));

create policy surveys_parent_check on public.surveys as restrictive for all to authenticated
  using (true)
  with check (public.owns_class(class_id));

create policy plans_parent_check on public.improvement_plans as restrictive for all to authenticated
  using (true)
  with check (public.owns_course(course_id) and (class_id is null or public.owns_class(class_id)));

-- Bảng con nối về bảng cha ---------------------------------------------
create policy learning_outcomes_owner_all on public.learning_outcomes for all to authenticated
  using (public.owns_course(course_id)) with check (public.owns_course(course_id));

create policy chapters_owner_all on public.chapters for all to authenticated
  using (public.owns_course(course_id)) with check (public.owns_course(course_id));

create policy topics_owner_all on public.topics for all to authenticated
  using (public.owns_chapter(chapter_id)) with check (public.owns_chapter(chapter_id));

create policy chapter_outcomes_owner_all on public.chapter_outcomes for all to authenticated
  using (public.owns_chapter(chapter_id))
  with check (public.owns_chapter(chapter_id)
              and exists (select 1 from public.learning_outcomes o
                          where o.id = outcome_id and public.owns_course(o.course_id)));

create policy class_sessions_owner_all on public.class_sessions for all to authenticated
  using (public.owns_class(class_id)) with check (public.owns_class(class_id));

create policy template_questions_owner_all on public.template_questions for all to authenticated
  using (public.owns_template(template_id))
  with check (public.owns_template(template_id)
              and exists (select 1 from public.questions q where q.id = question_id and q.owner_id = auth.uid()));

create policy survey_questions_owner_select on public.survey_questions for select to authenticated
  using (public.owns_survey(survey_id));
create policy survey_questions_owner_insert on public.survey_questions for insert to authenticated
  with check (public.owns_survey(survey_id) and not public.survey_has_responses(survey_id));
create policy survey_questions_owner_update on public.survey_questions for update to authenticated
  using (public.owns_survey(survey_id) and not public.survey_has_responses(survey_id))
  with check (public.owns_survey(survey_id));
create policy survey_questions_owner_delete on public.survey_questions for delete to authenticated
  using (public.owns_survey(survey_id) and not public.survey_has_responses(survey_id));

create policy improvement_actions_owner_all on public.improvement_actions for all to authenticated
  using (public.owns_plan(plan_id)) with check (public.owns_plan(plan_id));

create policy improvement_evidence_owner_all on public.improvement_evidence for all to authenticated
  using (public.owns_plan(plan_id))
  with check (public.owns_plan(plan_id)
              and (survey_id is null or public.owns_survey(survey_id)));

create policy ai_analyses_owner_select on public.ai_analyses for select to authenticated
  using (owner_id = auth.uid());
create policy ai_analyses_owner_delete on public.ai_analyses for delete to authenticated
  using (owner_id = auth.uid());

create policy audit_logs_owner_select on public.audit_logs for select to authenticated
  using (owner_id = auth.uid());

-- answer_tags: chỉ khi ý kiến thuộc khảo sát của mình và khảo sát đã đủ k
-- (hàm answer_taggable được định nghĩa ở 0003)

-- ===================== supabase/migrations/0003_functions.sql =====================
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

-- ===================== supabase/migrations/0004_seed.sql =====================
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
