import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CheckCircle2, Info, Lock, Send, ShieldCheck, AlertTriangle, RotateCcw } from "lucide-react";
import { ApagLogo } from "@/components/Brand";
import { Button, Modal, cn } from "@/components/ui";
import { ApiError, getPublicSurvey, submitResponse, type PublicQuestion, type PublicSurvey } from "@/lib/publicApi";
import { DEFAULT_LIKERT, vi } from "@/i18n/vi";
import { CodeForm, Footer } from "./HomePage";

type Ans = { likert?: number; choices?: string[]; other?: string; text?: string };
type State =
  | { kind: "loading" }
  | { kind: "unavailable"; message: string }
  | { kind: "error"; message: string }
  | { kind: "ready"; data: PublicSurvey }
  | { kind: "thanks"; data: PublicSurvey };

const draftKey = (id: string) => `nhiplop:draft:${id}`;
const sentKey = (id: string) => `nhiplop:submitted:${id}`;

function isAnswered(a?: Ans) {
  if (!a) return false;
  return a.likert != null || (a.choices?.length ?? 0) > 0 || !!a.other?.trim() || !!a.text?.trim();
}

export default function SurveyPage() {
  const { code = "" } = useParams();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [answers, setAnswers] = useState<Record<string, Ans>>({});
  const [already, setAlready] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendErr, setSendErr] = useState<string | null>(null);
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const startedAt = useRef(Date.now());
  const honeypot = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const data = await getPublicSurvey(code.toUpperCase());
      document.title = `${data.survey.title} · ${data.survey.app_name}`;
      const id = data.survey.id;
      try {
        const draft = sessionStorage.getItem(draftKey(id));
        if (draft) setAnswers(JSON.parse(draft));
      } catch { /* bỏ qua */ }
      try { setAlready(localStorage.getItem(sentKey(id)) === "1"); } catch { /* bỏ qua */ }
      startedAt.current = Date.now();
      setState({ kind: "ready", data });
    } catch (e) {
      if (e instanceof ApiError && (e.status === 404 || e.status === 400)) setState({ kind: "unavailable", message: vi.unavailable });
      else if (e instanceof ApiError && e.status === 429) setState({ kind: "error", message: e.message });
      else setState({ kind: "error", message: "Không tải được phiếu. Kiểm tra kết nối mạng rồi thử lại." });
    }
  }, [code]);

  useEffect(() => { load(); }, [load]);

  const data = state.kind === "ready" || state.kind === "thanks" ? state.data : null;

  // Lưu nháp vào sessionStorage (FR-RS-08)
  useEffect(() => {
    if (state.kind !== "ready") return;
    try { sessionStorage.setItem(draftKey(state.data.survey.id), JSON.stringify(answers)); } catch { /* bỏ qua */ }
  }, [answers, state]);

  const questions = data?.questions ?? [];
  const answeredCount = questions.filter((q) => isAnswered(answers[q.id])).length;

  const setAns = (id: string, patch: Partial<Ans> | null) =>
    setAnswers((prev) => {
      const next = { ...prev };
      if (patch === null) delete next[id];
      else next[id] = { ...prev[id], ...patch };
      return next;
    });

  const doSubmit = async () => {
    if (state.kind !== "ready") return;
    setConfirmEmpty(false);
    setSending(true);
    setSendErr(null);
    const s = state.data.survey;
    const payload = questions
      .filter((q) => isAnswered(answers[q.id]))
      .map((q) => {
        const a = answers[q.id];
        if (q.type === "likert5") return { question_id: q.id, likert: a.likert };
        if (q.type === "open_text") return { question_id: q.id, text: a.text?.trim() };
        const choices = [...(a.choices ?? [])];
        const other = a.other?.trim();
        return { question_id: q.id, choices, ...(other ? { other } : {}) };
      });
    try {
      await submitResponse({
        survey_id: s.id, code: code.toUpperCase(), elapsed_ms: Date.now() - startedAt.current,
        website: honeypot.current?.value ?? "", answers: payload,
      });
      try {
        sessionStorage.removeItem(draftKey(s.id));
        localStorage.setItem(sentKey(s.id), "1"); // không bao giờ gửi về máy chủ
      } catch { /* bỏ qua */ }
      setState({ kind: "thanks", data: state.data });
      window.scrollTo({ top: 0 });
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setState({ kind: "unavailable", message: vi.unavailable });
      else if (e instanceof ApiError && e.status === 409) setSendErr("Phiếu đã nhận đủ số phản hồi tối đa. Cảm ơn bạn!");
      else if (e instanceof ApiError && (e.status === 429 || e.status === 400)) setSendErr(e.message);
      else setSendErr(vi.networkError);
    } finally {
      setSending(false);
    }
  };

  const onSubmit = () => {
    if (answeredCount === 0) { setConfirmEmpty(true); return; }
    doSubmit();
  };

  // Gom câu thành nhóm hiển thị (section; dãy câu lưới CLO)
  const groups = useMemo(() => buildGroups(questions), [questions]);

  if (state.kind === "loading") return <Shell><div className="py-20 text-center text-muted" role="status">Đang mở phiếu…</div></Shell>;

  if (state.kind === "unavailable" || state.kind === "error") {
    return (
      <Shell>
        <div className="rounded-3xl bg-white p-6 text-center shadow-soft ring-1 ring-slate-200">
          <div className="mx-auto mb-3 grid size-14 place-items-center rounded-full bg-amber-50 text-amber-600"><AlertTriangle className="size-7" /></div>
          <h1 className="text-lg font-bold">{state.kind === "unavailable" ? "Không mở được phiếu" : "Có lỗi xảy ra"}</h1>
          <p className="mt-2 text-sm text-muted">{state.message}</p>
          {state.kind === "error" && <Button variant="outline" className="mt-4" onClick={load} icon={<RotateCcw className="size-4" />}>Thử lại</Button>}
          <div className="mt-6 text-left"><CodeForm /></div>
        </div>
      </Shell>
    );
  }

  if (state.kind === "thanks") {
    const s = state.data.survey;
    return (
      <Shell appName={s.app_name}>
        <div className="rounded-3xl bg-white p-8 text-center shadow-soft ring-1 ring-slate-200">
          <div className="mx-auto mb-4 grid size-16 place-items-center rounded-full bg-emerald-50 text-emerald-600"><CheckCircle2 className="size-9" /></div>
          <h1 className="text-2xl font-extrabold">Cảm ơn bạn!</h1>
          <p className="mt-3 text-body">{s.thanks_text || "Giảng viên sẽ đọc tất cả góp ý và điều chỉnh ở buổi sau."}</p>
          <p className="mt-4 rounded-2xl bg-brand-50 p-4 text-sm text-brand-900">Góp ý của bạn sẽ được dùng để điều chỉnh buổi học sau.</p>
          {s.allow_resubmit && (
            <Button variant="outline" className="mt-5" onClick={() => { setAnswers({}); setAlready(true); startedAt.current = Date.now(); setState({ kind: "ready", data: state.data }); }}>
              Gửi thêm góp ý
            </Button>
          )}
        </div>
      </Shell>
    );
  }

  const s = state.data.survey;
  if (already && !s.allow_resubmit) {
    return (
      <Shell appName={s.app_name}>
        <div className="rounded-3xl bg-white p-8 text-center shadow-soft ring-1 ring-slate-200">
          <div className="mx-auto mb-4 grid size-16 place-items-center rounded-full bg-emerald-50 text-emerald-600"><CheckCircle2 className="size-9" /></div>
          <h1 className="text-xl font-bold">Bạn đã gửi phản hồi cho phiếu này</h1>
          <p className="mt-2 text-sm text-muted">Bạn đã gửi phản hồi cho phiếu này trên thiết bị này. Cảm ơn bạn!</p>
        </div>
      </Shell>
    );
  }

  const pct = questions.length ? Math.round((answeredCount / questions.length) * 100) : 0;
  let qNo = 0;

  return (
    <Shell appName={s.app_name}>
      {/* Đầu phiếu */}
      <div className="overflow-hidden rounded-3xl bg-white shadow-soft ring-1 ring-slate-200">
        <div className="hero-pattern px-5 py-5 text-white">
          <p className="text-xs font-bold uppercase tracking-wider text-brand-200">{s.course_code} · {s.course_name}</p>
          <h1 className="mt-1 text-xl font-extrabold leading-snug text-white">{s.title}</h1>
          <p className="mt-2 text-sm text-brand-100">{questions.length} câu · khoảng {s.estimated_minutes} phút</p>
        </div>
        <div className="space-y-3 p-5">
          {already && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Bạn đã gửi phiếu này trên thiết bị này. Bạn có thể gửi thêm góp ý.</p>}
          {s.intro_text && <p className="text-body">{s.intro_text}</p>}
          <div className="flex gap-3 rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-900">
            <ShieldCheck className="mt-0.5 size-5 shrink-0 text-emerald-600" aria-hidden />
            <div><p className="font-bold">{vi.anonymity.title}</p><p className="mt-0.5">{vi.anonymity.body}</p></div>
          </div>
        </div>
      </div>

      {/* Thanh tiến độ */}
      <div className="sticky top-0 z-10 -mx-4 mt-4 bg-surface/95 px-4 py-2 backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuenow={answeredCount} aria-valuemin={0} aria-valuemax={questions.length} aria-label="Tiến độ trả lời">
            <div className="h-full rounded-full bg-brand-700 transition-all" style={{ width: `${pct}%` }} />
          </div>
          <span className="text-xs font-bold text-muted">{answeredCount}/{questions.length}</span>
        </div>
      </div>

      {/* Câu hỏi */}
      <div className="mt-2 space-y-4">
        {groups.map((g, gi) => (
          <section key={gi} className="space-y-4">
            {g.section && <h2 className="px-1 pt-2 text-sm font-bold uppercase tracking-wide text-brand-700">{g.section}</h2>}
            {g.items.map((item, ii) => {
              if (item.grid) {
                const start = qNo + 1;
                qNo += item.questions.length;
                return <GridBlock key={ii} startNo={start} questions={item.questions} answers={answers} setAns={setAns} />;
              }
              const q = item.questions[0];
              qNo += 1;
              return <QuestionCard key={q.id} no={qNo} q={q} a={answers[q.id]} setAns={setAns} />;
            })}
          </section>
        ))}
      </div>

      {/* Honeypot – ẩn với người dùng */}
      <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}>
        <label>Website<input ref={honeypot} type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" /></label>
      </div>

      {/* Nút gửi dính đáy */}
      <div className="sticky bottom-0 z-10 -mx-4 mt-6 border-t border-slate-200 bg-white/95 px-4 pb-[max(env(safe-area-inset-bottom),12px)] pt-3 backdrop-blur">
        {sendErr && <p className="mb-2 text-center text-sm font-medium text-red-600" role="alert">{sendErr}</p>}
        <Button size="lg" variant="accent" className="w-full" onClick={onSubmit} loading={sending} icon={<Send className="size-5" />}>
          Gửi phản hồi
        </Button>
      </div>

      <Modal open={confirmEmpty} onClose={() => setConfirmEmpty(false)} title="Bạn chưa trả lời câu nào"
        footer={<Button onClick={() => setConfirmEmpty(false)}>Quay lại trả lời</Button>}>
        <p className="text-sm">Hãy trả lời ít nhất một câu để gửi phản hồi. Bạn có thể bỏ qua những câu không muốn trả lời.</p>
      </Modal>
    </Shell>
  );
}

