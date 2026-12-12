import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ShieldCheck, QrCode, Clock, MessageSquareHeart } from "lucide-react";
import { BrandLockup, SchoolPill } from "@/components/Brand";
import { Button } from "@/components/ui";
import { vi } from "@/i18n/vi";

export const normalizeCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
const CODE_RE = /^[A-HJ-NP-Z2-9]{8}$/;

export function CodeForm({ autoFocus }: { autoFocus?: boolean }) {
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const nav = useNavigate();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const c = normalizeCode(code);
    if (!CODE_RE.test(c)) { setErr("Mã phiếu gồm 8 ký tự (chữ và số), ví dụ: K7MQ2XRA."); return; }
    nav(`/s/${c}`);
  };
  return (
    <form onSubmit={submit} className="w-full" noValidate>
      <label htmlFor="code" className="mb-2 block text-sm font-semibold text-ink">Nhập mã phiếu (8 ký tự)</label>
      <input
        id="code" value={code} autoFocus={autoFocus} inputMode="text" autoCapitalize="characters" autoComplete="off" spellCheck={false}
        onChange={(e) => { setCode(normalizeCode(e.target.value)); setErr(null); }}
        placeholder="VD: K7MQ2XRA"
        className="h-14 w-full rounded-2xl border-2 border-slate-200 bg-white text-center font-mono text-2xl font-bold tracking-[0.35em] text-brand-900 uppercase placeholder:text-base placeholder:font-sans placeholder:tracking-normal placeholder:font-normal focus:border-brand-600 focus:outline-none"
        aria-invalid={!!err} aria-describedby={err ? "code-err" : undefined}
      />
      {err && <p id="code-err" className="mt-2 text-sm font-medium text-red-600">{err}</p>}
      <Button type="submit" size="lg" variant="accent" className="mt-3 w-full" icon={<ArrowRight className="size-5" />}>Vào phiếu</Button>
    </form>
  );
}

export default function HomePage() {
  return (
    <div className="min-h-dvh bg-surface">
      <header className="hero-pattern relative overflow-hidden pb-24 pt-6 text-white">
        <div className="mx-auto max-w-5xl px-5">
          <BrandLockup light />
          <div className="mt-10 max-w-2xl md:mt-14">
            <SchoolPill />
            <h1 className="mt-4 text-4xl font-extrabold leading-tight tracking-tight text-white md:text-5xl">{vi.appName}</h1>
            <p className="mt-2 text-xl font-semibold text-brand-100 md:text-2xl">{vi.slogan}</p>
            <p className="mt-4 max-w-xl text-brand-100/90">Góp ý ẩn danh trong 2 phút sau mỗi buổi học, giúp giảng viên điều chỉnh bài giảng ngay trong học kỳ.</p>
          </div>
        </div>
      </header>

      <main className="mx-auto -mt-16 max-w-5xl px-5 pb-12">
        <div className="grid gap-5 md:grid-cols-[1.1fr_1fr]">
          <div className="rounded-3xl bg-white p-6 shadow-xl ring-1 ring-slate-200/70 md:p-8">
            <h2 className="text-xl font-bold">Tham gia góp ý</h2>
            <p className="mb-5 mt-1 text-sm text-muted">Quét mã QR giảng viên chiếu trên lớp, hoặc nhập mã phiếu bên dưới.</p>
            <CodeForm />
            <div className="mt-5 flex items-start gap-3 rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-900">
              <ShieldCheck className="mt-0.5 size-5 shrink-0 text-emerald-600" aria-hidden />
              <p><b>Phản hồi hoàn toàn ẩn danh.</b> Không đăng nhập, không lưu tên, email, mã sinh viên hay địa chỉ IP. <Link to="/quyen-rieng-tu" className="font-semibold underline">Quyền riêng tư ›</Link></p>
            </div>
          </div>
          <div className="grid gap-3">
            {[
              { icon: <QrCode className="size-5" />, t: "Quét là trả lời", d: "Không cần tài khoản, không cần cài ứng dụng." },
              { icon: <Clock className="size-5" />, t: "Chỉ khoảng 2 phút", d: "Phiếu ngắn, câu nào không muốn trả lời có thể bỏ qua." },
              { icon: <MessageSquareHeart className="size-5" />, t: "Góp ý được lắng nghe", d: "Ý kiến của bạn được dùng để cải tiến buổi học sau." },
            ].map((x) => (
              <div key={x.t} className="flex items-start gap-4 rounded-2xl bg-white p-5 shadow-soft ring-1 ring-slate-200/70">
                <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">{x.icon}</div>
                <div><p className="font-bold text-ink">{x.t}</p><p className="text-sm text-muted">{x.d}</p></div>
              </div>
            ))}
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-muted">
        <div className="flex items-center gap-3">
          <img src="/logo-apag.webp" alt="APAG" className="size-8 rounded-lg bg-white ring-1 ring-slate-200" width={32} height={32} />
          <span className="font-semibold uppercase tracking-wide text-ink">{vi.school}</span>
        </div>
        <div className="flex gap-4">
          <Link to="/quyen-rieng-tu" className="hover:text-ink">Quyền riêng tư</Link>
          <Link to="/login" className="hover:text-ink">Giảng viên</Link>
        </div>
      </div>
    </footer>
  );
}
