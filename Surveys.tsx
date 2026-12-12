import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { BarChart3, ClipboardList, Copy, Lock, MoreVertical, Plus, QrCode, RefreshCw, Archive, Trash2, Files, Pencil, RotateCcw } from "lucide-react";
import { Badge, Button, Card, ConfirmDialog, EmptyState, Field, Input, Modal, PageHeader, Spinner, Table, Tabs, Td, Th, statusTone } from "@/components/ui";
import { supabase, rpc } from "@/lib/supabase";
import { fmtDateTime, fromLocalInput, toLocalInput } from "@/lib/format";
import { vi } from "@/i18n/vi";
import { useAdmin } from "../context";
import { run, useAction, useClasses, useTable, type Survey } from "../data";

export const publicBase = () => ((import.meta.env.VITE_PUBLIC_BASE_URL as string | undefined) || window.location.origin).replace(/\/$/, "");
export const surveyLink = (code: string) => `${publicBase()}/s/${code}`;

export function SurveyActions({ s }: { s: Survey }) {
  const nav = useNavigate();
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState<null | "rotate" | "delete" | "archive">(null);
  const [reopen, setReopen] = useState(false);
  const [until, setUntil] = useState(toLocalInput(new Date(Date.now() + 24 * 3600e3)));
  const inv = [["surveys"], ["dashboard"]];
  const close = useAction(() => rpc("close_survey", { p_id: s.id }), { success: "Đã đóng khảo sát", invalidate: inv });
  const rotate = useAction(() => rpc<string>("rotate_survey_code", { p_id: s.id }), { success: "Đã đổi mã, link cũ không còn dùng được", invalidate: inv, onSuccess: () => setConfirm(null) });
  const dup = useAction(() => rpc<string>("duplicate_survey", { p_id: s.id }), { success: "Đã nhân bản thành bản nháp", invalidate: inv, onSuccess: (id) => nav(`/app/surveys/${id}`) });
  const archive = useAction(() => rpc("archive_survey", { p_id: s.id }), { success: "Đã lưu trữ", invalidate: inv, onSuccess: () => setConfirm(null) });
  const del = useAction(async () => { await run(supabase.from("surveys").delete().eq("id", s.id)); }, { success: "Đã xóa bản nháp", invalidate: inv, onSuccess: () => setConfirm(null) });
  const doReopen = useAction(() => rpc("reopen_survey", { p_id: s.id, p_closes_at: fromLocalInput(until) }), { success: "Đã mở lại khảo sát", invalidate: inv, onSuccess: () => setReopen(false) });

  const copy = async () => {
    if (!s.public_code) return;
    try { await navigator.clipboard.writeText(surveyLink(s.public_code)); toast.success("Đã sao chép link phiếu"); }
    catch { toast.error("Không sao chép được, hãy chép thủ công: " + surveyLink(s.public_code)); }
  };
  const canReopen = s.status === "closed" && new Date(s.closed_at ?? s.closes_at ?? 0).getTime() > Date.now() - 7 * 24 * 3600e3;

  return (
    <div className="relative flex items-center justify-end gap-1">
      {s.status === "draft" && <Link to={`/app/surveys/${s.id}`}><Button size="sm" variant="soft" icon={<Pencil className="size-4" />}>Soạn</Button></Link>}
      {(s.status === "open" || s.status === "scheduled") && <Button size="sm" icon={<QrCode className="size-4" />} onClick={() => nav(`/app/surveys/${s.id}/present`)}>Chiếu QR</Button>}
      {s.status !== "draft" && <Link to={`/app/surveys/${s.id}/results`}><Button size="sm" variant="outline" icon={<BarChart3 className="size-4" />}>Kết quả</Button></Link>}
      <Button size="sm" variant="ghost" aria-label="Thao tác khác" onClick={() => setMenu((v) => !v)}><MoreVertical className="size-4" /></Button>
      {menu && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setMenu(false)} />
          <div className="absolute right-0 top-10 z-40 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 text-sm shadow-xl" onClick={() => setMenu(false)}>
            {s.public_code && s.status !== "archived" && <MenuItem icon={<Copy />} onClick={copy}>Sao chép link</MenuItem>}
            {(s.status === "open" || s.status === "scheduled") && <MenuItem icon={<Lock />} onClick={() => close.mutate()}>Đóng ngay</MenuItem>}
            {canReopen && <MenuItem icon={<RotateCcw />} onClick={() => setReopen(true)}>Mở lại</MenuItem>}
            {s.public_code && (s.status === "open" || s.status === "scheduled") && <MenuItem icon={<RefreshCw />} onClick={() => setConfirm("rotate")}>Đổi mã (link bị lộ)</MenuItem>}
            <MenuItem icon={<Files />} onClick={() => dup.mutate()}>Nhân bản</MenuItem>
            {(s.status === "closed" || s.status === "draft") && <MenuItem icon={<Archive />} onClick={() => setConfirm("archive")}>Lưu trữ</MenuItem>}
            {s.response_count === 0 && (s.status === "draft" || s.status === "closed") && <MenuItem icon={<Trash2 />} danger onClick={() => setConfirm("delete")}>Xóa</MenuItem>}
          </div>
        </>
      )}
      <ConfirmDialog open={confirm === "rotate"} onClose={() => setConfirm(null)} title="Đổi mã công khai?" confirmLabel="Đổi mã" loading={rotate.isPending}
        message="Link và QR cũ sẽ không còn mở được. Dùng khi link bị phát tán ra ngoài lớp." onConfirm={() => rotate.mutate()} />
      <ConfirmDialog open={confirm === "archive"} onClose={() => setConfirm(null)} title="Lưu trữ khảo sát?" confirmLabel="Lưu trữ" loading={archive.isPending}
        message="Khảo sát được chuyển vào mục Lưu trữ. Dữ liệu và thống kê vẫn được giữ." onConfirm={() => archive.mutate()} />
      <ConfirmDialog open={confirm === "delete"} onClose={() => setConfirm(null)} title="Xóa khảo sát?" danger confirmLabel="Xóa" loading={del.isPending}
        message={vi.confirmDelete} onConfirm={() => del.mutate()} />
      <Modal open={reopen} onClose={() => setReopen(false)} title="Mở lại khảo sát"
        footer={<><Button variant="outline" onClick={() => setReopen(false)}>Hủy</Button><Button loading={doReopen.isPending} onClick={() => doReopen.mutate()}>Mở lại</Button></>}>
        <Field label="Đóng lúc"><Input type="datetime-local" value={until} onChange={(e) => setUntil(e.target.value)} /></Field>
      </Modal>
    </div>
  );
}

