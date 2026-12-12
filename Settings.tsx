import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ShieldCheck, KeyRound, Trash2, Download, AlertTriangle, Sparkles } from "lucide-react";
import { Badge, Button, Card, CardHeader, Checkbox, ConfirmDialog, ErrorBox, Field, Input, Modal, PageHeader, Select, Spinner, Tabs, Table, Td, Textarea, Th } from "@/components/ui";
import { supabase, rpc, logAction, check } from "@/lib/supabase";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { vi } from "@/i18n/vi";
import { useAdmin, type Settings as S } from "../context";
import { useAction, run } from "../data";
import { exportTables } from "../exportExcel";

type TabKey = "profile" | "survey" | "ai" | "data" | "log";

export default function Settings() {
  const [tab, setTab] = useState<TabKey>("profile");
  return (
    <>
      <PageHeader title="Cài đặt" subtitle="Hồ sơ, bảo mật, tham số khảo sát, lưu trữ dữ liệu và nhật ký hoạt động." />
      <Tabs value={tab} onChange={setTab} items={[
        { value: "profile", label: "Hồ sơ & bảo mật" }, { value: "survey", label: "Tham số khảo sát" }, { value: "ai", label: "AI" },
        { value: "data", label: "Dữ liệu" }, { value: "log", label: "Nhật ký" },
      ]} />
      {tab === "profile" && <ProfileTab />}
      {tab === "survey" && <SurveyTab />}
      {tab === "ai" && <AiTab />}
      {tab === "data" && <DataTab />}
      {tab === "log" && <LogTab />}
    </>
  );
}

/* ---------- Hồ sơ, mật khẩu, 2FA (FR-ST-01) ---------- */
function ProfileTab() {
  const { profile } = useAdmin();
  const qc = useQueryClient();
  const [f, setF] = useState({ full_name: profile.full_name, academic_title: profile.academic_title ?? "", unit: profile.unit ?? "" });
  const save = useAction(async () => {
    if (!f.full_name.trim()) throw new Error("Vui lòng nhập họ tên.");
    await run(supabase.from("profiles").update({ full_name: f.full_name.trim(), academic_title: f.academic_title.trim() || null, unit: f.unit.trim() || null }).eq("id", profile.id));
  }, { success: vi.saved, onSuccess: () => qc.invalidateQueries({ queryKey: ["bootstrap"] }) });

  const [pw, setPw] = useState({ a: "", b: "" });
  const changePw = useAction(async () => {
    if (pw.a.length < 12) throw new Error("Mật khẩu cần ít nhất 12 ký tự.");
    if (pw.a !== pw.b) throw new Error("Hai mật khẩu không khớp.");
    const { error } = await supabase.auth.updateUser({ password: pw.a });
    if (error) throw new Error(error.message);
    logAction("change_password");
  }, { success: "Đã đổi mật khẩu", onSuccess: () => setPw({ a: "", b: "" }) });

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader title="Hồ sơ giảng viên" subtitle="In trên báo cáo PDF/Excel" />
        <div className="space-y-4 px-5 pb-5">
          <Field label="Họ và tên" required><Input value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></Field>
          <Field label="Học hàm/học vị, chức danh" hint="VD: ThS., TS., GVC"><Input value={f.academic_title} onChange={(e) => setF({ ...f, academic_title: e.target.value })} /></Field>
          <Field label="Đơn vị"><Input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} placeholder="VD: Khoa Quản trị văn phòng" /></Field>
          <div className="flex justify-end"><Button loading={save.isPending} onClick={() => save.mutate()}>Lưu hồ sơ</Button></div>
        </div>
      </Card>
      <div className="space-y-5">
        <Card>
          <CardHeader title="Đổi mật khẩu" />
          <div className="space-y-4 px-5 pb-5">
            <Field label="Mật khẩu mới" hint="Ít nhất 12 ký tự"><Input type="password" autoComplete="new-password" value={pw.a} onChange={(e) => setPw({ ...pw, a: e.target.value })} /></Field>
            <Field label="Nhập lại"><Input type="password" autoComplete="new-password" value={pw.b} onChange={(e) => setPw({ ...pw, b: e.target.value })} /></Field>
            <div className="flex justify-end"><Button variant="outline" icon={<KeyRound className="size-4" />} loading={changePw.isPending} onClick={() => changePw.mutate()}>Đổi mật khẩu</Button></div>
          </div>
        </Card>
        <MfaCard />
      </div>
    </div>
  );
}

