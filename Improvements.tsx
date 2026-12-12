import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Plus, Target, CalendarClock, Paperclip } from "lucide-react";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, Spinner, Textarea } from "@/components/ui";
import { supabase, logAction } from "@/lib/supabase";
import { fmtDate, fmtNum } from "@/lib/format";
import { vi } from "@/i18n/vi";
import { useAdmin } from "../context";
import { run, useAction, useClasses, useCourses, useTable, type Chapter, type Plan, type Survey } from "../data";

const planTone: Record<string, "slate" | "sky" | "amber" | "green"> = { planned: "slate", in_progress: "sky", evaluating: "amber", closed: "green" };
export const PlanStatusBadge = ({ s }: { s: string }) => <Badge tone={planTone[s] ?? "slate"}>{vi.planStatus[s] ?? s}</Badge>;

type PlanRow = Plan & {
  courses: { code: string; name: string } | null;
  classes: { display_name: string } | null;
  improvement_actions: { id: string; status: string; due_date: string | null }[];
  improvement_evidence: { id: string }[];
};

export default function Improvements() {
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
  const courses = useCourses() ?? [];
  const [status, setStatus] = useState("");
  const [course, setCourse] = useState("");
  const plans = useTable<PlanRow[]>(["plans"], () =>
    supabase.from("improvement_plans").select("*, courses(code,name), classes(display_name), improvement_actions(id,status,due_date), improvement_evidence(id)").order("created_at", { ascending: false }));

  const prefill = useMemo(() => ({
    fromSurvey: params.get("from_survey"), answer: params.get("answer"), course: params.get("course"), cls: params.get("class"),
  }), [params]);
  const [open, setOpen] = useState(false);
  useEffect(() => { if (prefill.fromSurvey || prefill.cls || prefill.course) setOpen(true); }, [prefill]);

  const list = (plans.data ?? []).filter((p) => (!status || p.status === status) && (!course || p.course_id === course));
  const today = new Date().toISOString().slice(0, 10);

  return (
    <>
      <PageHeader title="Kế hoạch cải tiến" subtitle="Biến phản hồi của sinh viên thành hành động cụ thể, có minh chứng và đánh giá hiệu quả."
        actions={<Button icon={<Plus className="size-4" />} onClick={() => setOpen(true)}>Tạo kế hoạch</Button>} />
      <div className="mb-4 flex flex-wrap gap-3">
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-48" aria-label="Lọc theo trạng thái">
          <option value="">Mọi trạng thái</option>
          {Object.entries(vi.planStatus).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <Select value={course} onChange={(e) => setCourse(e.target.value)} className="w-64" aria-label="Lọc theo học phần">
          <option value="">Mọi học phần</option>
          {courses.map((c) => <option key={c.id} value={c.id}>{c.code} – {c.name}</option>)}
        </Select>
      </div>
      {plans.isLoading ? <Spinner /> : list.length === 0 ? (
        <EmptyState icon={<Target className="size-8" />} title="Chưa có kế hoạch cải tiến"
          action={<Button icon={<Plus className="size-4" />} onClick={() => setOpen(true)}>Tạo kế hoạch đầu tiên</Button>}>
          Từ trang kết quả khảo sát, bấm “Hành động” cạnh một ý kiến để tạo kế hoạch kèm minh chứng.
        </EmptyState>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {list.map((p) => {
            const acts = p.improvement_actions.filter((a) => a.status !== "cancelled");
            const done = acts.filter((a) => a.status === "done").length;
            const overdue = acts.filter((a) => a.status !== "done" && a.due_date && a.due_date < today).length;
            return (
              <Link key={p.id} to={`/app/improvements/${p.id}`}>
                <Card className="h-full p-5 transition hover:-translate-y-0.5 hover:shadow-soft">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-bold text-ink">{p.title}</h3>
                    <PlanStatusBadge s={p.status} />
                  </div>
                  <p className="mt-1 text-sm text-muted">{p.courses?.code} – {p.courses?.name}{p.classes ? ` · ${p.classes.display_name}` : ""}</p>
                  <p className="mt-2 line-clamp-2 text-sm">{p.problem}</p>
                  <div className="mt-3">
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-accent-gradient" style={{ width: `${acts.length ? (done / acts.length) * 100 : 0}%` }} /></div>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                      <span>{done}/{acts.length} hành động hoàn thành</span>
                      {overdue > 0 && <span className="font-semibold text-accent-600">{overdue} quá hạn</span>}
                      {p.due_date && <span className="inline-flex items-center gap-1"><CalendarClock className="size-3.5" />Hạn {fmtDate(p.due_date)}</span>}
                      <span className="inline-flex items-center gap-1"><Paperclip className="size-3.5" />{p.improvement_evidence.length} minh chứng</span>
                      {p.criterion && <span>{vi.criteria[p.criterion]}: {fmtNum(p.baseline_score)} → {fmtNum(p.target_score)}</span>}
                      {p.effectiveness && <Badge tone={p.effectiveness === "effective" ? "green" : p.effectiveness === "partial" ? "amber" : "red"}>{vi.effectiveness[p.effectiveness]}</Badge>}
                    </div>
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
      {open && (
        <PlanForm prefill={prefill} onClose={(id) => {
          setOpen(false);
          if (params.toString()) setParams({}, { replace: true });
          if (id) nav(`/app/improvements/${id}`);
        }} />
      )}
    </>
  );
}

type Prefill = { fromSurvey?: string | null; answer?: string | null; course?: string | null; cls?: string | null };

/** Biểu mẫu tạo/sửa kế hoạch (FR-IM-01). Khi tạo từ khảo sát/ý kiến sẽ tự gắn minh chứng (FR-IM-03). */
export function PlanForm({ plan, prefill, onClose }: { plan?: Plan; prefill?: Prefill; onClose: (createdId?: string) => void }) {
  const { profile, semesterId } = useAdmin();
  const courses = useCourses(false) ?? [];
  const classes = useClasses(plan ? null : semesterId).data ?? [];
  const [f, setF] = useState<Partial<Plan>>(() => plan ?? {
    status: "planned", course_id: prefill?.course ?? "", class_id: prefill?.cls ?? null, baseline_survey_id: prefill?.fromSurvey ?? null,
  });
  const set = (p: Partial<Plan>) => setF((x) => ({ ...x, ...p }));

  // Suy ra học phần/lớp từ khảo sát nguồn
  const src = useQuery({
    queryKey: ["plan-src", prefill?.fromSurvey], enabled: !!prefill?.fromSurvey && !plan,
    queryFn: async () => (await run(supabase.from("surveys").select("id,title,class_id,classes(course_id)").eq("id", prefill!.fromSurvey!).single())) as unknown as { id: string; title: string; class_id: string; classes: { course_id: string } },
  });
  useEffect(() => {
    if (src.data) set({ class_id: f.class_id || src.data.class_id, course_id: f.course_id || src.data.classes.course_id, title: f.title || `Cải tiến sau: ${src.data.title}`.slice(0, 120) });
  }, [src.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const chapters = useTable<Chapter[]>(["chapters-flat", f.course_id], () => supabase.from("chapters").select("*").eq("course_id", f.course_id!).order("chapter_no"), !!f.course_id);
  const surveys = useTable<Survey[]>(["surveys-for-plan", f.course_id, f.class_id], () => {
    let q = supabase.from("surveys").select("id,title,status,class_id,classes!inner(course_id)").neq("status", "draft").eq("classes.course_id", f.course_id!).order("created_at", { ascending: false });
    if (f.class_id) q = q.eq("class_id", f.class_id);
    return q;
  }, !!f.course_id);
  const courseClasses = classes.filter((c) => c.course_id === f.course_id);

  const save = useAction(async () => {
    if (!f.title?.trim() || !f.problem?.trim() || !f.course_id) throw new Error("Vui lòng nhập tiêu đề, học phần và vấn đề quan sát được.");
    const num = (v: unknown) => (v === "" || v == null ? null : Number(v));
    const b = num(f.baseline_score), t = num(f.target_score);
    if ((b != null && (b < 1 || b > 5)) || (t != null && (t < 1 || t > 5))) throw new Error("Điểm phải trong khoảng 1–5.");
    const row = {
      title: f.title.trim(), course_id: f.course_id, class_id: f.class_id || null, chapter_id: f.chapter_id || null, problem: f.problem.trim(),
      root_cause: f.root_cause?.trim() || null, goal: f.goal?.trim() || null, criterion: f.criterion || null, baseline_score: b, target_score: t,
      baseline_survey_id: f.baseline_survey_id || null, due_date: f.due_date || null, status: f.status ?? "planned",
    };
    if (plan) { await run(supabase.from("improvement_plans").update(row).eq("id", plan.id)); return plan.id; }
    const created = (await run(supabase.from("improvement_plans").insert({ ...row, owner_id: profile.id }).select("id").single())) as { id: string };
    const ev: Record<string, unknown>[] = [];
    if (prefill?.fromSurvey) ev.push({ plan_id: created.id, kind: "survey", survey_id: prefill.fromSurvey, note: "Khảo sát nguồn" });
    if (prefill?.answer && /^\d+$/.test(prefill.answer)) ev.push({ plan_id: created.id, kind: "answer", answer_id: Number(prefill.answer), survey_id: prefill.fromSurvey ?? null, note: "Ý kiến nguồn" });
    if (ev.length) await run(supabase.from("improvement_evidence").insert(ev));
    logAction("create_plan", "improvement_plan", created.id);
    return created.id;
  }, { success: vi.saved, invalidate: [["plans"], ["plan"]], onSuccess: (id) => onClose(plan ? undefined : id) });

  return (
    <Modal open wide onClose={() => onClose()} title={plan ? "Sửa kế hoạch cải tiến" : "Tạo kế hoạch cải tiến"}
      footer={<><Button variant="ghost" onClick={() => onClose()}>Hủy</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Lưu</Button></>}>
      {prefill?.answer && !plan && <p className="mb-3 rounded-xl bg-brand-50 px-4 py-3 text-sm text-brand-800">Ý kiến bạn chọn sẽ được gắn vào kế hoạch làm minh chứng (chỉ lưu tham chiếu, không sao chép nội dung).</p>}
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Tiêu đề" required className="md:col-span-2"><Input value={f.title ?? ""} maxLength={200} onChange={(e) => set({ title: e.target.value })} placeholder="VD: Tăng ví dụ thực tế ở chương 3" /></Field>
        <Field label="Học phần" required>
          <Select value={f.course_id ?? ""} onChange={(e) => set({ course_id: e.target.value, class_id: null, chapter_id: null, baseline_survey_id: null })}>
            <option value="">— Chọn học phần —</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.code} – {c.name}</option>)}
          </Select>
        </Field>
        <Field label="Lớp (không bắt buộc)">
          <Select value={f.class_id ?? ""} onChange={(e) => set({ class_id: e.target.value || null })} disabled={!f.course_id}>
            <option value="">Mọi lớp của học phần</option>
            {courseClasses.map((c) => <option key={c.id} value={c.id}>{c.display_name}</option>)}
            {f.class_id && !courseClasses.some((c) => c.id === f.class_id) && <option value={f.class_id}>(lớp hiện tại)</option>}
          </Select>
        </Field>
        <Field label="Chương (không bắt buộc)">
          <Select value={f.chapter_id ?? ""} onChange={(e) => set({ chapter_id: e.target.value || null })} disabled={!f.course_id}>
            <option value="">—</option>
            {(chapters.data ?? []).map((c) => <option key={c.id} value={c.id}>Chương {c.chapter_no}: {c.title}</option>)}
          </Select>
        </Field>
        <Field label="Thời hạn"><Input type="date" value={f.due_date ?? ""} onChange={(e) => set({ due_date: e.target.value })} /></Field>
        <Field label="Vấn đề quan sát được" required className="md:col-span-2"><Textarea rows={3} value={f.problem ?? ""} maxLength={2000} onChange={(e) => set({ problem: e.target.value })} placeholder="VD: 40% sinh viên cho rằng tốc độ giảng chương 3 quá nhanh" /></Field>
        <Field label="Nguyên nhân (giả thuyết)"><Textarea rows={2} value={f.root_cause ?? ""} onChange={(e) => set({ root_cause: e.target.value })} /></Field>
        <Field label="Mục tiêu"><Textarea rows={2} value={f.goal ?? ""} onChange={(e) => set({ goal: e.target.value })} /></Field>
        <Field label="Tiêu chí đo">
          <Select value={f.criterion ?? ""} onChange={(e) => set({ criterion: e.target.value || null })}>
            <option value="">Điểm TB chung</option>
            {Object.entries(vi.criteria).filter(([k]) => !["suggestion", "other"].includes(k)).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <Field label="Khảo sát “trước” (làm mốc)">
          <Select value={f.baseline_survey_id ?? ""} onChange={(e) => set({ baseline_survey_id: e.target.value || null })} disabled={!f.course_id}>
            <option value="">—</option>
            {(surveys.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
          </Select>
        </Field>
        <Field label="Điểm hiện tại (1–5)"><Input type="number" step="0.01" min={1} max={5} value={f.baseline_score ?? ""} onChange={(e) => set({ baseline_score: e.target.value as unknown as number })} /></Field>
        <Field label="Điểm mục tiêu (1–5)"><Input type="number" step="0.01" min={1} max={5} value={f.target_score ?? ""} onChange={(e) => set({ target_score: e.target.value as unknown as number })} /></Field>
        {plan && (
          <Field label="Trạng thái">
            <Select value={f.status} onChange={(e) => set({ status: e.target.value })}>
              {Object.entries(vi.planStatus).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
        )}
      </div>
    </Modal>
  );
}
