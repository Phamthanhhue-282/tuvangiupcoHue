import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { KeyRound, LogIn, ShieldCheck } from "lucide-react";
import { BrandLockup, SchoolPill } from "@/components/Brand";
import { Button, Field, Input } from "@/components/ui";
import { supabase, logAction, viError } from "@/lib/supabase";
import { vi } from "@/i18n/vi";
import { useAuth } from "./auth";

function AuthShell({ children, title, subtitle }: { children: React.ReactNode; title: string; subtitle?: string }) {
  return (
    <div className="grid min-h-dvh md:grid-cols-2">
      <div className="hero-pattern hidden flex-col justify-between p-10 text-white md:flex">
        <BrandLockup light />
        <div>
          <SchoolPill />
          <h1 className="mt-4 text-4xl font-extrabold leading-tight text-white">{vi.appName}</h1>
          <p className="mt-2 text-xl text-brand-100">{vi.slogan}</p>
          <p className="mt-6 max-w-md text-brand-100/80">Thu thập phản hồi ẩn danh sau từng tiết học, phân tích ý kiến và biến chúng thành kế hoạch cải tiến giảng dạy.</p>
        </div>
        <p className="text-xs text-brand-200">© {new Date().getFullYear()} · {vi.school}</p>
      </div>
      <div className="flex items-center justify-center bg-surface p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 md:hidden"><BrandLockup /></div>
          <h2 className="text-2xl font-extrabold">{title}</h2>
          {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
          <div className="mt-6">{children}</div>
          <p className="mt-8 text-center text-xs text-muted"><Link to="/" className="hover:text-ink">← Trang dành cho sinh viên</Link></p>
        </div>
      </div>
    </div>
  );
}

export function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [mode, setMode] = useState<"login" | "forgot">("login");
  const [sent, setSent] = useState(false);
  const nav = useNavigate();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true); setErr(null);
    if (mode === "forgot") {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
      setLoading(false);
      if (error) setErr(viError(error)); else setSent(true);
      return;
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (error) {
      setErr(/invalid/i.test(error.message) ? "Email hoặc mật khẩu không đúng." : viError(error));
      return;
    }
    logAction("login");
    nav("/app", { replace: true });
  };

  if (mode === "forgot") {
    return (
      <AuthShell title="Quên mật khẩu" subtitle="Nhập email tài khoản giảng viên để nhận liên kết đặt lại mật khẩu.">
        {sent ? (
          <p className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900">Nếu email tồn tại, liên kết đặt lại mật khẩu đã được gửi. Hãy kiểm tra hộp thư.</p>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <Field label="Email"><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></Field>
            {err && <p className="text-sm text-red-600">{err}</p>}
            <Button type="submit" className="w-full" loading={loading}>Gửi liên kết</Button>
          </form>
        )}
        <button className="mt-4 text-sm font-semibold text-brand-700" onClick={() => { setMode("login"); setSent(false); }}>← Quay lại đăng nhập</button>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Đăng nhập giảng viên" subtitle="Khu vực quản trị dành riêng cho giảng viên.">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email"><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></Field>
        <Field label="Mật khẩu"><Input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></Field>
        {err && <p className="text-sm font-medium text-red-600" role="alert">{err}</p>}
        <Button type="submit" className="w-full" size="lg" loading={loading} icon={<LogIn className="size-4" />}>Đăng nhập</Button>
      </form>
      <button className="mt-4 text-sm font-semibold text-brand-700" onClick={() => setMode("forgot")}>Quên mật khẩu?</button>
    </AuthShell>
  );
}

export function MfaChallenge() {
  const { refreshMfa, signOut } = useAuth();
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const nav = useNavigate();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true); setErr(null);
    const { data: f } = await supabase.auth.mfa.listFactors();
    const factor = f?.totp?.find((x) => x.status === "verified");
    if (!factor) { setErr("Không tìm thấy thiết bị xác thực."); setLoading(false); return; }
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.trim() });
    setLoading(false);
    if (error) { setErr("Mã xác thực không đúng hoặc đã hết hạn."); return; }
    await refreshMfa();
    nav("/app", { replace: true });
  };
  return (
    <AuthShell title="Xác thực 2 lớp" subtitle="Nhập mã 6 số từ ứng dụng xác thực (Google Authenticator, Microsoft Authenticator…).">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Mã xác thực">
          <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            className="text-center font-mono text-2xl tracking-[0.5em]" autoFocus />
        </Field>
        {err && <p className="text-sm text-red-600">{err}</p>}
        <Button type="submit" className="w-full" loading={loading} icon={<ShieldCheck className="size-4" />}>Xác nhận</Button>
      </form>
      <button className="mt-4 text-sm text-muted" onClick={signOut}>Đăng xuất</button>
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [loading, setLoading] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pw.length < 12) { setErr("Mật khẩu cần ít nhất 12 ký tự."); return; }
    if (pw !== pw2) { setErr("Hai mật khẩu không khớp."); return; }
    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setLoading(false);
    if (error) setErr(viError(error)); else setOk(true);
  };
  return (
    <AuthShell title="Đặt mật khẩu mới">
      {ok ? (
        <div className="space-y-4">
          <p className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900">Đã đổi mật khẩu thành công.</p>
          <Link to="/app"><Button className="w-full">Vào trang quản trị</Button></Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="Mật khẩu mới" hint="Ít nhất 12 ký tự"><Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" /></Field>
          <Field label="Nhập lại mật khẩu"><Input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" /></Field>
          {err && <p className="text-sm text-red-600">{err}</p>}
          <Button type="submit" className="w-full" loading={loading} icon={<KeyRound className="size-4" />}>Lưu mật khẩu</Button>
        </form>
      )}
    </AuthShell>
  );
}
