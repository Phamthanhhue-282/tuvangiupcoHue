import { useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarRange, Plus, Pencil, Star, Trash2, Users } from "lucide-react";
import { Badge, Button, Card, ConfirmDialog, EmptyState, Field, Input, Modal, PageHeader, Select, Spinner, Table, Td, Textarea, Th } from "@/components/ui";
import { supabase, rpc } from "@/lib/supabase";
import { fmtDate } from "@/lib/format";
import { useAdmin, type Semester } from "../context";
import { run, useAction, useTable, type ClassRow, type Course } from "../data";

export function ClassForm({ cls, onClose }: { cls?: ClassRow | null; onClose: () => void }) {
  const { semesters, semesterId, profile } = useAdmin();
  const courses = useTable<Course[]>(["courses"], () => supabase.from("courses").select("*").order("code")).data?.filter((c) => c.status === "active" || c.id === cls?.course_id) ?? [];
  const [f, setF] = useState({
    course_id: cls?.course_id ?? "", semester_id: cls?.semester_id ?? semesterId ?? "", class_code: cls?.class_code ?? "",
    display_name: cls?.display_name ?? "", expected_size: cls?.expected_size?.toString() ?? "", room: cls?.room ?? "", note: cls?.note ?? "",
  });
  const [err, setErr] = useState<Record<string, string>>({});
  const course = courses.find((c) => c.id === f.course_id);
  const save = useAction(async () => {
    const e: Record<string, string> = {};
    if (!f.course_id) e.course_id = "Vui lòng chọn học phần.";
    if (!f.semester_id) e.semester_id = "Vui lòng chọn học kỳ.";
    if (!f.class_code.trim()) e.class_code = "Vui lòng nhập mã lớp.";
    const size = f.expected_size ? Number(f.expected_size) : null;
    if (size !== null && (!Number.isInteger(size) || size < 1 || size > 500)) e.expected_size = "Sĩ số từ 1 đến 500.";
    setErr(e);
    if (Object.keys(e).length) throw new Error("Vui lòng kiểm tra các trường được đánh dấu.");
    const row = {
      course_id: f.course_id, semester_id: f.semester_id, class_code: f.class_code.trim(),
      display_name: f.display_name.trim() || `${course?.code ?? ""} – ${f.class_code.trim()}`,
      expected_size: size, room: f.room.trim() || null, note: f.note.trim() || null,
    };
    if (cls) await run(supabase.from("classes").update(row).eq("id", cls.id));
    else await run(supabase.from("classes").insert({ ...row, owner_id: profile.id }));
  }, { success: "Đã lưu lớp", invalidate: [["classes"]], onSuccess: onClose });

  return (
    <Modal open onClose={onClose} title={cls ? "Sửa lớp học phần" : "Thêm lớp học phần"}
      footer={<><Button variant="outline" onClick={onClose}>Hủy</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Lưu</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Học phần" required error={err.course_id}>
          <Select value={f.course_id} onChange={(e) => setF({ ...f, course_id: e.target.value })}>
            <option value="">– Chọn –</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.code} – {c.name}</option>)}
          </Select>
        </Field>
        <Field label="Học kỳ" required error={err.semester_id}>
          <Select value={f.semester_id} onChange={(e) => setF({ ...f, semester_id: e.target.value })}>
            <option value="">– Chọn –</option>{semesters.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>
        <Field label="Mã lớp" required error={err.class_code}><Input value={f.class_code} onChange={(e) => setF({ ...f, class_code: e.target.value })} placeholder="N02" /></Field>
        <Field label="Tên hiển thị" hint="Để trống sẽ tự đặt: Mã HP – Mã lớp"><Input value={f.display_name} onChange={(e) => setF({ ...f, display_name: e.target.value })} placeholder={`${course?.code ?? "QTVP201"} – Nhóm 02`} /></Field>
        <Field label="Sĩ số dự kiến" error={err.expected_size} hint="Dùng để tính tỉ lệ phản hồi và trần phản hồi"><Input type="number" min={1} max={500} value={f.expected_size} onChange={(e) => setF({ ...f, expected_size: e.target.value })} /></Field>
        <Field label="Phòng"><Input value={f.room} onChange={(e) => setF({ ...f, room: e.target.value })} /></Field>
        <Field label="Ghi chú" className="sm:col-span-2"><Textarea value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      </div>
      <p className="mt-3 text-xs text-muted">Hệ thống không lưu danh sách sinh viên để bảo đảm ẩn danh.</p>
    </Modal>
  );
}

