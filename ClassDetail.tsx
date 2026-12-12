import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Pencil, Plus, Trash2, ClipboardPlus, CalendarDays } from "lucide-react";
import { Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, Field, Input, Modal, PageHeader, Select, Spinner, Tabs, Table, Td, Textarea, Th, statusTone } from "@/components/ui";
import { CompareBars, TrendChart, type CompareGroup, type TrendPoint } from "@/components/charts";
import { supabase, rpc } from "@/lib/supabase";
import { fmtDate, todayISO } from "@/lib/format";
import { vi } from "@/i18n/vi";
import { run, useAction, useTable, type Chapter, type ClassRow, type Plan, type Session, type Survey, type Topic } from "../data";
import { ClassForm } from "./Classes";
import { SurveyTable } from "./Surveys";

export default function ClassDetail() {
  const { id = "" } = useParams();
  const [tab, setTab] = useState<"sessions" | "surveys" | "stats" | "plans">("sessions");
  const cls = useTable<ClassRow & { courses: { id: string; code: string; name: string } }>(["class", id], () => supabase.from("classes").select("*, courses(id,code,name)").eq("id", id).single());
  const [edit, setEdit] = useState(false);
  if (cls.isLoading) return <Spinner />;
  const k = cls.data;
  if (!k) return <EmptyState title="Không tìm thấy lớp" />;
  return (
    <>
      <PageHeader
        back={<Link to="/app/classes" className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><ArrowLeft className="size-4" /> Lớp & học kỳ</Link>}
        title={k.display_name}
        subtitle={`${k.courses.code} – ${k.courses.name}${k.expected_size ? ` · Sĩ số ${k.expected_size}` : ""}${k.room ? ` · Phòng ${k.room}` : ""}`}
        actions={<Button variant="outline" size="sm" icon={<Pencil className="size-4" />} onClick={() => setEdit(true)}>Sửa lớp</Button>} />
      <Tabs value={tab} onChange={setTab} items={[
        { value: "sessions", label: "Buổi học" }, { value: "surveys", label: "Khảo sát" }, { value: "stats", label: "Thống kê" }, { value: "plans", label: "Cải tiến" },
      ]} />
      {tab === "sessions" && <SessionsTab cls={k} />}
      {tab === "surveys" && <SurveysTab classId={id} />}
      {tab === "stats" && <StatsTab cls={k} />}
      {tab === "plans" && <PlansTab classId={id} />}
      {edit && <ClassForm cls={k} onClose={() => { setEdit(false); cls.refetch(); }} />}
    </>
  );
}