function MfaCard() {
  const factors = useQuery({ queryKey: ["mfa"], queryFn: async () => { const { data, error } = await supabase.auth.mfa.listFactors(); if (error) throw error; return data.totp; } });
  const [enroll, setEnroll] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [off, setOff] = useState<string | null>(null);
  const start = useAction(async () => {
    // dọn các yếu tố chưa xác minh còn sót
    const { data: all } = await supabase.auth.mfa.listFactors();
    for (const fct of all?.all ?? []) if (fct.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: fct.id });
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `Nhịp Lớp ${Date.now()}` });
    if (error) throw new Error(error.message);
    setEnroll({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  });
  const verify = useAction(async () => {
    if (!enroll) return;
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: enroll.id, code: code.trim() });
    if (error) throw new Error("Mã không đúng hoặc đã hết hạn. Hãy thử mã mới.");
    logAction("mfa_enabled");
  }, { success: "Đã bật xác thực 2 lớp", invalidate: [["mfa"]], onSuccess: () => { setEnroll(null); setCode(""); } });
  const disable = useAction(async (id: string) => {
    const { error } = await supabase.auth.mfa.unenroll({ factorId: id });
    if (error) throw new Error(error.message);
    logAction("mfa_disabled");
  }, { success: "Đã tắt xác thực 2 lớp", invalidate: [["mfa"]], onSuccess: () => setOff(null) });

  const verified = (factors.data ?? []).filter((f) => f.status === "verified");
  return (
    <Card>
      <CardHeader title="Xác thực 2 lớp (khuyến nghị)" subtitle="Dùng ứng dụng Google Authenticator / Microsoft Authenticator" />
      <div className="px-5 pb-5">
        {factors.isLoading ? <Spinner /> : verified.length ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Badge tone="green"><ShieldCheck className="size-3.5" /> Đang bật</Badge>
            <Button variant="danger" size="sm" onClick={() => setOff(verified[0].id)}>Tắt</Button>
          </div>
        ) : enroll ? (
          <div className="space-y-3">
            <p className="text-sm">1. Mở ứng dụng xác thực trên điện thoại, quét mã QR dưới đây.</p>
            <img src={enroll.qr} alt="Mã QR xác thực 2 lớp" className="size-44 rounded-xl border border-slate-200 bg-white p-2" />
            <p className="text-xs text-muted">Không quét được? Nhập khóa: <code className="break-all font-mono text-ink">{enroll.secret}</code></p>
            <Field label="2. Nhập mã 6 số hiển thị trong ứng dụng"><Input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} /></Field>
            <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setEnroll(null)}>Hủy</Button><Button loading={verify.isPending} disabled={code.length !== 6} onClick={() => verify.mutate()}>Xác nhận</Button></div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">Chưa bật. Khi bật, mỗi lần đăng nhập cần thêm mã 6 số từ điện thoại.</p>
            <Button size="sm" icon={<ShieldCheck className="size-4" />} loading={start.isPending} onClick={() => start.mutate()}>Bật</Button>
          </div>
        )}
      </div>
      <ConfirmDialog open={!!off} title="Tắt xác thực 2 lớp?" message="Tài khoản sẽ chỉ được bảo vệ bằng mật khẩu." confirmLabel="Tắt" danger loading={disable.isPending}
        onConfirm={() => off && disable.mutate(off)} onClose={() => setOff(null)} />
    </Card>
  );
}

/* ---------- Tham số khảo sát, từ chặn (FR-ST-02, 03) ---------- */
function useSaveSettings() {
  const { settings } = useAdmin();
  const qc = useQueryClient();
  return useAction(async (patch: Partial<S>) => { await run(supabase.from("app_settings").update(patch).eq("owner_id", settings.owner_id)); },
    { success: vi.saved, onSuccess: () => qc.invalidateQueries({ queryKey: ["bootstrap"] }) });
}

