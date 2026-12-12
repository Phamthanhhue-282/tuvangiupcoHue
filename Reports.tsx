import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { FileSpreadsheet, Printer, FileText } from "lucide-react";
import { Badge, Button, Card, Checkbox, EmptyState, ErrorBox, Field, LockedBlock, PageHeader, Select, Spinner, Tabs, cn } from "@/components/ui";
import { ApagLogo } from "@/components/Brand";
import { CompareBars, LikertStack, TrendChart, type CompareGroup, type TrendPoint } from "@/components/charts";
import { supabase, rpc, logAction } from "@/lib/supabase";
import { fmtDate, fmtDateTime, fmtNum, fmtPct } from "@/lib/format";
import { vi } from "@/i18n/vi";
import { useAdmin, type Profile } from "../context";
import { useClasses, useCourses, useTable, type Plan, type Survey } from "../data";
import { criterionRows, type OpenItem, type SurveyStats } from "../stats";
import { exportSurveyExcel, exportTables } from "../exportExcel";

type Kind = "survey" | "class" | "course" | "plans";

export default function Reports() {
  const [params, setParams] = useSearchParams();
  const initial: Kind = params.get("survey") ? "survey" : params.get("class") ? "class" : params.get("course") ? "course" : "survey";
  const [kind, setKind] = useState<Kind>(initial);
  const { semesterId } = useAdmin();
  const courses = useCourses() ?? [];
  const classes = useClasses(semesterId).data ?? [];
  const surveys = useTable<(Survey & { classes: { class_code: string } })[]>(["surveys-report", semesterId], () =>
    supabase.from("surveys").select("id,title,status,kind,class_id,classes!inner(class_code,semester_id)").neq("status", "draft")
      .eq("classes.semester_id", semesterId!).order("created_at", { ascending: false }), !!semesterId);
  const sel = { survey: params.get("survey") ?? "", class: params.get("class") ?? "", course: params.get("course") ?? "" };
  const pick = (k: string, v: string) => setParams(v ? { [k]: v } : {}, { replace: true });

  return (
    <>
      <div className="no-print">
        <PageHeader title="Báo cáo" subtitle="Xem trước, in hoặc lưu PDF (chọn “Lưu dưới dạng PDF” trong hộp thoại in) và xuất Excel." />
        <Tabs value={kind} onChange={(k) => { setKind(k); setParams({}, { replace: true }); }} items={[
          { value: "survey", label: "Một khảo sát" }, { value: "class", label: "Theo lớp" }, { value: "course", label: "Học phần cuối kỳ" }, { value: "plans", label: "Kế hoạch cải tiến" },
        ]} />
        {kind !== "plans" && (
          <Card className="mb-5 p-4">
            {kind === "survey" && (
              <Field label="Khảo sát (học kỳ đang chọn)">
                <Select value={sel.survey} onChange={(e) => pick("survey", e.target.value)}>
                  <option value="">— Chọn khảo sát —</option>
                  {(surveys.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.classes.class_code} · {s.title}</option>)}
                </Select>
              </Field>
            )}
            {kind === "class" && (
              <Field label="Lớp">
                <Select value={sel.class} onChange={(e) => pick("class", e.target.value)}>
                  <option value="">— Chọn lớp —</option>
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.display_name}</option>)}
                </Select>
              </Field>
            )}
            {kind === "course" && (
              <Field label="Học phần">
                <Select value={sel.course} onChange={(e) => pick("course", e.target.value)}>
                  <option value="">— Chọn học phần —</option>
                  {courses.map((c) => <option key={c.id} value={c.id}>{c.code} – {c.name}</option>)}
                </Select>
              </Field>
            )}
          </Card>
        )}
      </div>
      {kind === "survey" && (sel.survey ? <SurveyReport id={sel.survey} /> : <EmptyState icon={<FileText className="size-8" />} title="Chọn một khảo sát để xem báo cáo" />)}
      {kind === "class" && (sel.class ? <ClassReport id={sel.class} /> : <EmptyState icon={<FileText className="size-8" />} title="Chọn một lớp" />)}
      {kind === "course" && (sel.course ? <CourseReport id={sel.course} /> : <EmptyState icon={<FileText className="size-8" />} title="Chọn một học phần" />)}
      {kind === "plans" && <PlansReport />}
    </>
  );
}