function SessionsTab({ cls }: { cls: ClassRow & { courses: { id: string } } }) {
  const key = ["sessions", cls.id];
  const sessions = useTable<Session[]>(key, () => supabase.from("class_sessions").select("*").eq("class_id", cls.id).order("session_no"));
  const surveys = useTable<Survey[]>(["surveys", "class", cls.id], () => supabase.from("surveys").select("*").eq("class_id", cls.id));
  const chapters = useTable<(Chapter & { topics: Topic[] })[]>(["chapters", cls.course_id], () => supabase.from("chapters").select("*, topics(*)").eq("course_id", cls.course_id).order("chapter_no"));
  const [form, setForm] = useState<Partial<Session> | null>(null);
  const [del, setDel] = useState<Session | null>(null);
  const nav = useNavigate();
  const list = sessions.data ?? [];

  const save = useAction(async () => {
    if (!form?.session_no || !form.session_date) throw new Error("Vui lòng nhập buổi số và ngày.");
    if (form.period_start && form.period_end && form.period_end < form.period_start) throw new Error("Tiết kết thúc phải sau tiết bắt đầu.");
    const row = {
      session_no: Number(form.session_no), session_date: form.session_date, period_start: form.period_start || null, period_end: form.period_end || null,
      chapter_id: form.chapter_id || null, topic_id: form.topic_id || null, content: form.content?.trim() || null, format: form.format || null,
      teaching_note: form.teaching_note?.trim() || null,
    };
    if (form.id) await run(supabase.from("class_sessions").update(row).eq("id", form.id));
    else await run(supabase.from("class_sessions").insert({ ...row, class_id: cls.id }));
  }, { success: "Đã lưu buổi học", invalidate: [key], onSuccess: () => setForm(null) });
  const remove = useAction(async (s: Session) => { await run(supabase.from("class_sessions").delete().eq("id", s.id)); }, { success: "Đã xóa buổi học", invalidate: [key], onSuccess: () => setDel(null) });
  const createA = useAction((s: Session) => rpc<string>("create_survey_from_template", { p_template: null, p_class: cls.id, p_kind: "A", p_session: s.id, p_chapter: null, p_topic: null }),
    { success: "Đã tạo phiếu sau tiết học (nháp)", invalidate: [["surveys"]], onSuccess: (sid) => nav(`/app/surveys/${sid}`) });

  const topics = chapters.data?.find((c) => c.id === form?.chapter_id)?.topics ?? [];

  return (
    <Card>
      <CardHeader title="Buổi học" subtitle="Từ mỗi buổi học có thể tạo nhanh phiếu sau tiết học (mẫu A)."
        actions={<Button size="sm" icon={<Plus className="size-4" />} onClick={() => setForm({ session_no: (list.at(-1)?.session_no ?? 0) + 1, session_date: todayISO(), format: "mixed" })}>Thêm buổi</Button>} />
      {sessions.isLoading ? <Spinner /> : list.length === 0 ? <EmptyState icon={<CalendarDays />} title="Chưa có buổi học" /> : (
        <Table>
          <thead><tr><Th>Buổi</Th><Th>Ngày</Th><Th>Chương / nội dung</Th><Th>Hình thức</Th><Th>Phiếu A</Th><Th></Th></tr></thead>
          <tbody>
            {list.map((s) => {
              const ch = chapters.data?.find((c) => c.id === s.chapter_id);
              const sv = surveys.data?.filter((x) => x.session_id === s.id && x.kind === "A") ?? [];
              return (
                <tr key={s.id} className="hover:bg-slate-50">
                  <Td className="font-bold">{s.session_no}</Td>
                  <Td>{fmtDate(s.session_date)}{s.period_start ? <div className="text-xs text-muted">Tiết {s.period_start}–{s.period_end ?? "?"}</div> : null}</Td>
                  <Td>{ch ? <div className="text-xs font-semibold text-brand-700">Chương {ch.chapter_no}: {ch.title}</div> : null}<div>{s.content}</div></Td>
                  <Td>{s.format ? vi.formats[s.format] : ""}</Td>
                  <Td>
                    {sv.length > 0 ? sv.map((x) => (
                      <Link key={x.id} to={x.status === "draft" ? `/app/surveys/${x.id}` : `/app/surveys/${x.id}/results`}><Badge tone={statusTone[x.status]}>{vi.surveyStatus[x.status]} · {x.response_count} PH</Badge></Link>
                    )) : <Button size="sm" variant="soft" icon={<ClipboardPlus className="size-4" />} loading={createA.isPending && createA.variables?.id === s.id} onClick={() => createA.mutate(s)}>Tạo phiếu</Button>}
                  </Td>
                  <Td className="whitespace-nowrap text-right">
                    <Button size="sm" variant="ghost" aria-label="Sửa buổi" onClick={() => setForm(s)}><Pencil className="size-4" /></Button>
                    <Button size="sm" variant="ghost" aria-label="Xóa buổi" onClick={() => setDel(s)}><Trash2 className="size-4 text-red-600" /></Button>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
      <Modal open={!!form} onClose={() => setForm(null)} title={form?.id ? "Sửa buổi học" : "Thêm buổi học"} wide
        footer={<><Button variant="outline" onClick={() => setForm(null)}>Hủy</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Lưu</Button></>}>
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Buổi số" required><Input type="number" min={1} value={form?.session_no ?? ""} onChange={(e) => setForm({ ...form, session_no: Number(e.target.value) })} /></Field>
          <Field label="Ngày" required><Input type="date" value={form?.session_date ?? ""} onChange={(e) => setForm({ ...form, session_date: e.target.value })} /></Field>
          <Field label="Tiết bắt đầu"><Input type="number" min={1} max={15} value={form?.period_start ?? ""} onChange={(e) => setForm({ ...form, period_start: e.target.value ? Number(e.target.value) : null })} /></Field>
          <Field label="Tiết kết thúc"><Input type="number" min={1} max={15} value={form?.period_end ?? ""} onChange={(e) => setForm({ ...form, period_end: e.target.value ? Number(e.target.value) : null })} /></Field>
          <Field label="Chương" className="sm:col-span-2">
            <Select value={form?.chapter_id ?? ""} onChange={(e) => setForm({ ...form, chapter_id: e.target.value || null, topic_id: null })}>
              <option value="">– Không gắn –</option>{chapters.data?.map((c) => <option key={c.id} value={c.id}>Chương {c.chapter_no}: {c.title}</option>)}
            </Select>
          </Field>
          <Field label="Chủ đề" className="sm:col-span-2" hint={form?.chapter_id ? undefined : "Chọn chương trước"}>
            <Select value={form?.topic_id ?? ""} disabled={!form?.chapter_id} onChange={(e) => setForm({ ...form, topic_id: e.target.value || null })}>
              <option value="">– Không gắn –</option>{topics.sort((a, b) => a.sort_order - b.sort_order).map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </Select>
          </Field>
          <Field label="Hình thức" className="sm:col-span-2">
            <Select value={form?.format ?? ""} onChange={(e) => setForm({ ...form, format: e.target.value || null })}>
              <option value="">–</option>{Object.entries(vi.formats).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          <Field label="Nội dung chính" className="sm:col-span-2"><Input value={form?.content ?? ""} onChange={(e) => setForm({ ...form, content: e.target.value })} placeholder="VD: Soạn thảo văn bản hành chính" /></Field>
          <Field label="Ghi chú giảng dạy (riêng tư)" className="sm:col-span-4"><Textarea value={form?.teaching_note ?? ""} onChange={(e) => setForm({ ...form, teaching_note: e.target.value })} /></Field>
        </div>
      </Modal>
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} title="Xóa buổi học?" danger confirmLabel="Xóa"
        message="Khảo sát đã tạo từ buổi này vẫn được giữ lại (bỏ liên kết với buổi)." loading={remove.isPending} onConfirm={() => del && remove.mutate(del)} />
    </Card>
  );
}

function SurveysTab({ classId }: { classId: string }) {
  const q = useTable<Survey[]>(["surveys", "class", classId], () => supabase.from("surveys").select("*").eq("class_id", classId).order("created_at", { ascending: false }));
  return (
    <Card>
      <CardHeader title="Khảo sát của lớp" actions={<Link to={`/app/surveys/new?class=${classId}`}><Button size="sm" icon={<Plus className="size-4" />}>Tạo khảo sát</Button></Link>} />
      {q.isLoading ? <Spinner /> : <SurveyTable surveys={q.data ?? []} />}
    </Card>
  );
}

function StatsTab({ cls }: { cls: ClassRow }) {
  const trend = useQuery({ queryKey: ["trend", cls.id], queryFn: () => rpc<{ k: number; points: TrendPoint[] }>("get_class_trend", { p_class: cls.id, p_kind: null }) });
  const chapters = useTable<Chapter[]>(["chapters-plain", cls.course_id], () => supabase.from("chapters").select("*").eq("course_id", cls.course_id).order("chapter_no"));
  const cmp = useQuery({
    queryKey: ["compare-ch", cls.id, chapters.data?.length],
    enabled: !!chapters.data?.length,
    queryFn: () => rpc<{ k: number; groups: CompareGroup[] }>("get_compare", { p_scope: "chapters", p_ids: chapters.data!.map((c) => c.id), p_class: cls.id, p_course: null, p_kind: null }),
  });
  const [crit, setCrit] = useState<string[]>([]);
  const allCrit = Array.from(new Set((trend.data?.points ?? []).flatMap((p) => Object.keys(p.criteria ?? {}))));
  return (
    <div className="grid gap-5">
      <Card>
        <CardHeader title="Xu hướng theo buổi" subtitle="Mỗi điểm là một khảo sát đã phát hành"
          actions={<Select className="h-9 w-auto text-sm" value="" onChange={(e) => e.target.value && setCrit((c) => c.includes(e.target.value) ? c : [...c, e.target.value].slice(-3))}>
            <option value="">+ Thêm tiêu chí</option>{allCrit.map((c) => <option key={c} value={c}>{vi.criteria[c]}</option>)}
          </Select>} />
        <div className="p-4">
          {crit.length > 0 && <div className="mb-2 flex flex-wrap gap-1">{crit.map((c) => <button key={c} onClick={() => setCrit(crit.filter((x) => x !== c))}><Badge tone="brand">{vi.criteria[c]} ×</Badge></button>)}</div>}
          {trend.isLoading ? <Spinner /> : (trend.data?.points.length ?? 0) === 0 ? <EmptyState title="Chưa có khảo sát" /> : <TrendChart points={trend.data!.points} criteria={crit} />}
        </div>
      </Card>
      <Card>
        <CardHeader title="So sánh giữa các chương" subtitle="Gộp mọi khảo sát gắn với từng chương" />
        <div className="p-4">{cmp.data ? <CompareBars groups={cmp.data.groups} /> : chapters.data?.length === 0 ? <EmptyState title="Học phần chưa có chương" /> : <Spinner />}</div>
      </Card>
    </div>
  );
}

function PlansTab({ classId }: { classId: string }) {
  const q = useTable<Plan[]>(["plans", "class", classId], () => supabase.from("improvement_plans").select("*").eq("class_id", classId).order("created_at", { ascending: false }));
  return (
    <Card>
      <CardHeader title="Kế hoạch cải tiến của lớp" actions={<Link to={`/app/improvements?class=${classId}`}><Button size="sm" icon={<Plus className="size-4" />}>Tạo kế hoạch</Button></Link>} />
      {(q.data ?? []).length === 0 ? <EmptyState title="Chưa có kế hoạch cải tiến" /> : (
        <ul className="divide-y divide-slate-100">{q.data!.map((p) => (
          <li key={p.id}><Link to={`/app/improvements/${p.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50">
            <span className="font-semibold">{p.title}</span><Badge tone="brand">{vi.planStatus[p.status]}</Badge></Link></li>))}</ul>
      )}
    </Card>
  );
}
