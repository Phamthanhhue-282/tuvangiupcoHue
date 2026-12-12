import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase, check } from "@/lib/supabase";

export type Course = { id: string; code: string; name: string; credits: number | null; description: string | null; status: string; owner_id: string };
export type Outcome = { id: string; course_id: string; code: string; content: string; sort_order: number };
export type Chapter = { id: string; course_id: string; chapter_no: number; title: string; description: string | null };
export type Topic = { id: string; chapter_id: string; title: string; sort_order: number };
export type ClassRow = {
  id: string; owner_id: string; course_id: string; semester_id: string; class_code: string; display_name: string;
  expected_size: number | null; room: string | null; note: string | null; status: string;
};
export type Session = {
  id: string; class_id: string; session_no: number; session_date: string; period_start: number | null; period_end: number | null;
  chapter_id: string | null; topic_id: string | null; content: string | null; format: string | null; teaching_note: string | null;
};
export type Question = {
  id: string; code: string | null; text: string; help_text: string | null; type: string; likert_labels: string[] | null;
  options: { value: string; label: string }[] | null; options_source: string | null; allow_other: boolean; max_choices: number | null;
  max_length: number; criterion: string; scopes: string[]; reverse_scored: boolean; uses_outcomes: boolean; version: number;
  is_archived: boolean; is_seed: boolean;
};
export type Template = { id: string; name: string; kind: string; description: string | null; intro_text: string | null; thanks_text: string | null; is_default: boolean };
export type Survey = {
  id: string; class_id: string; kind: string; session_id: string | null; chapter_id: string | null; topic_id: string | null;
  template_id: string | null; title: string; intro_text: string | null; thanks_text: string | null; status: string;
  public_code: string | null; opens_at: string | null; closes_at: string | null; closed_at: string | null;
  max_responses: number | null; allow_resubmit: boolean; response_count: number; published_at: string | null; created_at: string;
};
export type SurveyQuestion = {
  id: string; survey_id: string; source_question_id: string | null; outcome_id: string | null; sort_order: number; section: string | null;
  text: string; help_text: string | null; type: string; likert_labels: string[] | null; options: { value: string; label: string }[] | null;
  allow_other: boolean; max_choices: number | null; max_length: number; criterion: string; reverse_scored: boolean;
};
export type Plan = {
  id: string; course_id: string; class_id: string | null; chapter_id: string | null; title: string; problem: string;
  root_cause: string | null; goal: string | null; criterion: string | null; baseline_score: number | null; target_score: number | null;
  baseline_survey_id: string | null; followup_survey_id: string | null; due_date: string | null; status: string;
  effectiveness: string | null; conclusion: string | null; created_at: string;
};
export type Action = { id: string; plan_id: string; description: string; due_date: string | null; status: string; done_at: string | null; result_note: string | null; sort_order: number };
export type Evidence = { id: string; plan_id: string; kind: string; survey_id: string | null; answer_id: number | null; file_path: string | null; url: string | null; note: string | null; created_at: string };
export type Tag = { id: string; name: string; color: string | null };

export function useTable<T>(key: QueryKey, fn: () => PromiseLike<{ data: unknown; error: { message: string } | null }>, enabled = true) {
  return useQuery<T>({ queryKey: key, enabled, queryFn: async () => check(await fn()) as T });
}

export function useCourses(includeArchived = true) {
  return useTable<Course[]>(["courses"], () => supabase.from("courses").select("*").order("code"), true)
    .data?.filter((c) => includeArchived || c.status === "active");
}

export function useClasses(semesterId?: string | null) {
  return useTable<ClassRow[]>(["classes", semesterId ?? "all"], () => {
    let q = supabase.from("classes").select("*").order("class_code");
    if (semesterId) q = q.eq("semester_id", semesterId);
    return q;
  });
}

export function useTags() {
  return useTable<Tag[]>(["tags"], () => supabase.from("tags").select("*").order("name"));
}

/** Đột biến với toast + làm mới khóa liên quan */
export function useAction<A = void, R = unknown>(fn: (a: A) => Promise<R>, opts?: { success?: string; invalidate?: QueryKey[]; onSuccess?: (r: R, a: A) => void }) {
  const qc = useQueryClient();
  return useMutation<R, Error, A>({
    mutationFn: fn,
    onSuccess: (r, a) => {
      if (opts?.success) toast.success(opts.success);
      opts?.invalidate?.forEach((k) => qc.invalidateQueries({ queryKey: k }));
      opts?.onSuccess?.(r, a);
    },
    onError: (e) => toast.error(e.message),
  });
}

export async function run<T>(p: PromiseLike<{ data: T; error: { message: string; code?: string } | null }>): Promise<T> {
  return check(await p);
}