function SurveyTab() {
  const { settings } = useAdmin();
  const save = useSaveSettings();
  const [f, setF] = useState({
    app_name: settings.app_name, min_group_size: settings.min_group_size, default_hours_a: settings.default_hours_a, default_hours_b: settings.default_hours_b,
    default_hours_c: settings.default_hours_c, default_intro: settings.default_intro ?? "", default_thanks: settings.default_thanks ?? "",
    allow_resubmit_default: settings.allow_resubmit_default, blocked: settings.blocked_words.join("\n"),
  });
  const submit = () => {
    const k = Number(f.min_group_size);
    if (!(k >= 5 && k <= 50)) return toast.error("Ngưỡng ẩn danh phải từ 5 đến 50.");
    const hrs = [f.default_hours_a, f.default_hours_b, f.default_hours_c].map(Number);
    if (hrs.some((h) => !(h >= 1 && h <= 720))) return toast.error("Thời hạn mở phải từ 1 đến 720 giờ.");
    const blocked = [...new Set(f.blocked.split(/[\n,]/).map((w) => w.trim().toLowerCase()).filter(Boolean))].slice(0, 500);
    save.mutate({
      app_name: f.app_name.trim() || "Nhịp Lớp", min_group_size: k, default_hours_a: hrs[0], default_hours_b: hrs[1], default_hours_c: hrs[2],
      default_intro: f.default_intro.trim() || null, default_thanks: f.default_thanks.trim() || null, allow_resubmit_default: f.allow_resubmit_default, blocked_words: blocked,
    });
  };
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader title="Tham số chung" />
        <div className="grid gap-4 px-5 pb-5 sm:grid-cols-2">
          <Field label="Tên ứng dụng" className="sm:col-span-2"><Input value={f.app_name} onChange={(e) => setF({ ...f, app_name: e.target.value })} /></Field>
          <Field label="Ngưỡng ẩn danh k" hint="Số phản hồi tối thiểu để xem thống kê (≥ 5)"><Input type="number" min={5} max={50} value={f.min_group_size} onChange={(e) => setF({ ...f, min_group_size: Number(e.target.value) })} /></Field>
          <div />
          <Field label="Mở phiếu A (giờ)"><Input type="number" min={1} max={720} value={f.default_hours_a} onChange={(e) => setF({ ...f, default_hours_a: Number(e.target.value) })} /></Field>
          <Field label="Mở phiếu B (giờ)"><Input type="number" min={1} max={720} value={f.default_hours_b} onChange={(e) => setF({ ...f, default_hours_b: Number(e.target.value) })} /></Field>
          <Field label="Mở phiếu C (giờ)"><Input type="number" min={1} max={720} value={f.default_hours_c} onChange={(e) => setF({ ...f, default_hours_c: Number(e.target.value) })} /></Field>
          <div className="sm:col-span-2"><Checkbox checked={f.allow_resubmit_default} onChange={(v) => setF({ ...f, allow_resubmit_default: v })} label="Mặc định cho phép sinh viên “gửi thêm góp ý” sau khi đã gửi" /></div>
        </div>
      </Card>
      <Card>
        <CardHeader title="Lời nhắn mặc định" />
        <div className="space-y-4 px-5 pb-5">
          <Field label="Lời mở đầu"><Textarea rows={3} value={f.default_intro} onChange={(e) => setF({ ...f, default_intro: e.target.value })} /></Field>
          <Field label="Lời cảm ơn"><Textarea rows={3} value={f.default_thanks} onChange={(e) => setF({ ...f, default_thanks: e.target.value })} /></Field>
          <Field label="Từ chặn" hint="Mỗi dòng một từ/cụm từ. Ý kiến chứa từ chặn sẽ tự động bị ẩn để bạn xem xét."><Textarea rows={5} value={f.blocked} onChange={(e) => setF({ ...f, blocked: e.target.value })} /></Field>
        </div>
      </Card>
      <div className="flex justify-end lg:col-span-2"><Button loading={save.isPending} onClick={submit}>Lưu thay đổi</Button></div>
    </div>
  );
}