type Item = { grid: boolean; questions: PublicQuestion[] };
function buildGroups(qs: PublicQuestion[]) {
  const groups: { section?: string; items: Item[] }[] = [];
  for (const q of qs) {
    let g = groups[groups.length - 1];
    if (!g || (q.section ?? "") !== (g.section ?? "")) { g = { section: q.section, items: [] }; groups.push(g); }
    const last = g.items[g.items.length - 1];
    if (q.grid && last?.grid && last.questions[0].help_text === q.help_text) last.questions.push(q);
    else g.items.push({ grid: !!q.grid, questions: [q] });
  }
  return groups;
}

function Shell({ children, appName = vi.appName }: { children: React.ReactNode; appName?: string }) {
  return (
    <div className="flex min-h-dvh flex-col bg-surface">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-xl items-center gap-3 px-4 py-3">
          <Link to="/" className="flex items-center gap-2.5">
            <ApagLogo className="size-9 rounded-xl" />
            <span className="leading-tight">
              <span className="block text-sm font-extrabold text-ink">{appName}</span>
              <span className="block text-[11px] text-muted">{vi.slogan}</span>
            </span>
          </Link>
          <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700"><Lock className="size-3" /> Ẩn danh</span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-5">{children}</main>
      <Footer />
    </div>
  );
}

