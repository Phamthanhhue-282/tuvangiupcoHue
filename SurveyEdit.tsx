import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowDown, ArrowLeft, ArrowUp, Plus, QrCode, Save, Trash2, Search } from "lucide-react";
import { Badge, Button, Card, CardHeader, Checkbox, Field, Input, Modal, PageHeader, Select, Spinner, Textarea } from "@/components/ui";
import { supabase, rpc } from "@/lib/supabase";
import { fromLocalInput, toLocalInput } from "@/lib/format";
import { vi } from "@/i18n/vi";
import { useAdmin } from "../context";
import { run, useAction, useTable, type ClassRow, type Question, type Survey, type SurveyQuestion } from "../data";

const LIMIT: Record<string, number> = { A: 7, B: 9, C: 12 };

export default function SurveyEdit() {
  const { id = "" } = useParams();
  const { settings } = useAdmin();
  const qc = useQueryClient();
  const nav = useNavigate();
  const survey = useTable<Survey & { classes: ClassRow }>(["survey", id], () => supabase.from("surveys").select("*, classes(*)").eq("id", id).single());
  const qs = useTable<SurveyQuestion[]>(["survey-questions", id], () => supabase.from("survey_questions").select("*").eq("survey_id", id).order("sort_order"));
  const [meta, setMeta] = useState({ title: "", intro_text: "", thanks_text: "", max_responses: "", allow_resubmit: false });
  const [timing, setTiming] = useState({ mode: "now", opens: toLocalInput(new Date(Date.now() + 3600e3)), hours: 24 });
  const [bank, setBank] = useState(false);

  useEffect(() => {
    const s = survey.data;
    if (!s) return;
    setMeta({ title: s.title, intro_text: s.intro_text ?? "", thanks_text: s.thanks_text ?? "", max_responses: s.max_responses?.toString() ?? "", allow_resubmit: s.allow_resubmit });
    setTiming((t) => ({ ...t, hours: s.kind === "A" ? settings.default_hours_a : s.kind === "B" ? settings.default_hours_b : settings.default_hours_c }));
  }, [survey.data, settings]);

  const list = qs.data ?? [];
  const inv = () => qc.invalidateQueries({ queryKey: ["survey-questions", id] });

  const saveMeta = async () => {
    const mr = meta.max_responses ? Number(meta.max_responses) : null;
    if (mr !== null && (!Number.isInteger(mr) || mr < 1)) throw new Error("Trần phản hồi phải là số nguyên dương.");
    if (!meta.title.trim()) throw new Error("Tiêu đề không được để trống.");
    await run(supabase.from("surveys").update({
      title: meta.title.trim().slice(0, 200), intro_text: meta.intro_text.trim() || null, thanks_text: meta.thanks_text.trim() || null,
      max_responses: mr, allow_resubmit: meta.allow_resubmit,
    }).eq("id", id));
  };
  const save = useAction(saveMeta, { success: "Đã lưu bản nháp", invalidate: [["survey", id], ["surveys"]] });
  const publish = useAction(async () => {
    await saveMeta();
    const opens = timing.mode === "now" ? new Date() : new Date(fromLocalInput(timing.opens));
    const closes = new Date(opens.getTime() + timing.hours * 3600e3);
    return rpc<{ status: string }>("publish_survey", { p_id: id, p_opens_at: timing.mode === "now" ? null : opens.toISOString(), p_closes_at: closes.toISOString() });
  }, { success: "Đã phát hành khảo sát", invalidate: [["surveys"], ["dashboard"], ["survey", id]], onSuccess: () => nav(`/app/surveys/${id}/present`) });

  const move = useAction(async ({ i, dir }: { i: number; dir: -1 | 1 }) => {
    const a = list[i], b = list[i + dir];
    if (!a || !b) return;
    await run(supabase.from("survey_questions").update({ sort_order: b.sort_order }).eq("id", a.id));
    await run(supabase.from("survey_questions").update({ sort_order: a.sort_order }).eq("id", b.id));
  }, { onSuccess: inv });
  const remove = useAction(async (q: SurveyQuestion) => { await run(supabase.from("survey_questions").delete().eq("id", q.id)); }, { onSuccess: inv });

  if (survey.isLoading || qs.isLoading) return <Spinner />;
  const s = survey.data;
  if (!s) return <Navigate to="/app/surveys" replace />;
  if (s.status !== "draft") return <Navigate to={`/app/surveys/${id}/results`} replace />;
  const limit = LIMIT[s.kind];
  const over = list.length > limit;
  const minutes = Math.max(1, Math.ceil(list.length / 3.5));

  return (
    <>
      <PageHeader back={<Link to="/app/surveys" className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><ArrowLeft className="size-4" /> Khảo sát</Link>}
        title="Soạn khảo sát" subtitle={`Bước 2–3/3 · ${s.classes.display_name} · Phiếu ${s.kind} (${vi.kinds[s.kind]})`}
        actions={<>
          <Button variant="outline" icon={<Save className="size-4" />} loading={save.isPending} onClick={() => save.mutate()}>Lưu nháp</Button>
          <Button variant="accent" icon={<QrCode className="size-4" />} loading={publish.isPending} disabled={list.length === 0} onClick={() => publish.mutate()}>Phát hành & chiếu QR</Button>
        </>} />

      <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
        <Card>
          <CardHeader title={`Câu hỏi (${list.length})`} subtitle={`Ước tính khoảng ${minutes} phút`}
            actions={<Button size="sm" variant="soft" icon={<Plus className="size-4" />} onClick={() => setBank(true)}>Thêm từ ngân hàng</Button>} />
          {over && (
            <div className="mx-5 mt-4 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" /> Phiếu {s.kind} nên có tối đa {limit} câu (hiện {list.length}). Phiếu ngắn giúp tăng tỉ lệ phản hồi.
            </div>
          )}
          <ol className="divide-y divide-slate-100">
            {list.map((q, i) => (
              <li key={q.id} className="flex items-start gap-3 px-5 py-3">
                <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-brand-50 text-sm font-bold text-brand-800">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  {q.section && (i === 0 || list[i - 1].section !== q.section) && <p className="text-xs font-bold uppercase tracking-wide text-brand-700">{q.section}</p>}
                  <p className="text-[15px] text-ink">{q.outcome_id && <span className="text-muted">{q.help_text} → </span>}{q.text}</p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <Badge>{vi.qTypes[q.type]}</Badge><Badge tone="sky">{vi.criteria[q.criterion]}</Badge>
                    {q.options && q.options.length > 0 && <span className="text-xs text-muted">{q.options.map((o) => o.label).join(" · ")}{q.allow_other ? " · Khác" : ""}</span>}
                  </div>
                </div>
                <div className="flex shrink-0">
                  <Button variant="ghost" size="sm" aria-label="Lên" disabled={i === 0} onClick={() => move.mutate({ i, dir: -1 })}><ArrowUp className="size-4" /></Button>
                  <Button variant="ghost" size="sm" aria-label="Xuống" disabled={i === list.length - 1} onClick={() => move.mutate({ i, dir: 1 })}><ArrowDown className="size-4" /></Button>
                  <Button variant="ghost" size="sm" aria-label="Bỏ câu" onClick={() => remove.mutate(q)}><Trash2 className="size-4 text-red-600" /></Button>
                </div>
              </li>
            ))}
          </ol>
        </Card>

        <div className="space-y-5">
          <Card className="p-5">
            <h3 className="font-bold">Thời gian</h3>
            <div className="mt-3 flex gap-2">
              <Button size="sm" variant={timing.mode === "now" ? "primary" : "outline"} onClick={() => setTiming({ ...timing, mode: "now" })}>Mở ngay</Button>
              <Button size="sm" variant={timing.mode === "later" ? "primary" : "outline"} onClick={() => setTiming({ ...timing, mode: "later" })}>Hẹn giờ</Button>
            </div>
            {timing.mode === "later" && <Field label="Mở lúc" className="mt-3"><Input type="datetime-local" value={timing.opens} onChange={(e) => setTiming({ ...timing, opens: e.target.value })} /></Field>}
            <Field label="Đóng sau" className="mt-3">
              <Select value={timing.hours} onChange={(e) => setTiming({ ...timing, hours: Number(e.target.value) })}>
                {[1, 2, 6, 12, 24, 48, 72, 120, 168, 336].map((h) => <option key={h} value={h}>{h < 24 ? `${h} giờ` : `${h / 24} ngày`}</option>)}
                {![1, 2, 6, 12, 24, 48, 72, 120, 168, 336].includes(timing.hours) && <option value={timing.hours}>{timing.hours} giờ</option>}
              </Select>
            </Field>
            <Field label="Trần số phản hồi" className="mt-3" hint={s.classes.expected_size ? `Mặc định 1,5 × sĩ số = ${Math.ceil(s.classes.expected_size * 1.5)}` : "Để trống = không giới hạn"}>
              <Input type="number" min={1} value={meta.max_responses} onChange={(e) => setMeta({ ...meta, max_responses: e.target.value })} />
            </Field>
            <div className="mt-3"><Checkbox label="Cho phép “Gửi thêm góp ý” trên cùng thiết bị" checked={meta.allow_resubmit} onChange={(v) => setMeta({ ...meta, allow_resubmit: v })} /></div>
          </Card>
          <Card className="space-y-3 p-5">
            <Field label="Tiêu đề"><Input value={meta.title} maxLength={200} onChange={(e) => setMeta({ ...meta, title: e.target.value })} /></Field>
            <Field label="Lời mở đầu"><Textarea value={meta.intro_text} onChange={(e) => setMeta({ ...meta, intro_text: e.target.value })} /></Field>
            <Field label="Lời cảm ơn"><Textarea value={meta.thanks_text} onChange={(e) => setMeta({ ...meta, thanks_text: e.target.value })} /></Field>
            <p className="text-xs text-muted">Trang phiếu luôn hiển thị khối cam kết ẩn danh.</p>
          </Card>
        </div>
      </div>
      {bank && <BankPicker survey={s} existing={list} onClose={() => setBank(false)} onAdded={() => { setBank(false); inv(); }} />}
    </>
  );
}

