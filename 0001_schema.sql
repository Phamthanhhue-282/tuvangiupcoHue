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