function SemesterManager({ onClose }: { onClose: () => void }) {
  const { semesters, profile, setSemesterId } = useAdmin();
  const qc = useQueryClient();
  const [form, setForm] = useState<Partial<Semester> | null>(null);
  const [del, setDel] = useState<Semester | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["bootstrap"] });
  const save = useAction(async () => {
    if (!form?.name?.trim() || !form.academic_year?.trim() || !form.start_date || !form.end_date) throw new Error("Vui lòng nhập đủ tên, năm học, ngày bắt đầu và kết thúc.");
    if (form.end_date < form.start_date) throw new Error("Ngày kết thúc phải sau ngày bắt đầu.");
    const row = { name: form.name.trim(), academic_year: form.academic_year.trim(), start_date: form.start_date, end_date: form.end_date };
    if (form.id) await run(supabase.from("semesters").update(row).eq("id", form.id));
    else {
      const r = await run(supabase.from("semesters").insert({ ...row, owner_id: profile.id }).select("id").single()) as { id: string };
      if (semesters.length === 0) { await rpc("set_current_semester", { p_id: r.id }); setSemesterId(r.id); }
    }
  }, { success: "Đã lưu học kỳ", onSuccess: () => { setForm(null); refresh(); } });
  const setCurrent = useAction((id: string) => rpc("set_current_semester", { p_id: id }), { success: "Đã đặt học kỳ hiện tại", onSuccess: (_r, id) => { setSemesterId(id); refresh(); } });
  const remove = useAction(async (s: Semester) => { await run(supabase.from("semesters").delete().eq("id", s.id)); }, { success: "Đã xóa học kỳ", onSuccess: () => { setDel(null); refresh(); } });
  const y = new Date().getFullYear();

  return (
    <Modal open onClose={onClose} title="Quản lý học kỳ" wide
      footer={<Button variant="outline" onClick={onClose}>Đóng</Button>}>
      <div className="mb-3 flex justify-end">
        <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setForm({ name: `HK1 ${y}–${y + 1}`, academic_year: `${y}–${y + 1}`, start_date: `${y}-09-01`, end_date: `${y + 1}-01-15` })}>Thêm học kỳ</Button>
      </div>
      {form && (
        <div className="mb-4 grid gap-3 rounded-2xl bg-slate-50 p-4 sm:grid-cols-2">
          <Field label="Tên học kỳ" required><Input value={form.name ?? ""} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Năm học" required><Input value={form.academic_year ?? ""} onChange={(e) => setForm({ ...form, academic_year: e.target.value })} /></Field>
          <Field label="Ngày bắt đầu" required><Input type="date" value={form.start_date ?? ""} onChange={(e) => setForm({ ...form, start_date: e.target.value })} /></Field>
          <Field label="Ngày kết thúc" required><Input type="date" value={form.end_date ?? ""} onChange={(e) => setForm({ ...form, end_date: e.target.value })} /></Field>
          <div className="flex gap-2 sm:col-span-2">
            <Button size="sm" loading={save.isPending} onClick={() => save.mutate()}>Lưu</Button>
            <Button size="sm" variant="outline" onClick={() => setForm(null)}>Hủy</Button>
          </div>
        </div>
      )}
      {semesters.length === 0 ? <EmptyState title="Chưa có học kỳ" /> : (
        <Table><thead><tr><Th>Học kỳ</Th><Th>Thời gian</Th><Th className="text-right">Thao tác</Th></tr></thead>
          <tbody>{semesters.map((s) => (
            <tr key={s.id}>
              <Td><span className="font-semibold">{s.name}</span> {s.is_current && <Badge tone="green">Hiện tại</Badge>}</Td>
              <Td>{fmtDate(s.start_date)} – {fmtDate(s.end_date)}</Td>
              <Td className="text-right">
                {!s.is_current && <Button size="sm" variant="ghost" icon={<Star className="size-4" />} onClick={() => setCurrent.mutate(s.id)}>Đặt hiện tại</Button>}
                <Button size="sm" variant="ghost" aria-label="Sửa" onClick={() => setForm(s)}><Pencil className="size-4" /></Button>
                <Button size="sm" variant="ghost" aria-label="Xóa" onClick={() => setDel(s)}><Trash2 className="size-4 text-red-600" /></Button>
              </Td>
            </tr>))}</tbody></Table>
      )}
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} title="Xóa học kỳ?" danger confirmLabel="Xóa"
        message="Chỉ xóa được học kỳ chưa có lớp nào." loading={remove.isPending} onConfirm={() => del && remove.mutate(del)} />
    </Modal>
  );
}