/* ---------- AI (FR-ST-04, cờ – giai đoạn sau) ---------- */
function AiTab() {
  const { settings } = useAdmin();
  const save = useSaveSettings();
  const [ack, setAck] = useState(!!settings.ai_policy_ack_at);
  const [f, setF] = useState({ ai_provider: settings.ai_provider ?? "", ai_daily_limit: settings.ai_daily_limit });
  return (
    <Card className="max-w-2xl">
      <CardHeader title={<span className="inline-flex items-center gap-2"><Sparkles className="size-5 text-accent-600" /> Phân tích ý kiến bằng AI</span>} subtitle="Tính năng của giai đoạn sau. Hiện chỉ lưu cấu hình, chưa gửi dữ liệu đi đâu." />
      <div className="space-y-4 px-5 pb-5">
        <div className="rounded-xl bg-brand-50 p-4 text-sm text-brand-900">
          Khi bật ở giai đoạn sau, chỉ các ý kiến đã che thông tin cá nhân của khảo sát đạt ngưỡng ẩn danh mới được gửi tới nhà cung cấp AI qua máy chủ (không gửi từ trình duyệt). Khóa API được lưu trong Supabase Secrets, không bao giờ nằm trong mã giao diện.
        </div>
        <Checkbox checked={ack} disabled={settings.ai_enabled} onChange={setAck} label="Tôi đã đọc và đồng ý với chính sách xử lý dữ liệu khi dùng AI" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nhà cung cấp">
            <Select value={f.ai_provider} onChange={(e) => setF({ ...f, ai_provider: e.target.value })}>
              <option value="">— Chưa chọn —</option><option value="anthropic">Anthropic (Claude)</option><option value="openai">OpenAI</option><option value="google">Google Gemini</option>
            </Select>
          </Field>
          <Field label="Giới hạn lượt/ngày"><Input type="number" min={0} max={500} value={f.ai_daily_limit} onChange={(e) => setF({ ...f, ai_daily_limit: Number(e.target.value) })} /></Field>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Badge tone={settings.ai_enabled ? "green" : "slate"}>{settings.ai_enabled ? "Đang bật" : "Đang tắt"}</Badge>
          <div className="flex gap-2">
            <Button variant="outline" loading={save.isPending} onClick={() => save.mutate({ ai_provider: f.ai_provider || null, ai_daily_limit: f.ai_daily_limit })}>Lưu cấu hình</Button>
            {settings.ai_enabled
              ? <Button variant="danger" onClick={() => { save.mutate({ ai_enabled: false }); logAction("disable_ai"); }}>Tắt AI</Button>
              : <Button variant="accent" disabled={!ack || !f.ai_provider} onClick={() => { save.mutate({ ai_enabled: true, ai_policy_ack_at: settings.ai_policy_ack_at ?? new Date().toISOString(), ai_provider: f.ai_provider }); logAction("enable_ai", "settings", undefined, { provider: f.ai_provider }); }}>Bật AI</Button>}
          </div>
        </div>
      </div>
    </Card>
  );
}