function QuestionCard({ no, q, a, setAns }: { no: number; q: PublicQuestion; a?: Ans; setAns: (id: string, p: Partial<Ans> | null) => void }) {
  const labelId = `q-${q.id}`;
  return (
    <div className="rounded-3xl bg-white p-5 shadow-soft ring-1 ring-slate-200/80">
      <p id={labelId} className="font-semibold leading-snug text-ink"><span className="mr-1 text-brand-700">{no}.</span>{q.text}</p>
      {q.help_text && q.type !== "open_text" && <p className="mt-1 text-sm text-muted">{q.help_text}</p>}
      <div className="mt-4">
        {q.type === "likert5" && <LikertInput q={q} value={a?.likert} onChange={(v) => setAns(q.id, v == null ? null : { likert: v })} labelledBy={labelId} />}
        {(q.type === "single_choice" || q.type === "multi_choice") && <ChoiceInput q={q} a={a} setAns={setAns} labelledBy={labelId} />}
        {q.type === "open_text" && <OpenInput q={q} value={a?.text ?? ""} onChange={(t) => setAns(q.id, t ? { text: t } : null)} labelledBy={labelId} />}
      </div>
    </div>
  );
}

export function LikertInput({ q, value, onChange, labelledBy, compact }: { q: PublicQuestion; value?: number; onChange: (v: number | undefined) => void; labelledBy: string; compact?: boolean }) {
  const labels = q.likert_labels?.length === 5 ? q.likert_labels : DEFAULT_LIKERT;
  return (
    <div>
      <div role="radiogroup" aria-labelledby={labelledBy} className="grid grid-cols-5 gap-2">
        {[1, 2, 3, 4, 5].map((v) => {
          const on = value === v;
          return (
            <button key={v} type="button" role="radio" aria-checked={on} aria-label={`${v} – ${labels[v - 1]}`}
              onClick={() => onChange(on ? undefined : v)}
              className={cn("flex flex-col items-center justify-center rounded-2xl border-2 font-bold transition-all",
                compact ? "h-11 text-base" : "min-h-14 py-2 text-lg",
                on ? "border-brand-700 bg-brand-700 text-white shadow-md" : "border-slate-200 bg-white text-ink hover:border-brand-200 hover:bg-brand-50")}>
              {v}
              {!compact && <span className={cn("mt-0.5 hidden px-1 text-center text-[10px] font-medium leading-tight sm:block", on ? "text-brand-100" : "text-muted")}>{labels[v - 1]}</span>}
            </button>
          );
        })}
      </div>
      {!compact && (
        <div className="mt-2 flex justify-between text-xs text-muted sm:hidden">
          <span>1 = {labels[0]}</span><span>5 = {labels[4]}</span>
        </div>
      )}
      {value != null && !compact && <p className="mt-2 text-xs text-muted">Bạn chọn: <b className="text-ink">{labels[value - 1]}</b> · chạm lại để bỏ chọn</p>}
    </div>
  );
}

