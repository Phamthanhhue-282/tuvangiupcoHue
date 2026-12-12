import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowDown, ArrowLeft, ArrowUp, Archive, Pencil, Plus, Trash2, ChevronDown, ChevronRight } from "lucide-react";
import {
  Badge, Button, Card, CardHeader, Checkbox, ConfirmDialog, EmptyState, Field, Input, Modal, PageHeader, Spinner, Tabs, Textarea, Table, Th, Td,
} from "@/components/ui";
import { supabase } from "@/lib/supabase";
import { run, useAction, useTable, type Chapter, type ClassRow, type Course, type Outcome, type Topic } from "../data";
import { CourseForm } from "./Courses";
import { useAdmin } from "../context";

export default function CourseDetail() {
  const { id = "" } = useParams();
  const [tab, setTab] = useState<"info" | "clo" | "chapters" | "classes">("clo");
  const course = useTable<Course>(["course", id], () => supabase.from("courses").select("*").eq("id", id).single());
  const [edit, setEdit] = useState(false);
  const nav = useNavigate();
  const classes = useTable<ClassRow[]>(["classes", "course", id], () => supabase.from("classes").select("*").eq("course_id", id).order("class_code"));
  const { semesters } = useAdmin();
  const [confirmDel, setConfirmDel] = useState(false);

  const archive = useAction(async () => {
    const c = course.data!;
    await run(supabase.from("courses").update({ status: c.status === "active" ? "archived" : "active" }).eq("id", id));
  }, { success: "Đã cập nhật trạng thái", invalidate: [["course", id], ["courses"]] });
  const del = useAction(async () => { await run(supabase.from("courses").delete().eq("id", id)); }, { success: "Đã xóa học phần", invalidate: [["courses"]], onSuccess: () => nav("/app/courses") });

  if (course.isLoading) return <Spinner />;
  const c = course.data;
  if (!c) return <EmptyState title="Không tìm thấy học phần" />;
  const hasClasses = (classes.data?.length ?? 0) > 0;

  return (
    <>
      <PageHeader
        back={<Link to="/app/courses" className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><ArrowLeft className="size-4" /> Học phần</Link>}
        title={<span className="flex flex-wrap items-center gap-3">{c.name} <Badge tone="brand">{c.code}</Badge>{c.status === "archived" && <Badge>Lưu trữ</Badge>}</span>}
        subtitle={c.credits ? `${c.credits} tín chỉ` : undefined}
        actions={<>
          <Button variant="outline" size="sm" icon={<Pencil className="size-4" />} onClick={() => setEdit(true)}>Sửa</Button>
          <Button variant="outline" size="sm" icon={<Archive className="size-4" />} loading={archive.isPending} onClick={() => archive.mutate()}>{c.status === "active" ? "Lưu trữ" : "Khôi phục"}</Button>
          {!hasClasses && <Button variant="danger" size="sm" icon={<Trash2 className="size-4" />} onClick={() => setConfirmDel(true)}>Xóa</Button>}
        </>} />
      <Tabs value={tab} onChange={setTab} items={[
        { value: "clo", label: "Chuẩn đầu ra (CLO)" }, { value: "chapters", label: "Chương & chủ đề" },
        { value: "classes", label: `Lớp đã mở (${classes.data?.length ?? 0})` }, { value: "info", label: "Thông tin" },
      ]} />
      {tab === "info" && <Card className="p-5"><p className="whitespace-pre-line text-body">{c.description || "Chưa có mô tả."}</p></Card>}
      {tab === "clo" && <OutcomesTab courseId={id} />}
      {tab === "chapters" && <ChaptersTab courseId={id} />}
      {tab === "classes" && (
        <Card>
          {(classes.data ?? []).length === 0 ? <EmptyState title="Chưa có lớp nào" action={<Link to="/app/classes"><Button size="sm">Tạo lớp</Button></Link>} /> : (
            <Table><thead><tr><Th>Mã lớp</Th><Th>Tên</Th><Th>Học kỳ</Th><Th>Sĩ số</Th></tr></thead>
              <tbody>{classes.data!.map((k) => (
                <tr key={k.id} className="hover:bg-slate-50"><Td><Link className="font-semibold text-brand-700" to={`/app/classes/${k.id}`}>{k.class_code}</Link></Td><Td>{k.display_name}</Td>
                  <Td>{semesters.find((s) => s.id === k.semester_id)?.name}</Td><Td>{k.expected_size ?? "–"}</Td></tr>))}</tbody></Table>
          )}
        </Card>
      )}
      {edit && <CourseForm open course={c} onClose={() => { setEdit(false); course.refetch(); }} />}
      <ConfirmDialog open={confirmDel} onClose={() => setConfirmDel(false)} title="Xóa học phần?" danger confirmLabel="Xóa"
        message="Học phần cùng chuẩn đầu ra, chương và chủ đề sẽ bị xóa. Thao tác không thể hoàn tác." loading={del.isPending} onConfirm={() => del.mutate()} />
    </>
  );
}