/* ---------- Dữ liệu: lưu trữ, sao lưu, xóa vĩnh viễn (FR-ST-05) ---------- */
function DataTab() {
  const { settings, semesters } = useAdmin();
  const save = useSaveSettings();
  const [years, setYears] = useState(settings.retention_years);
  const [backing, setBacking] = useState(false);
  const [purge, setPurge] = useState<{ id: string; name: string } | null>(null);
  const due = useQuery({ queryKey: ["retention-due"], queryFn: async () => (await rpc<{ retention_due: { id: string; name: string }[] }>("get_dashboard", { p_semester: null, p_class: null })).retention_due });

  const backup = async () => {
    setBacking(true);
    try {
      const [courses, classes, surveys, questions, plans, actions] = await Promise.all([
        supabase.from("courses").select("code,name,credits,status"), supabase.from("classes").select("class_code,display_name,expected_size,room,status,semesters(name),courses(code)"),
        supabase.from("surveys").select("title,kind,status,public_code,opens_at,closes_at,response_count,classes(class_code)"),
        supabase.from("questions").select("code,text,type,criterion,version,is_archived"),
        supabase.from("improvement_plans").select("title,problem,goal,criterion,baseline_score,target_score,due_date,status,effectiveness,conclusion"),
        supabase.from("improvement_actions").select("description,due_date,status,done_at,result_note,improvement_plans(title)"),
      ].map((p) => p.then(check))) as Record<string, unknown>[][];
      const sheet = (name: string, rows: Record<string, unknown>[]) => {
        const flat = rows.map((r) => Object.fromEntries(Object.entries(r).flatMap(([k, v]) => v && typeof v === "object" && !Array.isArray(v) ? Object.entries(v).map(([k2, v2]) => [`${k}.${k2}`, v2]) : [[k, Array.isArray(v) ? v.join(", ") : v]])));
        const keys = [...new Set(flat.flatMap((r) => Object.keys(r)))];
        return { name, columns: keys.map((k) => ({ header: k, key: k, width: Math.min(60, Math.max(12, k.length + 4)) })), rows: flat };
      };
      await exportTables(`NhipLop_SaoLuu_${new Date().toISOString().slice(0, 10)}.xlsx`, [
        sheet("Học phần", courses), sheet("Lớp", classes), sheet("Khảo sát", surveys), sheet("Câu hỏi", questions), sheet("Kế hoạch", plans), sheet("Hành động", actions),
      ], "backup");
    } catch (e) { toast.error((e as Error).message); } finally { setBacking(false); }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader title="Thời gian lưu trữ" />
        <div className="space-y-4 px-5 pb-5">
          <Field label="Giữ phản hồi trong (năm)" hint="Sau thời hạn này, Tổng quan sẽ nhắc bạn xóa phản hồi của học kỳ cũ."><Input type="number" min={1} max={10} value={years} onChange={(e) => setYears(Number(e.target.value))} /></Field>
          <div className="flex justify-end"><Button loading={save.isPending} onClick={() => save.mutate({ retention_years: Math.min(10, Math.max(1, years)) })}>Lưu</Button></div>
          {(due.data ?? []).length > 0 && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">Học kỳ đã quá hạn lưu trữ: <b>{due.data!.map((s) => s.name).join(", ")}</b>.</p>}
        </div>
      </Card>
      <Card>
        <CardHeader title="Sao lưu" subtitle="Tải về danh mục học phần, lớp, khảo sát, câu hỏi và kế hoạch (không chứa phản hồi từng sinh viên)" />
        <div className="px-5 pb-5"><Button variant="outline" icon={<Download className="size-4" />} loading={backing} onClick={backup}>Tải bản sao lưu Excel</Button></div>
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader title={<span className="inline-flex items-center gap-2 text-red-700"><AlertTriangle className="size-5" /> Xóa vĩnh viễn phản hồi của một học kỳ</span>}
          subtitle="Xóa toàn bộ phiếu trả lời của các lớp trong học kỳ. Danh mục học phần, lớp, khảo sát và kế hoạch vẫn được giữ." />
        <div className="px-5 pb-5">
          <Table>
            <thead><tr><Th>Học kỳ</Th><Th>Năm học</Th><Th>Kết thúc</Th><Th /></tr></thead>
            <tbody>
              {semesters.map((s) => (
                <tr key={s.id}><Td className="font-semibold">{s.name}</Td><Td>{s.academic_year}</Td><Td>{fmtDate(s.end_date)}</Td>
                  <Td className="text-right"><Button size="sm" variant="danger" icon={<Trash2 className="size-4" />} onClick={() => setPurge(s)}>Xóa phản hồi</Button></Td></tr>
              ))}
            </tbody>
          </Table>
        </div>
      </Card>
      {purge && <PurgeDialog sem={purge} onClose={() => setPurge(null)} />}
    </div>
  );
}

function PurgeDialog({ sem, onClose }: { sem: { id: string; name: string }; onClose: () => void }) {
  const qc = useQueryClient();
  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [pw, setPw] = useState("");
  const [otp, setOtp] = useState("");
  const mfa = useQuery({ queryKey: ["mfa"], queryFn: async () => { const { data, error } = await supabase.auth.mfa.listFactors(); if (error) throw error; return data.totp; } });
  const factor = (mfa.data ?? []).find((f) => f.status === "verified");
  const go = useAction(async () => {
    if (name !== sem.name) throw new Error("Tên học kỳ không khớp.");
    const { data: u } = await supabase.auth.getUser();
    if (!u.user?.email) throw new Error("Không xác định được tài khoản.");
    // đăng nhập lại để có phiên mới (máy chủ yêu cầu phiên dưới 5 phút)
    const { error } = await supabase.auth.signInWithPassword({ email: u.user.email, password: pw });
    if (error) throw new Error("Mật khẩu không đúng.");
    if (factor) {
      const v = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: otp.trim() });
      if (v.error) throw new Error("Mã xác thực 2 lớp không đúng.");
    }
    return rpc<number>("purge_semester_responses", { p_semester: sem.id, p_confirm_name: name });
  }, { onSuccess: (n) => { toast.success(`Đã xóa vĩnh viễn ${n} phiếu trả lời.`); qc.invalidateQueries(); onClose(); } });

  return (
    <Modal open onClose={onClose} title="Xóa vĩnh viễn phản hồi"
      footer={step === 1
        ? <><Button variant="outline" onClick={onClose}>Hủy</Button><Button variant="accent" onClick={() => setStep(2)}>Tôi hiểu, tiếp tục</Button></>
        : <><Button variant="outline" onClick={onClose}>Hủy</Button><Button variant="accent" loading={go.isPending} disabled={name !== sem.name || !pw || (!!factor && otp.length !== 6)} onClick={() => go.mutate()}>Xóa vĩnh viễn</Button></>}>
      {step === 1 ? (
        <div className="space-y-2 text-sm">
          <p>Bạn sắp xóa <b>toàn bộ phiếu trả lời</b> của học kỳ <b>{sem.name}</b>. Thống kê, biểu đồ và ý kiến của các khảo sát trong học kỳ sẽ không còn.</p>
          <p className="font-semibold text-red-700">Thao tác này không thể hoàn tác. Nên tải báo cáo Excel trước khi xóa.</p>
        </div>
      ) : (
        <div className="space-y-4">
          <Field label={<>Gõ chính xác tên học kỳ: <b>{sem.name}</b></>}><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Nhập lại mật khẩu"><Input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          {factor && <Field label="Mã xác thực 2 lớp"><Input inputMode="numeric" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} /></Field>}
        </div>
      )}
    </Modal>
  );
}

