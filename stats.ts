export type QStat = {
  id: string; text: string; help_text: string | null; section: string | null; type: string; criterion: string; reverse_scored: boolean;
  grid: boolean; outcome_id: string | null; likert_labels: string[] | null; options: { value: string; label: string }[] | null; allow_other: boolean;
  answered: number; mean: number | null; sd: number | null; agree_pct: number | null; dist: Record<string, number> | null; choices: Record<string, number> | null;
};
export type SurveyMeta = {
  id: string; title: string; kind: string; status: string; class_id: string; class_code: string; class_name: string; course_id: string;
  course_code: string; course_name: string; expected_size: number | null; response_count: number; opens_at: string | null; closes_at: string | null;
  published_at: string | null; session_no: number | null; session_date: string | null; chapter_id: string | null;
};
export type SurveyStats =
  | { suppressed: true; k: number; survey: SurveyMeta }
  | { suppressed: false; k: number; n: number; survey: SurveyMeta; overall: { n: number; mean: number | null; criteria: Record<string, number> }; questions: QStat[] };
export type OpenItem = { id: number; question_id: string; question_text: string; text: string; is_other: boolean; pii_redacted: boolean; is_hidden: boolean; is_handled: boolean; tags: { id: string; name: string; color: string | null }[] };
export type Keywords = { suppressed: boolean; k: number; words?: { term: string; count: number }[]; phrases?: { term: string; count: number }[] };

export function choiceItems(q: QStat) {
  const opts = [...(q.options ?? []), ...(q.allow_other ? [{ value: "__other__", label: "Khác" }] : [])];
  return opts.map((o) => ({ label: o.label, count: q.choices?.[o.value] ?? 0 }));
}

/** Tiêu chí → điểm TB theo từng câu Likert */
export function criterionRows(qs: QStat[]) {
  const map = new Map<string, { sum: number; n: number }>();
  for (const q of qs) {
    if (q.type !== "likert5" || q.mean == null) continue;
    const m = map.get(q.criterion) ?? { sum: 0, n: 0 };
    m.sum += q.mean * q.answered; m.n += q.answered;
    map.set(q.criterion, m);
  }
  return [...map.entries()].map(([criterion, v]) => ({ criterion, mean: v.n ? Math.round((v.sum / v.n) * 100) / 100 : null }));
}
