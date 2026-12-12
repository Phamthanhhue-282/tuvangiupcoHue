import { useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Pencil, Plus, Trash2, Upload, Link2, StickyNote, FileText, MessageSquareQuote, ClipboardList, Check, ExternalLink } from "lucide-react";
import { Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, Field, Input, Modal, PageHeader, Select, Spinner, Textarea } from "@/components/ui";
import { CompareBars } from "@/components/charts";
import { supabase, rpc, logAction } from "@/lib/supabase";
import { fmtDate, fmtNum, todayISO } from "@/lib/format";
import { vi } from "@/i18n/vi";
import { useAdmin } from "../context";
import { run, useAction, useTable, type Action, type Evidence, type Plan, type Survey } from "../data";
import type { OpenItem } from "../stats";
import { PlanForm, PlanStatusBadge } from "./Improvements";

type PlanFull = Plan & { courses: { code: string; name: string } | null; classes: { display_name: string } | null; chapters: { chapter_no: number; title: string } | null };
type Side = { suppressed: boolean; survey_id: string; title: string; n?: number; mean?: number | null; criteria?: Record<string, number> } | null;

const MAX_FILE = 10 * 1024 * 1024;

export default function ImprovementDetail() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const plan = useTable<PlanFull>(["plan", id], () => supabase.from("improvement_plans").select("*, courses(code,name), classes(display_name), chapters(chapter_no,title)").eq("id", id).single());
  const [edit, setEdit] = useState(false);
  const [del, setDel] = useState(false);
  const remove = useAction(async () => {
    const files = (await run(supabase.from("improvement_evidence").select("file_path").eq("plan_id", id).not("file_path", "is", null))) as { file_path: string }[];
    if (files.length) await supabase.storage.from("evidence").remove(files.map((f) => f.file_path));
    await run(supabase.from("improvement_plans").delete().eq("id", id));
    logAction("delete_plan", "improvement_plan", id);
  }, { success: vi.deleted, invalidate: [["plans"]], onSuccess: () => nav("/app/improvements") });

  if (plan.isLoading) return <Spinner />;
  const p = plan.data;
  if (!p) return <EmptyState title="Không tìm thấy kế hoạch" />;
  return (
    <>
      <PageHeader
        back={<Link to="/app/improvements" className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><ArrowLeft className="size-4" /> Kế hoạch cải tiến</Link>}
        title={<span className="inline-flex flex-wrap items-center gap-3">{p.title} <PlanStatusBadge s={p.status} /></span>}
        subtitle={`${p.courses?.code} – ${p.courses?.name}${p.classes ? ` · ${p.classes.display_name}` : ""}${p.chapters ? ` · Chương ${p.chapters.chapter_no}: ${p.chapters.title}` : ""}`}
        actions={<>
          <Button variant="outline" size="sm" icon={<Pencil className="size-4" />} onClick={() => setEdit(true)}>Sửa</Button>
          <Button variant="danger" size="sm" icon={<Trash2 className="size-4" />} onClick={() => setDel(true)}>Xóa</Button>
        </>} />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card className="p-5">
            <dl className="grid gap-4 sm:grid-cols-2">
              <Info label="Vấn đề quan sát được" wide>{p.problem}</Info>
              <Info label="Nguyên nhân">{p.root_cause}</Info>
              <Info label="Mục tiêu">{p.goal}</Info>
              <Info label="Tiêu chí đo">{p.criterion ? vi.criteria[p.criterion] : "Điểm TB chung"}{(p.baseline_score || p.target_score) && <> · {fmtNum(p.baseline_score)} → <b>{fmtNum(p.target_score)}</b></>}</Info>
              <Info label="Thời hạn">{fmtDate(p.due_date)}</Info>
            </dl>
          </Card>
          <ActionsCard planId={id} />
          <EvaluateCard plan={p} />
        </div>
        <EvidenceCard plan={p} />
      </div>
      {edit && <PlanForm plan={p} onClose={() => { setEdit(false); plan.refetch(); }} />}
      <ConfirmDialog open={del} danger title="Xóa kế hoạch?" confirmLabel="Xóa kế hoạch" loading={remove.isPending}
        message="Mọi hành động, minh chứng và file đính kèm của kế hoạch sẽ bị xóa. Thao tác này không thể hoàn tác."
        onConfirm={() => remove.mutate()} onClose={() => setDel(false)} />
    </>
  );
}

function Info({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : ""}>
      <dt className="text-xs font-bold uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-1 whitespace-pre-line text-sm text-ink">{children || <span className="text-muted">—</span>}</dd>
    </div>
  );
}