function OutcomesTab({ courseId }: { courseId: string }) {
  const key = ["outcomes", courseId];
  const q = useTable<Outcome[]>(key, () => supabase.from("learning_outcomes").select("*").eq("course_id", courseId).order("sort_order").order("code"));
  const [form, setForm] = useState<Partial<Outcome> | null>(null);
  const [del, setDel] = useState<Outcome | null>(null);
  const list = q.data ?? [];

  const save = useAction(async () => {
    if (!form?.code?.trim() || !form.content?.trim()) throw new Error("Vui lòng nhập mã và nội dung CLO.");
    const row = { code: form.code.trim(), content: form.content.trim() };
    if (form.id) await run(supabase.from("learning_outcomes").update(row).eq("id", form.id));
    else await run(supabase.from("learning_outcomes").insert({ ...row, course_id: courseId, sort_order: list.length + 1 }));
  }, { success: "Đã lưu CLO", invalidate: [key], onSuccess: () => setForm(null) });
  const move = useAction(async ({ i, dir }: { i: number; dir: -1 | 1 }) => {
    const a = list[i], b = list[i + dir];
    if (!a || !b) return;
    await run(supabase.from("learning_outcomes").update({ sort_order: i + dir + 1 }).eq("id", a.id));
    await run(supabase.from("learning_outcomes").update({ sort_order: i + 1 }).eq("id", b.id));
  }, { invalidate: [key] });
  const remove = useAction(async (o: Outcome) => { await run(supabase.from("learning_outcomes").delete().eq("id", o.id)); }, { success: "Đã xóa", invalidate: [key], onSuccess: () => setDel(null) });

  return (
    <Card>
      <CardHeader title="Chuẩn đầu ra học phần" subtitle="Câu “mức độ đạt mục tiêu” ở phiếu cuối học phần lấy danh sách này (tối đa 6 CLO đầu tiên)."
        actions={<Button size="sm" icon={<Plus className="size-4" />} onClick={() => setForm({ code: `CLO${list.length + 1}`, content: "" })}>Thêm CLO</Button>} />
      {q.isLoading ? <Spinner /> : list.length === 0 ? <EmptyState title="Chưa có chuẩn đầu ra" /> : (
        <ul className="divide-y divide-slate-100">
          {list.map((o, i) => (
            <li key={o.id} className="flex items-start gap-3 px-5 py-3">
              <Badge tone="brand" className="mt-0.5">{o.code}</Badge>
              <p className="flex-1 text-[15px]">{o.content}</p>
              <div className="flex shrink-0 gap-1">
                <Button variant="ghost" size="sm" aria-label="Lên" disabled={i === 0} onClick={() => move.mutate({ i, dir: -1 })}><ArrowUp className="size-4" /></Button>
                <Button variant="ghost" size="sm" aria-label="Xuống" disabled={i === list.length - 1} onClick={() => move.mutate({ i, dir: 1 })}><ArrowDown className="size-4" /></Button>
                <Button variant="ghost" size="sm" aria-label="Sửa" onClick={() => setForm(o)}><Pencil className="size-4" /></Button>
                <Button variant="ghost" size="sm" aria-label="Xóa" onClick={() => setDel(o)}><Trash2 className="size-4 text-red-600" /></Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Modal open={!!form} onClose={() => setForm(null)} title={form?.id ? "Sửa CLO" : "Thêm CLO"}
        footer={<><Button variant="outline" onClick={() => setForm(null)}>Hủy</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Lưu</Button></>}>
        <div className="space-y-4">
          <Field label="Mã" required><Input value={form?.code ?? ""} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
          <Field label="Nội dung chuẩn đầu ra" required><Textarea value={form?.content ?? ""} onChange={(e) => setForm({ ...form, content: e.target.value })} /></Field>
        </div>
      </Modal>
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} title="Xóa CLO?" danger confirmLabel="Xóa" message={`Xóa ${del?.code}? Các khảo sát đã phát hành vẫn giữ nguyên nội dung câu hỏi.`}
        loading={remove.isPending} onConfirm={() => del && remove.mutate(del)} />
    </Card>
  );
}

function ChaptersTab({ courseId }: { courseId: string }) {
  const key = ["chapters", courseId];
  const chapters = useTable<(Chapter & { topics: Topic[]; chapter_outcomes: { outcome_id: string }[] })[]>(key,
    () => supabase.from("chapters").select("*, topics(*), chapter_outcomes(outcome_id)").eq("course_id", courseId).order("chapter_no"));
  const outcomes = useTable<Outcome[]>(["outcomes", courseId], () => supabase.from("learning_outcomes").select("*").eq("course_id", courseId).order("sort_order"));
  const [form, setForm] = useState<(Partial<Chapter> & { clos?: string[] }) | null>(null);
  const [topicForm, setTopicForm] = useState<Partial<Topic> | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [del, setDel] = useState<{ kind: "chapter" | "topic"; id: string; label: string } | null>(null);
  const list = chapters.data ?? [];

  const save = useAction(async () => {
    if (!form?.title?.trim() || !form.chapter_no) throw new Error("Vui lòng nhập số chương và tên chương.");
    const row = { chapter_no: Number(form.chapter_no), title: form.title.trim(), description: form.description?.trim() || null };
    let cid = form.id;
    if (cid) await run(supabase.from("chapters").update(row).eq("id", cid));
    else cid = (await run(supabase.from("chapters").insert({ ...row, course_id: courseId }).select("id").single()) as { id: string }).id;
    await run(supabase.from("chapter_outcomes").delete().eq("chapter_id", cid!));
    if (form.clos?.length) await run(supabase.from("chapter_outcomes").insert(form.clos.map((o) => ({ chapter_id: cid, outcome_id: o }))));
  }, { success: "Đã lưu chương", invalidate: [key], onSuccess: () => setForm(null) });

  const saveTopic = useAction(async () => {
    if (!topicForm?.title?.trim()) throw new Error("Vui lòng nhập tên chủ đề.");
    if (topicForm.id) await run(supabase.from("topics").update({ title: topicForm.title.trim(), sort_order: topicForm.sort_order ?? 0 }).eq("id", topicForm.id));
    else await run(supabase.from("topics").insert({ chapter_id: topicForm.chapter_id, title: topicForm.title.trim(), sort_order: topicForm.sort_order ?? 0 }));
  }, { success: "Đã lưu chủ đề", invalidate: [key], onSuccess: () => setTopicForm(null) });

  const remove = useAction(async () => {
    if (!del) return;
    await run(supabase.from(del.kind === "chapter" ? "chapters" : "topics").delete().eq("id", del.id));
  }, { success: "Đã xóa", invalidate: [key], onSuccess: () => setDel(null) });

  return (
    <Card>
      <CardHeader title="Chương & chủ đề" subtitle="Dùng chung cho mọi lớp của học phần. Chủ đề được dùng làm phương án ở phiếu sau chương."
        actions={<Button size="sm" icon={<Plus className="size-4" />} onClick={() => setForm({ chapter_no: (list.at(-1)?.chapter_no ?? 0) + 1, title: "", clos: [] })}>Thêm chương</Button>} />
      {chapters.isLoading ? <Spinner /> : list.length === 0 ? <EmptyState title="Chưa có chương nào" /> : (
        <ul className="divide-y divide-slate-100">
          {list.map((ch) => {
            const isOpen = open[ch.id] ?? true;
            const topics = [...ch.topics].sort((a, b) => a.sort_order - b.sort_order);
            return (
              <li key={ch.id} className="px-5 py-3">
                <div className="flex items-start gap-2">
                  <button className="mt-0.5 rounded p-0.5 hover:bg-slate-100" onClick={() => setOpen({ ...open, [ch.id]: !isOpen })} aria-label={isOpen ? "Thu gọn" : "Mở rộng"}>
                    {isOpen ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                  </button>
                  <div className="flex-1">
                    <p className="font-bold text-ink">Chương {ch.chapter_no}: {ch.title}</p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {ch.chapter_outcomes.map((co) => <Badge key={co.outcome_id} tone="sky">{outcomes.data?.find((o) => o.id === co.outcome_id)?.code}</Badge>)}
                    </div>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => setTopicForm({ chapter_id: ch.id, title: "", sort_order: topics.length + 1 })}><Plus className="size-4" /> Chủ đề</Button>
                  <Button variant="ghost" size="sm" aria-label="Sửa chương" onClick={() => setForm({ ...ch, clos: ch.chapter_outcomes.map((x) => x.outcome_id) })}><Pencil className="size-4" /></Button>
                  <Button variant="ghost" size="sm" aria-label="Xóa chương" onClick={() => setDel({ kind: "chapter", id: ch.id, label: `Chương ${ch.chapter_no}` })}><Trash2 className="size-4 text-red-600" /></Button>
                </div>
                {isOpen && topics.length > 0 && (
                  <ul className="ml-8 mt-2 space-y-1">
                    {topics.map((t) => (
                      <li key={t.id} className="flex items-center gap-2 rounded-lg px-2 py-1 text-sm hover:bg-slate-50">
                        <span className="size-1.5 rounded-full bg-brand-500" />
                        <span className="flex-1">{t.title}</span>
                        <button className="rounded p-1 text-muted hover:bg-slate-100" aria-label="Sửa chủ đề" onClick={() => setTopicForm(t)}><Pencil className="size-3.5" /></button>
                        <button className="rounded p-1 text-red-600 hover:bg-red-50" aria-label="Xóa chủ đề" onClick={() => setDel({ kind: "topic", id: t.id, label: t.title })}><Trash2 className="size-3.5" /></button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Modal open={!!form} onClose={() => setForm(null)} title={form?.id ? "Sửa chương" : "Thêm chương"}
        footer={<><Button variant="outline" onClick={() => setForm(null)}>Hủy</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Lưu</Button></>}>
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Số chương" required><Input type="number" min={1} value={form?.chapter_no ?? ""} onChange={(e) => setForm({ ...form, chapter_no: Number(e.target.value) })} /></Field>
          <Field label="Tên chương" required className="sm:col-span-3"><Input value={form?.title ?? ""} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
          <Field label="Mô tả" className="sm:col-span-4"><Textarea value={form?.description ?? ""} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
          <div className="sm:col-span-4">
            <p className="mb-2 text-sm font-semibold">CLO liên quan</p>
            {(outcomes.data ?? []).length === 0 ? <p className="text-sm text-muted">Chưa có CLO.</p> : (
              <div className="grid gap-2">
                {outcomes.data!.map((o) => (
                  <Checkbox key={o.id} label={<><b>{o.code}</b> {o.content}</>} checked={form?.clos?.includes(o.id) ?? false}
                    onChange={(v) => setForm({ ...form, clos: v ? [...(form?.clos ?? []), o.id] : (form?.clos ?? []).filter((x) => x !== o.id) })} />
                ))}
              </div>
            )}
          </div>
        </div>
      </Modal>
      <Modal open={!!topicForm} onClose={() => setTopicForm(null)} title={topicForm?.id ? "Sửa chủ đề" : "Thêm chủ đề"}
        footer={<><Button variant="outline" onClick={() => setTopicForm(null)}>Hủy</Button><Button loading={saveTopic.isPending} onClick={() => saveTopic.mutate()}>Lưu</Button></>}>
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Tên chủ đề" required className="sm:col-span-3"><Input value={topicForm?.title ?? ""} onChange={(e) => setTopicForm({ ...topicForm, title: e.target.value })} /></Field>
          <Field label="Thứ tự"><Input type="number" value={topicForm?.sort_order ?? 0} onChange={(e) => setTopicForm({ ...topicForm, sort_order: Number(e.target.value) })} /></Field>
        </div>
      </Modal>
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} title="Xác nhận xóa" danger confirmLabel="Xóa"
        message={<>Xóa <b>{del?.label}</b>? Buổi học đang gắn sẽ được bỏ liên kết; khảo sát đã phát hành không bị ảnh hưởng.</>} loading={remove.isPending} onConfirm={() => remove.mutate()} />
    </Card>
  );
}