function BankPicker({ survey, existing, onClose, onAdded }: { survey: Survey & { classes: ClassRow }; existing: SurveyQuestion[]; onClose: () => void; onAdded: () => void }) {
  const bank = useTable<Question[]>(["questions"], () => supabase.from("questions").select("*").eq("is_archived", false).order("code"));
  const [search, setSearch] = useState("");
  const [scopeOnly, setScopeOnly] = useState(true);
  const [picked, setPicked] = useState<string[]>([]);
  const used = new Set(existing.map((e) => e.source_question_id));
  const items = useMemo(() => (bank.data ?? []).filter((q) =>
    (!scopeOnly || q.scopes.includes(survey.kind)) && (!search || q.text.toLowerCase().includes(search.toLowerCase()) || q.code?.toLowerCase().includes(search.toLowerCase()))), [bank.data, scopeOnly, search, survey.kind]);

  const add = useAction(async () => {
    let order = existing.reduce((m, q) => Math.max(m, q.sort_order), 0);
    const rows: Record<string, unknown>[] = [];
    for (const qid of picked) {
      const q = bank.data!.find((x) => x.id === qid)!;
      const base = { survey_id: survey.id, source_question_id: q.id, section: null, help_text: q.help_text, type: q.type, likert_labels: q.likert_labels,
        options: q.options, allow_other: q.allow_other, max_choices: q.max_choices, max_length: q.max_length, criterion: q.criterion, reverse_scored: q.reverse_scored };
      if (q.uses_outcomes) {
        const outs = await run(supabase.from("learning_outcomes").select("*").eq("course_id", survey.classes.course_id).order("sort_order").limit(6)) as { id: string; code: string; content: string }[];
        for (const o of outs) rows.push({ ...base, outcome_id: o.id, text: `${o.code}: ${o.content}`.slice(0, 300), help_text: q.text, sort_order: ++order });
        continue;
      }
      let options = q.options;
      if (q.options_source === "chapter_topics" && survey.chapter_id) {
        const t = await run(supabase.from("topics").select("title").eq("chapter_id", survey.chapter_id).order("sort_order")) as { title: string }[];
        options = [...t.map((x, i) => ({ value: `topic_${i + 1}`, label: x.title })), ...(q.options ?? [])];
      } else if (q.options_source === "course_chapters") {
        const c = await run(supabase.from("chapters").select("chapter_no,title").eq("course_id", survey.classes.course_id).order("chapter_no")) as { chapter_no: number; title: string }[];
        options = [...c.map((x) => ({ value: `chapter_${x.chapter_no}`, label: `Chương ${x.chapter_no}: ${x.title}` })), ...(q.options ?? [])];
      }
      rows.push({ ...base, options, text: q.text, sort_order: ++order });
    }
    if (rows.length) await run(supabase.from("survey_questions").insert(rows));
  }, { success: "Đã thêm câu hỏi", onSuccess: onAdded });

  return (
    <Modal open onClose={onClose} title="Thêm câu hỏi từ ngân hàng" wide
      footer={<><Button variant="outline" onClick={onClose}>Hủy</Button><Button disabled={!picked.length} loading={add.isPending} onClick={() => add.mutate()}>Thêm {picked.length || ""} câu</Button></>}>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="relative flex-1"><Search className="absolute left-3 top-3 size-4 text-muted" /><Input className="pl-9" placeholder="Tìm câu hỏi…" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <Checkbox label={`Chỉ câu dùng cho phiếu ${survey.kind}`} checked={scopeOnly} onChange={setScopeOnly} />
      </div>
      {bank.isLoading ? <Spinner /> : (
        <ul className="max-h-[50vh] divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
          {items.map((q) => (
            <li key={q.id} className="flex items-start gap-3 px-3 py-2.5">
              <input type="checkbox" className="mt-1 size-4 accent-brand-700" checked={picked.includes(q.id)} aria-label={q.text}
                onChange={(e) => setPicked(e.target.checked ? [...picked, q.id] : picked.filter((x) => x !== q.id))} />
              <div className="min-w-0 flex-1">
                <p className="text-sm text-ink">{q.code && <b className="mr-1">{q.code}</b>}{q.text}</p>
                <div className="mt-0.5 flex flex-wrap gap-1"><Badge>{vi.qTypes[q.type]}</Badge><Badge tone="sky">{vi.criteria[q.criterion]}</Badge>{used.has(q.id) && <Badge tone="amber">Đã có trong phiếu</Badge>}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
