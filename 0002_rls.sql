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