const actTone: Record<string, "slate" | "sky" | "green" | "red"> = { todo: "slate", doing: "sky", done: "green", cancelled: "red" };

/** Hành động (FR-IM-02) */
function ActionsCard({ planId }: { planId: string }) {
  const key = ["actions", planId];
  const acts = useTable<Action[]>(key, () => supabase.from("improvement_actions").select("*").eq("plan_id", planId).order("sort_order").order("created_at"));
  const [form, setForm] = useState<Partial<Action> | null>(null);
  const [del, setDel] = useState<Action | null>(null);
  const list = acts.data ?? [];
  const inv = [key, ["plans"], ["dashboard"]];

  const save = useAction(async () => {
    if (!form?.description?.trim()) throw new Error("Vui lòng nhập mô tả hành động.");
    const status = form.status ?? "todo";
    const row = {
      description: form.description.trim(), due_date: form.due_date || null, status, result_note: form.result_note?.trim() || null,
      done_at: status === "done" ? form.done_at || todayISO() : null,
    };
    if (form.id) await run(supabase.from("improvement_actions").update(row).eq("id", form.id));
    else await run(supabase.from("improvement_actions").insert({ ...row, plan_id: planId, sort_order: list.length + 1 }));
  }, { success: vi.saved, invalidate: inv, onSuccess: () => setForm(null) });
  const quick = useAction(async ({ a, status }: { a: Action; status: string }) => {
    await run(supabase.from("improvement_actions").update({ status, done_at: status === "done" ? todayISO() : null }).eq("id", a.id));
  }, { invalidate: inv });
  const remove = useAction(async (a: Action) => { await run(supabase.from("improvement_actions").delete().eq("id", a.id)); },
    { success: vi.deleted, invalidate: inv, onSuccess: () => setDel(null) });
  const today = todayISO();

  return (
    <Card>
      <CardHeader title="Hành động" subtitle="Các việc cụ thể để giải quyết vấn đề"
        actions={<Button size="sm" icon={<Plus className="size-4" />} onClick={() => setForm({ status: "todo" })}>Thêm</Button>} />
      {acts.isLoading ? <Spinner /> : list.length === 0 ? <p className="px-5 pb-5 text-sm text-muted">Chưa có hành động nào.</p> : (
        <ul className="divide-y divide-slate-100">
          {list.map((a) => {
            const overdue = a.status !== "done" && a.status !== "cancelled" && a.due_date && a.due_date < today;
            return (
              <li key={a.id} className="flex flex-wrap items-start gap-3 px-5 py-3">
                <button aria-label={a.status === "done" ? "Đánh dấu chưa xong" : "Đánh dấu hoàn thành"}
                  onClick={() => quick.mutate({ a, status: a.status === "done" ? "todo" : "done" })}
                  className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border-2 ${a.status === "done" ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-300 hover:border-brand-500"}`}>
                  {a.status === "done" && <Check className="size-3.5" />}
                </button>
                <div className="min-w-0 flex-1">
                  <p className={`text-sm font-medium ${a.status === "done" ? "text-muted line-through" : a.status === "cancelled" ? "text-muted" : "text-ink"}`}>{a.description}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                    <Badge tone={actTone[a.status]}>{vi.actionStatus[a.status]}</Badge>
                    {a.due_date && <span className={overdue ? "font-semibold text-accent-600" : ""}>Hạn {fmtDate(a.due_date)}{overdue ? " (quá hạn)" : ""}</span>}
                    {a.done_at && <span>Xong {fmtDate(a.done_at)}</span>}
                  </div>
                  {a.result_note && <p className="mt-1 text-xs text-body">Kết quả: {a.result_note}</p>}
                </div>
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" aria-label="Sửa" onClick={() => setForm(a)}><Pencil className="size-4" /></Button>
                  <Button size="sm" variant="ghost" aria-label="Xóa" onClick={() => setDel(a)}><Trash2 className="size-4" /></Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {form && (
        <Modal open onClose={() => setForm(null)} title={form.id ? "Sửa hành động" : "Thêm hành động"}
          footer={<><Button variant="ghost" onClick={() => setForm(null)}>Hủy</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Lưu</Button></>}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Mô tả" required className="sm:col-span-2"><Textarea rows={2} value={form.description ?? ""} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="VD: Bổ sung 2 tình huống thực tế về soạn thảo công văn" /></Field>
            <Field label="Hạn"><Input type="date" value={form.due_date ?? ""} onChange={(e) => setForm({ ...form, due_date: e.target.value })} /></Field>
            <Field label="Trạng thái">
              <Select value={form.status ?? "todo"} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                {Object.entries(vi.actionStatus).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            {form.status === "done" && <Field label="Ngày hoàn thành"><Input type="date" value={form.done_at ?? todayISO()} onChange={(e) => setForm({ ...form, done_at: e.target.value })} /></Field>}
            <Field label="Ghi chú kết quả" className="sm:col-span-2"><Textarea rows={2} value={form.result_note ?? ""} onChange={(e) => setForm({ ...form, result_note: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
      <ConfirmDialog open={!!del} danger title="Xóa hành động?" message={vi.confirmDelete} confirmLabel="Xóa" loading={remove.isPending}
        onConfirm={() => del && remove.mutate(del)} onClose={() => setDel(null)} />
    </Card>
  );
}

const evIcon: Record<string, React.ReactNode> = {
  survey: <ClipboardList className="size-4" />, answer: <MessageSquareQuote className="size-4" />, file: <FileText className="size-4" />,
  link: <Link2 className="size-4" />, note: <StickyNote className="size-4" />,
};

/** Minh chứng (FR-IM-03) */
function EvidenceCard({ plan }: { plan: Plan }) {
  const { profile } = useAdmin();
  const key = ["evidence", plan.id];
  const ev = useTable<(Evidence & { surveys: { title: string } | null })[]>(key, () => supabase.from("improvement_evidence").select("*, surveys(title)").eq("plan_id", plan.id).order("created_at"));
  const list = ev.data ?? [];
  // nội dung ý kiến nguồn: đọc qua hàm thống kê (tôn trọng k), không sao chép vào bảng minh chứng
  const answerSurveys = [...new Set(list.filter((e) => e.kind === "answer" && e.survey_id).map((e) => e.survey_id!))];
  const answers = useQuery({
    queryKey: ["evidence-answers", answerSurveys.join(",")], enabled: answerSurveys.length > 0,
    queryFn: async () => {
      const m = new Map<number, string>();
      for (const sid of answerSurveys) {
        const r = await rpc<{ items?: OpenItem[] }>("get_open_answers", { p_survey: sid, p_question: null, p_search: null, p_tag: null, p_seed: "evidence", p_include_hidden: true });
        (r.items ?? []).forEach((a) => m.set(a.id, a.text));
      }
      return m;
    },
  });
  const [mode, setMode] = useState<null | "survey" | "link" | "note">(null);
  const [val, setVal] = useState({ survey_id: "", url: "", note: "" });
  const fileRef = useRef<HTMLInputElement>(null);
  const surveys = useTable<Survey[]>(["surveys-for-plan", plan.course_id, plan.class_id], () => {
    let q = supabase.from("surveys").select("id,title,status,class_id,classes!inner(course_id)").neq("status", "draft").eq("classes.course_id", plan.course_id).order("created_at", { ascending: false });
    if (plan.class_id) q = q.eq("class_id", plan.class_id);
    return q;
  });

  const add = useAction(async () => {
    const row: Record<string, unknown> = { plan_id: plan.id, kind: mode, note: val.note.trim() || null };
    if (mode === "survey") { if (!val.survey_id) throw new Error("Chọn một khảo sát."); row.survey_id = val.survey_id; }
    if (mode === "link") {
      let u: URL;
      try { u = new URL(val.url.trim()); } catch { throw new Error("Đường dẫn không hợp lệ."); }
      if (!/^https?:$/.test(u.protocol)) throw new Error("Chỉ chấp nhận đường dẫn http/https.");
      row.url = u.toString();
    }
    if (mode === "note" && !val.note.trim()) throw new Error("Vui lòng nhập ghi chú.");
    await run(supabase.from("improvement_evidence").insert(row));
  }, { success: vi.saved, invalidate: [key, ["plans"]], onSuccess: () => { setMode(null); setVal({ survey_id: "", url: "", note: "" }); } });

  const upload = useAction(async (file: File) => {
    if (file.size > MAX_FILE) throw new Error("File tối đa 10 MB.");
    const safe = file.name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").replace(/[^\w.-]+/g, "_").slice(-80);
    const path = `${profile.id}/${plan.id}/${Date.now()}-${safe}`;
    const { error } = await supabase.storage.from("evidence").upload(path, file, { upsert: false, contentType: file.type || undefined });
    if (error) throw new Error("Không tải lên được: " + error.message);
    await run(supabase.from("improvement_evidence").insert({ plan_id: plan.id, kind: "file", file_path: path, note: file.name }));
  }, { success: "Đã tải file lên", invalidate: [key, ["plans"]] });

  const remove = useAction(async (e: Evidence) => {
    if (e.file_path) await supabase.storage.from("evidence").remove([e.file_path]);
    await run(supabase.from("improvement_evidence").delete().eq("id", e.id));
  }, { success: vi.deleted, invalidate: [key, ["plans"]] });

  const openFile = async (path: string) => {
    const { data, error } = await supabase.storage.from("evidence").createSignedUrl(path, 300);
    if (error || !data) return toast.error("Không mở được file: " + (error?.message ?? ""));
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };

  return (
    <Card className="h-fit">
      <CardHeader title="Minh chứng" subtitle="Khảo sát, ý kiến, file, đường dẫn, ghi chú" />
      <div className="flex flex-wrap gap-2 px-5 pb-3">
        <Button size="sm" variant="soft" icon={<ClipboardList className="size-4" />} onClick={() => setMode("survey")}>Khảo sát</Button>
        <Button size="sm" variant="soft" icon={<Upload className="size-4" />} loading={upload.isPending} onClick={() => fileRef.current?.click()}>File</Button>
        <Button size="sm" variant="soft" icon={<Link2 className="size-4" />} onClick={() => setMode("link")}>Đường dẫn</Button>
        <Button size="sm" variant="soft" icon={<StickyNote className="size-4" />} onClick={() => setMode("note")}>Ghi chú</Button>
        <input ref={fileRef} type="file" hidden accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.png,.jpg,.jpeg,.webp,.txt"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) upload.mutate(f); e.target.value = ""; }} />
      </div>
      {ev.isLoading ? <Spinner /> : list.length === 0 ? <p className="px-5 pb-5 text-sm text-muted">Chưa có minh chứng.</p> : (
        <ul className="divide-y divide-slate-100 border-t border-slate-100">
          {list.map((e) => (
            <li key={e.id} className="flex items-start gap-3 px-5 py-3 text-sm">
              <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">{evIcon[e.kind]}</span>
              <div className="min-w-0 flex-1">
                {e.kind === "survey" && e.survey_id && <Link className="font-semibold text-brand-800 hover:underline" to={`/app/surveys/${e.survey_id}/results`}>{e.surveys?.title ?? "Khảo sát"}</Link>}
                {e.kind === "answer" && (
                  <p className="italic text-ink">“{(e.answer_id != null && answers.data?.get(e.answer_id)) || "Ý kiến không còn hiển thị (đã xóa hoặc dưới ngưỡng ẩn danh)."}”</p>
                )}
                {e.kind === "file" && e.file_path && <button className="inline-flex items-center gap-1 font-semibold text-brand-800 hover:underline" onClick={() => openFile(e.file_path!)}>{e.note ?? "File"} <ExternalLink className="size-3.5" /></button>}
                {e.kind === "link" && e.url && <a className="inline-flex items-center gap-1 break-all font-semibold text-brand-800 hover:underline" href={e.url} target="_blank" rel="noopener noreferrer">{e.url} <ExternalLink className="size-3.5 shrink-0" /></a>}
                {e.note && e.kind !== "file" && <p className="mt-0.5 text-muted">{e.note}</p>}
                {e.kind === "answer" && e.surveys && <p className="text-xs text-muted">Từ: {e.surveys.title}</p>}
                <p className="text-xs text-muted">{fmtDate(e.created_at)}</p>
              </div>
              <Button size="sm" variant="ghost" aria-label="Xóa minh chứng" onClick={() => remove.mutate(e)}><Trash2 className="size-4" /></Button>
            </li>
          ))}
        </ul>
      )}
      {mode && (
        <Modal open onClose={() => setMode(null)} title={{ survey: "Gắn khảo sát", link: "Thêm đường dẫn", note: "Thêm ghi chú" }[mode]}
          footer={<><Button variant="ghost" onClick={() => setMode(null)}>Hủy</Button><Button loading={add.isPending} onClick={() => add.mutate()}>Lưu</Button></>}>
          <div className="space-y-4">
            {mode === "survey" && (
              <Field label="Khảo sát" required>
                <Select value={val.survey_id} onChange={(e) => setVal({ ...val, survey_id: e.target.value })}>
                  <option value="">— Chọn —</option>
                  {(surveys.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
                </Select>
              </Field>
            )}
            {mode === "link" && <Field label="Đường dẫn" required><Input type="url" placeholder="https://…" value={val.url} onChange={(e) => setVal({ ...val, url: e.target.value })} /></Field>}
            <Field label="Ghi chú" required={mode === "note"}><Textarea rows={3} value={val.note} onChange={(e) => setVal({ ...val, note: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </Card>
  );
}

/** Đánh giá hiệu quả trước/sau (FR-IM-04) */
function EvaluateCard({ plan }: { plan: Plan }) {
  const ba = useQuery({
    queryKey: ["before-after", plan.id, plan.baseline_survey_id, plan.followup_survey_id],
    queryFn: () => rpc<{ k: number; criterion: string | null; before: Side; after: Side }>("get_before_after", { p_plan: plan.id }),
  });
  const surveys = useTable<Survey[]>(["surveys-for-plan", plan.course_id, plan.class_id], () => {
    let q = supabase.from("surveys").select("id,title,status,class_id,classes!inner(course_id)").neq("status", "draft").eq("classes.course_id", plan.course_id).order("created_at", { ascending: false });
    if (plan.class_id) q = q.eq("class_id", plan.class_id);
    return q;
  });
  const [f, setF] = useState({ followup: plan.followup_survey_id ?? "", effectiveness: plan.effectiveness ?? "", conclusion: plan.conclusion ?? "" });
  const save = useAction(async (close: boolean) => {
    if (close && !f.effectiveness) throw new Error("Chọn kết luận hiệu quả trước khi khép lại kế hoạch.");
    await run(supabase.from("improvement_plans").update({
      followup_survey_id: f.followup || null, effectiveness: f.effectiveness || null, conclusion: f.conclusion.trim() || null,
      ...(close ? { status: "closed" } : f.followup && plan.status !== "closed" ? { status: "evaluating" } : {}),
    }).eq("id", plan.id));
  }, { success: vi.saved, invalidate: [["plan", plan.id], ["plans"], ["before-after", plan.id]] });

  const d = ba.data;
  const groups = [d?.before, d?.after].map((s, i) => s ? {
    id: String(i), label: `${i ? "Sau" : "Trước"}: ${s.title}`.slice(0, 60), suppressed: s.suppressed, mean: s.mean, n: s.n, criteria: s.criteria,
  } : null).filter(Boolean) as Parameters<typeof CompareBars>[0]["groups"];
  const val = (s: Side) => (!s || s.suppressed ? null : plan.criterion ? s.criteria?.[plan.criterion] ?? null : s.mean ?? null);
  const b = val(d?.before ?? null), a = val(d?.after ?? null);

  return (
    <Card>
      <CardHeader title="Đánh giá hiệu quả" subtitle="So sánh khảo sát trước và sau khi thực hiện" />
      <div className="space-y-4 px-5 pb-5">
        {!plan.baseline_survey_id && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">Chưa chọn khảo sát “trước”. Bấm “Sửa” ở đầu trang để chọn khảo sát làm mốc.</p>}
        <Field label="Khảo sát “sau”">
          <Select value={f.followup} onChange={(e) => setF({ ...f, followup: e.target.value })}>
            <option value="">— Chọn khảo sát sau khi cải tiến —</option>
            {(surveys.data ?? []).filter((s) => s.id !== plan.baseline_survey_id).map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
          </Select>
        </Field>
        {ba.isLoading ? <Spinner /> : groups.length > 0 && (
          <>
            <CompareBars groups={groups} criterion={plan.criterion} />
            {b != null && a != null && (
              <p className="text-sm">
                {plan.criterion ? vi.criteria[plan.criterion] : "Điểm TB chung"}: <b>{fmtNum(b)}</b> → <b>{fmtNum(a)}</b>{" "}
                <span className={a - b >= 0 ? "font-semibold text-emerald-700" : "font-semibold text-accent-600"}>({a - b >= 0 ? "+" : ""}{fmtNum(a - b)})</span>
                {plan.target_score != null && <> · Mục tiêu {fmtNum(plan.target_score)}: {a >= Number(plan.target_score) ? "đã đạt" : "chưa đạt"}</>}
              </p>
            )}
          </>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Kết luận">
            <Select value={f.effectiveness} onChange={(e) => setF({ ...f, effectiveness: e.target.value })}>
              <option value="">— Chưa kết luận —</option>
              {Object.entries(vi.effectiveness).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          <Field label="Nhận xét" className="sm:col-span-2"><Textarea rows={3} value={f.conclusion} onChange={(e) => setF({ ...f, conclusion: e.target.value })} placeholder="Điều gì hiệu quả, điều gì cần điều chỉnh tiếp…" /></Field>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" loading={save.isPending} onClick={() => save.mutate(false)}>Lưu đánh giá</Button>
          {plan.status !== "closed" && <Button variant="accent" loading={save.isPending} onClick={() => save.mutate(true)}>Khép lại kế hoạch</Button>}
        </div>
      </div>
    </Card>
  );
}
