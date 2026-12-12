import { useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, Plus } from "lucide-react";
import { Badge, Button, Card, EmptyState, ErrorBox, Field, Input, Modal, PageHeader, Spinner, Textarea } from "@/components/ui";
import { supabase } from "@/lib/supabase";
import { useAdmin } from "../context";
import { run, useAction, useTable, type Course } from "../data";

export function CourseForm({ open, onClose, course }: { open: boolean; onClose: () => void; course?: Course | null }) {
  const { profile } = useAdmin();
  const [f, setF] = useState({ code: course?.code ?? "", name: course?.name ?? "", credits: course?.credits?.toString() ?? "", description: course?.description ?? "" });
  const [err, setErr] = useState<Record<string, string>>({});
  const save = useAction(async () => {
    const e: Record<string, string> = {};
    if (!f.code.trim()) e.code = "Vui lòng nhập mã học phần.";
    if (!f.name.trim()) e.name = "Vui lòng nhập tên học phần.";
    const cr = f.credits ? Number(f.credits) : null;
    if (cr !== null && (!Number.isInteger(cr) || cr < 1 || cr > 10)) e.credits = "Số tín chỉ từ 1 đến 10.";
    setErr(e);
    if (Object.keys(e).length) throw new Error("Vui lòng kiểm tra các trường được đánh dấu.");
    const row = { code: f.code.trim().toUpperCase(), name: f.name.trim(), credits: cr, description: f.description.trim() || null };
    try {
      if (course) await run(supabase.from("courses").update(row).eq("id", course.id));
      else await run(supabase.from("courses").insert({ ...row, owner_id: profile.id }));
    } catch (x) {
      if (/trùng/.test((x as Error).message)) { setErr({ code: "Mã học phần đã tồn tại." }); throw new Error("Mã học phần đã tồn tại."); }
      throw x;
    }
  }, { success: "Đã lưu học phần", invalidate: [["courses"]], onSuccess: onClose });

  return (
    <Modal open={open} onClose={onClose} title={course ? "Sửa học phần" : "Thêm học phần"}
      footer={<><Button variant="outline" onClick={onClose}>Hủy</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Lưu</Button></>}>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Mã học phần" required error={err.code} className="sm:col-span-1"><Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} placeholder="QTVP201" /></Field>
        <Field label="Tên học phần" required error={err.name} className="sm:col-span-2"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Nhập môn Quản trị văn phòng" /></Field>
        <Field label="Số tín chỉ" error={err.credits}><Input type="number" min={1} max={10} value={f.credits} onChange={(e) => setF({ ...f, credits: e.target.value })} /></Field>
        <Field label="Mô tả" className="sm:col-span-3"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

export default function Courses() {
  const q = useTable<(Course & { classes: { count: number }[] })[]>(["courses", "withCount"], () => supabase.from("courses").select("*, classes(count)").order("code"));
  const [open, setOpen] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const list = (q.data ?? []).filter((c) => showArchived || c.status === "active");
  return (
    <>
      <PageHeader title="Học phần" subtitle="Học phần, chuẩn đầu ra (CLO), chương và chủ đề dùng chung cho mọi lớp."
        actions={<>
          <Button variant="ghost" size="sm" onClick={() => setShowArchived((v) => !v)}>{showArchived ? "Ẩn lưu trữ" : "Hiện lưu trữ"}</Button>
          <Button icon={<Plus className="size-4" />} onClick={() => setOpen(true)}>Thêm học phần</Button>
        </>} />
      {q.error && <ErrorBox error={q.error} />}
      {q.isLoading ? <Spinner /> : list.length === 0 ? (
        <Card><EmptyState icon={<BookOpen />} title="Chưa có học phần" action={<Button onClick={() => setOpen(true)}>Thêm học phần đầu tiên</Button>}>Thêm học phần bạn đang giảng dạy, kèm chuẩn đầu ra và các chương.</EmptyState></Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((c) => (
            <Link key={c.id} to={`/app/courses/${c.id}`}>
              <Card className="h-full p-5 transition-shadow hover:shadow-lg">
                <div className="flex items-start justify-between gap-2">
                  <Badge tone="brand">{c.code}</Badge>
                  {c.status === "archived" && <Badge>Lưu trữ</Badge>}
                </div>
                <h3 className="mt-3 text-lg font-bold leading-snug">{c.name}</h3>
                <p className="mt-1 text-sm text-muted">{c.credits ? `${c.credits} tín chỉ · ` : ""}{c.classes?.[0]?.count ?? 0} lớp</p>
              </Card>
            </Link>
          ))}
        </div>
      )}
      {open && <CourseForm open onClose={() => setOpen(false)} />}
    </>
  );
}