function GridBlock({ startNo, questions, answers, setAns }: { startNo: number; questions: PublicQuestion[]; answers: Record<string, Ans>; setAns: (id: string, p: Partial<Ans> | null) => void }) {
  const head = questions[0];
  const labels = head.likert_labels?.length === 5 ? head.likert_labels : DEFAULT_LIKERT;
  return (
    <div className="rounded-3xl bg-white p-5 shadow-soft ring-1 ring-slate-200/80">
      <p className="font-semibold text-ink"><span className="mr-1 text-brand-700">{startNo}–{startNo + questions.length - 1}.</span>{head.help_text}</p>
      <p className="mt-1 text-xs text-muted">1 = {labels[0]} · 5 = {labels[4]}</p>
      <div className="mt-4 space-y-4">
        {questions.map((q) => (
          <div key={q.id}>
            <p id={`q-${q.id}`} className="mb-2 text-sm font-medium text-body">{q.text}</p>
            <LikertInput q={q} compact value={answers[q.id]?.likert} onChange={(v) => setAns(q.id, v == null ? null : { likert: v })} labelledBy={`q-${q.id}`} />
          </div>
        ))}
      </div>
    </div>
  );
}

function ChoiceInput({ q, a, setAns, labelledBy }: { q: PublicQuestion; a?: Ans; setAns: (id: string, p: Partial<Ans> | null) => void; labelledBy: string }) {
  const multi = q.type === "multi_choice";
  const chosen = a?.choices ?? [];
  const max = multi ? (q.max_choices ?? 99) : 1;
  const opts = [...(q.options ?? []), ...(q.allow_other ? [{ value: "__other__", label: "Khác (ghi rõ)" }] : [])];
  const toggle = (v: string) => {
    let next: string[];
    if (!multi) next = chosen[0] === v ? [] : [v];
    else if (chosen.includes(v)) next = chosen.filter((x) => x !== v);
    else if (v === "none") next = ["none"];
    else next = [...chosen.filter((x) => x !== "none"), v];
    if (next.length > max) return;
    const other = next.includes("__other__") ? a?.other : undefined;
    if (next.length === 0 && !other) setAns(q.id, null);
    else setAns(q.id, { choices: next, other });
  };
  return (
    <div role={multi ? "group" : "radiogroup"} aria-labelledby={labelledBy}>
      {multi && q.max_choices && <p className="mb-2 text-xs text-muted">Chọn tối đa {q.max_choices} ({chosen.length}/{q.max_choices})</p>}
      <div className="grid gap-2">
        {opts.map((o) => {
          const on = chosen.includes(o.value);
          const disabled = !on && multi && chosen.length >= max;
          return (
            <button key={o.value} type="button" role={multi ? "checkbox" : "radio"} aria-checked={on} disabled={disabled}
              onClick={() => toggle(o.value)}
              className={cn("flex min-h-12 items-center gap-3 rounded-2xl border-2 px-4 py-2.5 text-left text-[15px] transition-all",
                on ? "border-brand-700 bg-brand-50 font-semibold text-brand-900" : "border-slate-200 bg-white text-body hover:border-brand-200",
                disabled && "opacity-40")}>
              <span className={cn("grid size-5 shrink-0 place-items-center border-2", multi ? "rounded-md" : "rounded-full",
                on ? "border-brand-700 bg-brand-700" : "border-slate-300")}>
                {on && <span className={cn("bg-white", multi ? "size-2 rounded-sm" : "size-2 rounded-full")} />}
              </span>
              {o.label}
            </button>
          );
        })}
      </div>
      {chosen.includes("__other__") && (
        <input
          className="mt-2 h-12 w-full rounded-2xl border-2 border-slate-200 px-4 text-[15px] focus:border-brand-600 focus:outline-none"
          placeholder="Ghi rõ lựa chọn khác (không ghi thông tin cá nhân)" maxLength={200}
          value={a?.other ?? ""} onChange={(e) => setAns(q.id, { choices: chosen, other: e.target.value })} aria-label="Lựa chọn khác"
        />
      )}
    </div>
  );
}

function OpenInput({ q, value, onChange, labelledBy }: { q: PublicQuestion; value: string; onChange: (t: string) => void; labelledBy: string }) {
  const max = q.max_length ?? 1000;
  return (
    <div>
      <textarea
        aria-labelledby={labelledBy} value={value} maxLength={max} rows={4}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Viết góp ý của bạn…"
        className="w-full rounded-2xl border-2 border-slate-200 p-3 text-[15px] focus:border-brand-600 focus:outline-none"
      />
      <div className="mt-1 flex items-start justify-between gap-3 text-xs text-muted">
        <span className="inline-flex items-start gap-1"><Info className="mt-0.5 size-3.5 shrink-0" /> Đừng ghi tên, số điện thoại hay mã sinh viên.</span>
        <span className="shrink-0 tabular-nums">{value.length}/{max}</span>
      </div>
    </div>
  );
}