/* ---------- khung trang in ---------- */
function Sheet({ title, subtitle, actions, children }: { title: string; subtitle?: string; actions?: React.ReactNode; children: React.ReactNode }) {
  const { profile } = useAdmin();
  return (
    <>
      <div className="no-print mb-3 flex flex-wrap justify-end gap-2">{actions}</div>
      <article className="report-sheet mx-auto max-w-4xl rounded-3xl bg-white p-6 shadow-soft ring-1 ring-slate-200 sm:p-10 print:max-w-none print:rounded-none print:p-0 print:shadow-none print:ring-0">
        <header className="flex items-center gap-4 border-b-4 border-brand-900 pb-4">
          <ApagLogo className="size-14" />
          <div className="flex-1">
            <p className="text-xs font-bold uppercase tracking-wider text-accent-600">{vi.school}</p>
            <h1 className="text-xl font-extrabold text-brand-950">{title}</h1>
            {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
          </div>
          <div className="text-right text-xs text-muted">
            <p className="font-bold text-ink">{vi.appName}</p>
            <p>Ngày lập: {fmtDate(new Date())}</p>
          </div>
        </header>
        <div className="mt-6 space-y-6 text-sm">{children}</div>
        <footer className="mt-10 grid grid-cols-2 gap-6 border-t border-slate-200 pt-4 text-xs text-muted">
          <p>Số liệu tổng hợp ẩn danh; nhóm dưới ngưỡng tối thiểu không được hiển thị. Ý kiến đã được che thông tin cá nhân.</p>
          <div className="text-center">
            <p className="font-semibold text-ink">Giảng viên</p>
            <p className="mt-12 font-bold text-ink">{fullName(profile)}</p>
            {profile.unit && <p>{profile.unit}</p>}
          </div>
        </footer>
      </article>
    </>
  );
}
const fullName = (p: Profile) => [p.academic_title, p.full_name].filter(Boolean).join(" ");
const H2 = ({ children }: { children: React.ReactNode }) => <h2 className="print-avoid border-l-4 border-accent-600 pl-3 text-base font-extrabold text-brand-950">{children}</h2>;
const InfoGrid = ({ rows }: { rows: [string, React.ReactNode][] }) => (
  <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2 print:grid-cols-2">
    {rows.map(([k, v]) => <div key={k} className="flex gap-2"><dt className="w-32 shrink-0 text-muted">{k}</dt><dd className="font-semibold text-ink">{v ?? "—"}</dd></div>)}
  </dl>
);
const T = ({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) => (
  <table className="w-full border-collapse text-left text-[13px]">
    <thead><tr>{head.map((h) => <th key={h} className="border border-slate-300 bg-brand-900 px-2 py-1.5 font-bold text-white print:bg-brand-900">{h}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i} className="print-avoid odd:bg-slate-50">{r.map((c, j) => <td key={j} className="border border-slate-200 px-2 py-1.5 align-top">{c}</td>)}</tr>)}</tbody>
  </table>
);
function PrintBtn({ entity, id }: { entity: string; id?: string }) {
  return <Button icon={<Printer className="size-4" />} onClick={() => { logAction("export_pdf", entity, id); window.print(); }}>In / Lưu PDF</Button>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function usePlans(filter: { survey?: string; class?: string; course?: string }) {
  return useTable<(Plan & { improvement_actions: { status: string }[] })[]>(["plans-report", filter], () => {
    let q = supabase.from("improvement_plans").select("*, improvement_actions(status)").order("created_at");
    if (filter.survey && !UUID.test(filter.survey)) return q.eq("id", "00000000-0000-0000-0000-000000000000");
    if (filter.survey) q = q.or(`baseline_survey_id.eq.${filter.survey},followup_survey_id.eq.${filter.survey}`);
    if (filter.class) q = q.eq("class_id", filter.class);
    if (filter.course) q = q.eq("course_id", filter.course);
    return q;
  });
}
function PlansTable({ plans }: { plans: (Plan & { improvement_actions: { status: string }[] })[] }) {
  if (!plans.length) return <p className="text-muted">Chưa có kế hoạch cải tiến liên quan.</p>;
  return <T head={["Kế hoạch", "Vấn đề", "Hành động xong", "Trạng thái", "Hiệu quả"]} rows={plans.map((p) => [
    <b>{p.title}</b>, p.problem, `${p.improvement_actions.filter((a) => a.status === "done").length}/${p.improvement_actions.filter((a) => a.status !== "cancelled").length}`,
    vi.planStatus[p.status], p.effectiveness ? vi.effectiveness[p.effectiveness] : "—",
  ])} />;
}

/* ---------- 1. Báo cáo một khảo sát (FR-RP-02) ---------- */
function SurveyReport({ id }: { id: string }) {
  const { profile } = useAdmin();
  const st = useQuery({ queryKey: ["stats", id], queryFn: () => rpc<SurveyStats>("get_survey_stats", { p_survey: id }) });
  const open = useQuery({
    queryKey: ["open-report", id], enabled: !!st.data && !st.data.suppressed,
    queryFn: () => rpc<{ suppressed: boolean; items?: OpenItem[] }>("get_open_answers", { p_survey: id, p_question: null, p_search: null, p_tag: null, p_seed: "report", p_include_hidden: false }),
  });
  const plans = usePlans({ survey: id });
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [xl, setXl] = useState(false);
  if (st.isLoading) return <Spinner />;
  if (st.error) return <ErrorBox error={st.error} />;
  const d = st.data!;
  const s = d.survey;
  const items = open.data?.items ?? [];
  const toggle = (i: number) => setPicked((p) => { const n = new Set(p); if (n.has(i)) n.delete(i); else n.add(i); return n; });

  return (
    <Sheet title="Báo cáo kết quả khảo sát" subtitle={s.title}
      actions={<>
        <Button variant="outline" icon={<FileSpreadsheet className="size-4" />} loading={xl} onClick={async () => { setXl(true); try { await exportSurveyExcel(id, profile); } finally { setXl(false); } }}>Xuất Excel</Button>
        <PrintBtn entity="survey" id={id} />
      </>}>
      <InfoGrid rows={[
        ["Học phần", `${s.course_code} – ${s.course_name}`], ["Lớp", s.class_name], ["Loại phiếu", `${s.kind} – ${vi.kinds[s.kind]}`],
        ["Buổi", s.session_no ? `Buổi ${s.session_no} (${fmtDate(s.session_date)})` : "—"], ["Thời gian mở", `${fmtDateTime(s.opens_at)} – ${fmtDateTime(s.closes_at)}`],
        ["Phản hồi", `${s.response_count}${s.expected_size ? ` / ${s.expected_size} (${Math.round((s.response_count / s.expected_size) * 100)}%)` : ""}`],
      ]} />
      {d.suppressed ? <LockedBlock k={d.k} /> : (
        <>
          <H2>1. Kết quả chung</H2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 print:grid-cols-4">
            <Kpi label="Điểm TB chung" value={fmtNum(d.overall.mean)} />
            <Kpi label="Phản hồi hợp lệ" value={String(d.n)} />
            {criterionRows(d.questions).slice(0, 2).map((r) => <Kpi key={r.criterion} label={vi.criteria[r.criterion]} value={fmtNum(r.mean)} />)}
          </div>
          {d.questions.some((q) => q.type === "likert5") && (
            <div className="print-avoid"><LikertStack rows={d.questions.filter((q) => q.type === "likert5").map((q) => ({ name: q.text, dist: q.dist ?? {}, mean: q.mean, labels: q.likert_labels }))} /></div>
          )}
          <H2>2. Thống kê theo câu hỏi</H2>
          <T head={["#", "Câu hỏi", "Tiêu chí", "n", "TB", "ĐLC", "% đồng ý / lựa chọn"]} rows={d.questions.filter((q) => q.type !== "open_text").map((q, i) => [
            i + 1, q.grid ? `${q.help_text} → ${q.text}` : q.text, vi.criteria[q.criterion], q.answered, fmtNum(q.mean), fmtNum(q.sd),
            q.type === "likert5" ? fmtPct(q.agree_pct) : (q.options ?? []).map((o) => `${o.label}: ${q.choices?.[o.value] ?? 0}`).concat(q.allow_other ? [`Khác: ${q.choices?.["__other__"] ?? 0}`] : []).join("; "),
          ])} />
          <H2>3. Ý kiến tiêu biểu</H2>
          <p className="no-print text-xs text-muted">Đánh dấu các ý kiến muốn đưa vào bản in ({picked.size} đã chọn).</p>
          <ul className="space-y-2">
            {items.map((a) => (
              <li key={a.id} className={cn("rounded-xl border px-3 py-2", picked.has(a.id) ? "border-brand-300 bg-brand-50/50" : "no-print border-slate-200")}>
                <div className="no-print"><Checkbox checked={picked.has(a.id)} onChange={() => toggle(a.id)} label={<span className="text-sm">“{a.text}”</span>} /></div>
                <p className="hidden italic print:block">“{a.text}”</p>
                <p className="mt-0.5 text-xs text-muted">{a.question_text}</p>
              </li>
            ))}
            {!items.length && <p className="text-muted">Không có ý kiến mở.</p>}
          </ul>
          {picked.size === 0 && items.length > 0 && <p className="hidden text-muted print:block">(Không chọn ý kiến tiêu biểu.)</p>}
          <H2>4. Kế hoạch cải tiến liên quan</H2>
          <PlansTable plans={plans.data ?? []} />
        </>
      )}
    </Sheet>
  );
}
const Kpi = ({ label, value }: { label: string; value: string }) => (
  <div className="rounded-xl border border-slate-200 p-3 text-center"><p className="text-xs text-muted">{label}</p><p className="text-2xl font-extrabold text-brand-900">{value}</p></div>
);

/* ---------- 2. Báo cáo lớp ---------- */
function ClassReport({ id }: { id: string }) {
  const cls = useTable<{ id: string; display_name: string; class_code: string; expected_size: number | null; courses: { code: string; name: string }; semesters: { name: string } }>(
    ["class-report", id], () => supabase.from("classes").select("id,display_name,class_code,expected_size,courses(code,name),semesters(name)").eq("id", id).single());
  const trend = useQuery({ queryKey: ["trend", id, ""], queryFn: () => rpc<{ k: number; points: (TrendPoint & { survey_id: string; kind: string; date: string; n?: number })[] }>("get_class_trend", { p_class: id, p_kind: null }) });
  const plans = usePlans({ class: id });
  if (cls.isLoading || trend.isLoading) return <Spinner />;
  if (!cls.data) return <ErrorBox error={cls.error} />;
  const c = cls.data;
  const pts = trend.data?.points ?? [];
  const crits = [...new Set(pts.flatMap((p) => Object.keys(p.criteria ?? {})))];
  const excel = () => exportTables(`NhipLop_Lop_${c.class_code}.xlsx`, [
    { name: "Khảo sát của lớp", columns: [
      { header: "Khảo sát", key: "t", width: 50 }, { header: "Loại", key: "k", width: 8 }, { header: "Ngày", key: "d", width: 12 }, { header: "Số phản hồi", key: "n", width: 12 },
      { header: "Điểm TB", key: "m", width: 10 }, ...crits.map((k) => ({ header: vi.criteria[k] ?? k, key: k, width: 12 })),
    ], rows: pts.map((p) => ({ t: p.title, k: p.kind, d: fmtDate(p.date), n: p.suppressed ? "dưới ngưỡng" : p.n ?? "", m: p.suppressed ? "Chưa đủ dữ liệu" : p.mean ?? "",
      ...Object.fromEntries(crits.map((k) => [k, p.suppressed ? "" : p.criteria?.[k] ?? ""])) })) },
    { name: "Kế hoạch cải tiến", columns: planCols, rows: planRows(plans.data ?? []) },
  ], "class", id);
  return (
    <Sheet title="Báo cáo phản hồi theo lớp" subtitle={c.display_name}
      actions={<><Button variant="outline" icon={<FileSpreadsheet className="size-4" />} onClick={excel}>Xuất Excel</Button><PrintBtn entity="class" id={id} /></>}>
      <InfoGrid rows={[["Học phần", `${c.courses.code} – ${c.courses.name}`], ["Lớp", c.display_name], ["Học kỳ", c.semesters.name], ["Sĩ số", c.expected_size ?? "—"], ["Số khảo sát", pts.length]]} />
      <H2>1. Diễn biến điểm trung bình</H2>
      {pts.length ? <div className="print-avoid"><TrendChart points={pts} /></div> : <p className="text-muted">Chưa có khảo sát.</p>}
      <H2>2. Danh sách khảo sát</H2>
      <T head={["Khảo sát", "Loại", "Ngày", "Điểm TB", ...crits.map((k) => vi.criteria[k] ?? k)]} rows={pts.map((p) => [
        p.title, p.kind, fmtDate(p.date), p.suppressed ? "Chưa đủ dữ liệu" : fmtNum(p.mean ?? null), ...crits.map((k) => (p.suppressed ? "–" : fmtNum(p.criteria?.[k] ?? null))),
      ])} />
      <H2>3. Kế hoạch cải tiến</H2>
      <PlansTable plans={plans.data ?? []} />
    </Sheet>
  );
}

/* ---------- 3. Báo cáo học phần cuối kỳ (FR-RP-03) ---------- */
function CourseReport({ id }: { id: string }) {
  const { semesterId, semesters } = useAdmin();
  const course = useTable<{ id: string; code: string; name: string }>(["course", id], () => supabase.from("courses").select("id,code,name").eq("id", id).single());
  const classes = (useClasses(semesterId).data ?? []).filter((c) => c.course_id === id);
  const ids = classes.map((c) => c.id);
  const cmpAll = useQuery({ queryKey: ["compare", "classes", ids.join(","), null, null, ""], enabled: ids.length > 0, queryFn: () => rpc<{ groups: CompareGroup[] }>("get_compare", { p_scope: "classes", p_ids: ids, p_class: null, p_course: null, p_kind: null }) });
  const cmpC = useQuery({ queryKey: ["compare", "classes", ids.join(","), null, null, "C"], enabled: ids.length > 0, queryFn: () => rpc<{ groups: CompareGroup[] }>("get_compare", { p_scope: "classes", p_ids: ids, p_class: null, p_course: null, p_kind: "C" }) });
  const clo = useQuery({ queryKey: ["clo", ids.join(",")], enabled: ids.length > 0, queryFn: () => rpc<{ suppressed: boolean; k: number; n?: number; items?: { outcome_id: string; code: string; content: string; answered: number; mean: number }[] }>("get_clo_attainment", { p_classes: ids }) });
  const plans = usePlans({ course: id });
  const semName = semesters.find((s) => s.id === semesterId)?.name ?? "";
  const crits = useMemo(() => [...new Set((cmpC.data?.groups ?? []).flatMap((g) => Object.keys(g.criteria ?? {})))], [cmpC.data]);
  if (course.isLoading) return <Spinner />;
  const c = course.data!;
  const excel = () => exportTables(`NhipLop_HocPhan_${c.code}_${semName}.xlsx`, [
    { name: "So sánh lớp (phiếu C)", columns: [{ header: "Lớp", key: "l", width: 36 }, { header: "Số phản hồi", key: "n", width: 12 }, { header: "Điểm TB", key: "m", width: 10 }, ...crits.map((k) => ({ header: vi.criteria[k] ?? k, key: k, width: 12 }))],
      rows: (cmpC.data?.groups ?? []).map((g) => ({ l: g.label, n: g.suppressed ? "dưới ngưỡng" : g.n, m: g.suppressed ? "Chưa đủ dữ liệu" : g.mean ?? "", ...Object.fromEntries(crits.map((k) => [k, g.suppressed ? "" : g.criteria?.[k] ?? ""])) })) },
    { name: "Mức đạt CLO", columns: [{ header: "CLO", key: "c", width: 10 }, { header: "Nội dung", key: "t", width: 70 }, { header: "Số trả lời", key: "n", width: 12 }, { header: "Điểm TB", key: "m", width: 10 }],
      rows: clo.data?.suppressed ? [{ c: "", t: "Chưa đủ dữ liệu", n: "", m: "" }] : (clo.data?.items ?? []).map((i) => ({ c: i.code, t: i.content, n: i.answered, m: i.mean })) },
    { name: "Kế hoạch cải tiến", columns: planCols, rows: planRows(plans.data ?? []) },
  ], "course", id);
  return (
    <Sheet title="Báo cáo tổng hợp học phần cuối kỳ" subtitle={`${c.code} – ${c.name} · ${semName}`}
      actions={<><Button variant="outline" icon={<FileSpreadsheet className="size-4" />} onClick={excel}>Xuất Excel</Button><PrintBtn entity="course" id={id} /></>}>
      <InfoGrid rows={[["Học phần", `${c.code} – ${c.name}`], ["Học kỳ", semName], ["Số lớp", classes.length], ["Các lớp", classes.map((k) => k.class_code).join(", ") || "—"]]} />
      {!ids.length ? <p className="text-muted">Học kỳ đang chọn chưa có lớp của học phần này.</p> : (
        <>
          <H2>1. Đánh giá cuối học phần (phiếu C) theo lớp</H2>
          {cmpC.isLoading ? <Spinner /> : <div className="print-avoid"><CompareBars groups={cmpC.data?.groups ?? []} /></div>}
          {crits.length > 0 && <T head={["Lớp", "Điểm TB", ...crits.map((k) => vi.criteria[k] ?? k)]} rows={(cmpC.data?.groups ?? []).map((g) => [g.label, g.suppressed ? "Chưa đủ dữ liệu" : fmtNum(g.mean ?? null), ...crits.map((k) => g.suppressed ? "–" : fmtNum(g.criteria?.[k] ?? null))])} />}
          <H2>2. Mức đạt chuẩn đầu ra (CLO)</H2>
          {clo.isLoading ? <Spinner /> : clo.data?.suppressed ? <LockedBlock k={clo.data.k} /> : !clo.data?.items?.length ? <p className="text-muted">Chưa có dữ liệu CLO.</p> :
            <T head={["CLO", "Nội dung", "Số trả lời", "Điểm TB"]} rows={clo.data.items.map((i) => [<b>{i.code}</b>, i.content, i.answered, <b>{fmtNum(i.mean)}</b>])} />}
          <H2>3. Toàn bộ phản hồi trong kỳ (mọi loại phiếu)</H2>
          {cmpAll.isLoading ? <Spinner /> : <T head={["Lớp", "Số khảo sát", "Số phản hồi", "Điểm TB"]} rows={(cmpAll.data?.groups ?? []).map((g) => [g.label, (g as CompareGroup & { surveys?: number }).surveys ?? "", g.suppressed ? "dưới ngưỡng" : g.n ?? "", g.suppressed ? "Chưa đủ dữ liệu" : fmtNum(g.mean ?? null)])} />}
          <H2>4. Kế hoạch cải tiến của học phần</H2>
          <PlansTable plans={plans.data ?? []} />
        </>
      )}
    </Sheet>
  );
}

/* ---------- 4. Danh sách kế hoạch cải tiến ---------- */
const planCols = [
  { header: "Kế hoạch", key: "t", width: 40 }, { header: "Vấn đề", key: "p", width: 50 }, { header: "Mục tiêu", key: "g", width: 40 },
  { header: "Tiêu chí", key: "c", width: 14 }, { header: "Điểm mốc", key: "b", width: 10 }, { header: "Mục tiêu điểm", key: "ts", width: 12 },
  { header: "Hạn", key: "d", width: 12 }, { header: "Hành động xong", key: "a", width: 14 }, { header: "Trạng thái", key: "s", width: 16 },
  { header: "Hiệu quả", key: "e", width: 18 }, { header: "Kết luận", key: "k", width: 50 },
];
const planRows = (plans: (Plan & { improvement_actions: { status: string }[] })[]) => plans.map((p) => ({
  t: p.title, p: p.problem, g: p.goal ?? "", c: p.criterion ? vi.criteria[p.criterion] : "", b: p.baseline_score ?? "", ts: p.target_score ?? "", d: fmtDate(p.due_date),
  a: `${p.improvement_actions.filter((x) => x.status === "done").length}/${p.improvement_actions.filter((x) => x.status !== "cancelled").length}`,
  s: vi.planStatus[p.status], e: p.effectiveness ? vi.effectiveness[p.effectiveness] : "", k: p.conclusion ?? "",
}));

function PlansReport() {
  const plans = usePlans({});
  if (plans.isLoading) return <Spinner />;
  const list = plans.data ?? [];
  return (
    <Sheet title="Tổng hợp kế hoạch cải tiến" subtitle={`${list.length} kế hoạch`}
      actions={<><Button variant="outline" icon={<FileSpreadsheet className="size-4" />} onClick={() => exportTables("NhipLop_KeHoachCaiTien.xlsx", [{ name: "Kế hoạch cải tiến", columns: planCols, rows: planRows(list) }], "improvement_plan")}>Xuất Excel</Button><PrintBtn entity="improvement_plan" /></>}>
      <div className="flex flex-wrap gap-2">
        {Object.entries(vi.planStatus).map(([k, v]) => <Badge key={k} tone="brand">{v}: {list.filter((p) => p.status === k).length}</Badge>)}
      </div>
      <PlansTable plans={list} />
    </Sheet>
  );
}