/* ---------- Nhật ký (FR-ST-06) ---------- */
const ACTION_LABELS: Record<string, string> = {
  login: "Đăng nhập", export_xlsx: "Xuất Excel", export_pdf: "In/xuất PDF", delete_semester_data: "Xóa phản hồi học kỳ", enable_ai: "Bật AI", disable_ai: "Tắt AI",
  change_password: "Đổi mật khẩu", mfa_enabled: "Bật 2FA", mfa_disabled: "Tắt 2FA", publish_survey: "Mở khảo sát", close_survey: "Đóng khảo sát",
  reopen_survey: "Mở lại khảo sát", rotate_code: "Đổi mã khảo sát", delete_survey: "Xóa khảo sát", create_plan: "Tạo kế hoạch", delete_plan: "Xóa kế hoạch",
  archive_survey: "Lưu trữ khảo sát", set_current_semester: "Đặt học kỳ hiện tại",
};
function LogTab() {
  const [filter, setFilter] = useState("");
  const [limit, setLimit] = useState(100);
  const logs = useQuery({
    queryKey: ["audit", filter, limit],
    queryFn: async () => {
      let q = supabase.from("audit_logs").select("id,action,entity,entity_id,meta,created_at").order("created_at", { ascending: false }).limit(limit);
      if (filter) q = q.eq("action", filter);
      return check(await q) as { id: number; action: string; entity: string | null; entity_id: string | null; meta: Record<string, unknown> | null; created_at: string }[];
    },
  });
  useEffect(() => setLimit(100), [filter]);
  return (
    <Card>
      <CardHeader title="Nhật ký hoạt động quản trị" actions={
        <Select value={filter} onChange={(e) => setFilter(e.target.value)} className="w-56" aria-label="Lọc hoạt động">
          <option value="">Mọi hoạt động</option>
          {Object.entries(ACTION_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>} />
      {logs.isLoading ? <Spinner /> : logs.error ? <div className="p-5"><ErrorBox error={logs.error} /></div> : (
        <>
          <Table>
            <thead><tr><Th>Thời gian</Th><Th>Hoạt động</Th><Th>Đối tượng</Th><Th>Chi tiết</Th></tr></thead>
            <tbody>
              {(logs.data ?? []).map((l) => (
                <tr key={l.id}><Td className="whitespace-nowrap">{fmtDateTime(l.created_at)}</Td><Td className="font-semibold">{ACTION_LABELS[l.action] ?? l.action}</Td>
                  <Td className="text-muted">{l.entity ?? ""}</Td><Td className="max-w-xs truncate text-xs text-muted">{l.meta ? JSON.stringify(l.meta) : ""}</Td></tr>
              ))}
              {!logs.data?.length && <tr><Td colSpan={4} className="text-center text-muted">Chưa có hoạt động.</Td></tr>}
            </tbody>
          </Table>
          {(logs.data?.length ?? 0) >= limit && <div className="p-4 text-center"><Button variant="ghost" onClick={() => setLimit(limit + 100)}>Xem thêm</Button></div>}
        </>
      )}
    </Card>
  );
}