export default function Classes() {
  const { semesterId, semesters } = useAdmin();
  const q = useTable<(ClassRow & { courses: { code: string; name: string }; class_sessions: { count: number }[]; surveys: { count: number }[] })[]>(
    ["classes", "list", semesterId],
    () => {
      let x = supabase.from("classes").select("*, courses(code,name), class_sessions(count), surveys(count)").order("class_code");
      if (semesterId) x = x.eq("semester_id", semesterId);
      return x;
    });
  const [form, setForm] = useState<ClassRow | null | undefined>(undefined);
  const [sem, setSem] = useState(semesters.length === 0);

  return (
    <>
      <PageHeader title="Lớp & học kỳ" subtitle={`Lớp học phần trong ${semesters.find((s) => s.id === semesterId)?.name ?? "học kỳ đang chọn"}.`}
        actions={<>
          <Button variant="outline" icon={<CalendarRange className="size-4" />} onClick={() => setSem(true)}>Quản lý học kỳ</Button>
          <Button icon={<Plus className="size-4" />} disabled={!semesterId} onClick={() => setForm(null)}>Thêm lớp</Button>
        </>} />
      <Card>
        {q.isLoading ? <Spinner /> : (q.data ?? []).length === 0 ? (
          <EmptyState icon={<Users />} title={semesterId ? "Chưa có lớp nào trong học kỳ này" : "Hãy tạo học kỳ trước"}
            action={semesterId ? <Button onClick={() => setForm(null)}>Thêm lớp</Button> : <Button onClick={() => setSem(true)}>Tạo học kỳ</Button>} />
        ) : (
          <Table>
            <thead><tr><Th>Mã lớp</Th><Th>Học phần</Th><Th>Sĩ số</Th><Th>Số buổi</Th><Th>Khảo sát</Th><Th></Th></tr></thead>
            <tbody>
              {q.data!.map((k) => (
                <tr key={k.id} className="hover:bg-slate-50">
                  <Td><Link to={`/app/classes/${k.id}`} className="font-bold text-brand-700">{k.display_name}</Link><div className="text-xs text-muted">{k.class_code}{k.room ? ` · ${k.room}` : ""}</div></Td>
                  <Td>{k.courses?.code} – {k.courses?.name}</Td>
                  <Td>{k.expected_size ?? "–"}</Td>
                  <Td>{k.class_sessions?.[0]?.count ?? 0}</Td>
                  <Td>{k.surveys?.[0]?.count ?? 0}</Td>
                  <Td className="text-right"><Button size="sm" variant="ghost" aria-label="Sửa lớp" onClick={() => setForm(k)}><Pencil className="size-4" /></Button></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {form !== undefined && <ClassForm cls={form} onClose={() => setForm(undefined)} />}
      {sem && <SemesterManager onClose={() => setSem(false)} />}
    </>
  );
}