function MenuItem({ icon, children, onClick, danger }: { icon: React.ReactElement; children: React.ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button onClick={onClick} className={`flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50 ${danger ? "text-red-600" : "text-body"}`}>
      <span className="[&>svg]:size-4">{icon}</span>{children}
    </button>
  );
}

export function SurveyTable({ surveys, classNames }: { surveys: Survey[]; classNames?: Record<string, { name: string; size: number | null }> }) {
  if (surveys.length === 0) return <EmptyState icon={<ClipboardList />} title="Chưa có khảo sát nào" action={<Link to="/app/surveys/new"><Button size="sm">Tạo khảo sát</Button></Link>} />;
  return (
    <Table>
      <thead><tr><Th>Tiêu đề</Th>{classNames && <Th>Lớp</Th>}<Th>Loại</Th><Th>Trạng thái</Th><Th>Phản hồi</Th><Th>Đóng lúc</Th><Th className="text-right">Thao tác</Th></tr></thead>
      <tbody>
        {surveys.map((s) => {
          const c = classNames?.[s.class_id];
          return (
            <tr key={s.id} className="hover:bg-slate-50">
              <Td className="max-w-xs"><span className="font-semibold text-ink">{s.title}</span>{s.public_code && <div className="font-mono text-xs text-muted">{s.public_code}</div>}</Td>
              {classNames && <Td>{c?.name}</Td>}
              <Td><Badge tone="brand">{s.kind}</Badge> <span className="text-xs text-muted">{vi.kinds[s.kind]}</span></Td>
              <Td><Badge tone={statusTone[s.status]}>{vi.surveyStatus[s.status]}</Badge></Td>
              <Td className="tabular-nums">{s.response_count}{c?.size ? <span className="text-muted"> / {c.size}</span> : null}</Td>
              <Td className="text-xs">{fmtDateTime(s.closes_at)}</Td>
              <Td><SurveyActions s={s} /></Td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}

export default function Surveys() {
  const { semesterId } = useAdmin();
  const classes = useClasses(semesterId).data ?? [];
  const [tab, setTab] = useState<"open" | "draft" | "closed" | "archived">("open");
  const q = useTable<Survey[]>(["surveys", "all", semesterId, classes.length], () =>
    supabase.from("surveys").select("*").in("class_id", classes.map((c) => c.id)).order("created_at", { ascending: false }), classes.length > 0);
  const names = Object.fromEntries(classes.map((c) => [c.id, { name: c.display_name, size: c.expected_size }]));
  const list = (q.data ?? []).filter((s) => tab === "open" ? s.status === "open" || s.status === "scheduled" : s.status === tab);
  const count = (st: string[]) => (q.data ?? []).filter((s) => st.includes(s.status)).length;
  return (
    <>
      <PageHeader title="Khảo sát" subtitle="Tạo phiếu từ mẫu, phát hành link + QR chung cho cả lớp."
        actions={<Link to="/app/surveys/new"><Button icon={<Plus className="size-4" />}>Tạo khảo sát</Button></Link>} />
      <Tabs value={tab} onChange={setTab} items={[
        { value: "open", label: `Đang mở (${count(["open", "scheduled"])})` }, { value: "draft", label: `Nháp (${count(["draft"])})` },
        { value: "closed", label: `Đã đóng (${count(["closed"])})` }, { value: "archived", label: `Lưu trữ (${count(["archived"])})` },
      ]} />
      <Card>{q.isLoading && classes.length > 0 ? <Spinner /> : <SurveyTable surveys={list} classNames={names} />}</Card>
    </>
  );
}
