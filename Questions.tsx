import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Archive, ArchiveRestore, ArrowDown, ArrowUp, Library, Pencil, Plus, Search, Trash2, AlertTriangle } from "lucide-react";
import { Badge, Button, Card, Checkbox, EmptyState, Field, Input, Modal, PageHeader, Select, Spinner, Table, Td, Textarea, Th } from "@/components/ui";
import { supabase, rpc } from "@/lib/supabase";
import { DEFAULT_LIKERT, vi } from "@/i18n/vi";
import { LikertInput } from "@/public/SurveyPage";
import { useAdmin } from "../context";
import { run, useAction, useTable, type Question } from "../data";

type Usage = { question_id: string; survey_count: number; has_responses: boolean };
const LIKERT_PRESETS: Record<string, string[]> = {
  "Đồng ý (L5-DY)": DEFAULT_LIKERT,
  "Mức độ (L5-MD)": ["Rất thấp", "Thấp", "Trung bình", "Cao", "Rất cao"],
  "Chất lượng (L5-CL)": ["Rất kém", "Kém", "Trung bình", "Tốt", "Rất tốt"],
};

export default function Questions() {
  const q = useTable<Question[]>(["questions", "all"], () => supabase.from("questions").select("*").order("code", { nullsFirst: false }));
  const usage = useQuery({ queryKey: ["question-usage"], queryFn: () => rpc<Usage[]>("get_question_usage") });
  const [f, setF] = useState({ search: "", type: "", criterion: "", scope: "", archived: false });
  const [form, setForm] = useState<Partial<Question> | null>(null);
  const use = useMemo(() => Object.fromEntries((usage.data ?? []).map((u) => [u.question_id, u])), [usage.data]);
  const list = (q.data ?? []).filter((x) =>
    x.is_archived === f.archived && (!f.type || x.type === f.type) && (!f.criterion || x.criterion === f.criterion) &&
    (!f.scope || x.scopes.includes(f.scope)) &&
    (!f.search || x.text.toLowerCase().includes(f.search.toLowerCase()) || (x.code ?? "").toLowerCase().includes(f.search.toLowerCase())));
  const toggleArchive = useAction(async (x: Question) => { await run(supabase.from("questions").update({ is_archived: !x.is_archived }).eq("id", x.id)); },
    { success: "Đã cập nhật", invalidate: [["questions"]] });

  return (
    <>
      <PageHeader title="Ngân hàng câu hỏi" subtitle="4 loại câu: thang 5 mức, chọn một, chọn nhiều, câu mở. Câu đã có dữ liệu sẽ được lưu thành phiên bản mới."
        actions={<Button icon={<Plus className="size-4" />} onClick={() => setForm({ type: "likert5", likert_labels: DEFAULT_LIKERT, criterion: "clarity", scopes: ["A"], max_length: 1000, allow_other: false, reverse_scored: false })}>Thêm câu hỏi</Button>} />
      <Card className="mb-4 p-4">
        <div className="grid gap-3 md:grid-cols-[2fr_1fr_1fr_1fr_auto]">
          <div className="relative"><Search className="absolute left-3 top-3.5 size-4 text-muted" /><Input className="pl-9" placeholder="Tìm theo nội dung hoặc mã…" value={f.search} onChange={(e) => setF({ ...f, search: e.target.value })} /></div>
          <Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} aria-label="Loại"><option value="">Mọi loại</option>{Object.entries(vi.qTypes).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
          <Select value={f.criterion} onChange={(e) => setF({ ...f, criterion: e.target.value })} aria-label="Tiêu chí"><option value="">Mọi tiêu chí</option>{Object.entries(vi.criteria).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
          <Select value={f.scope} onChange={(e) => setF({ ...f, scope: e.target.value })} aria-label="Phạm vi"><option value="">Mọi phạm vi</option>{["A", "B", "C"].map((k) => <option key={k} value={k}>Phiếu {k}</option>)}</Select>
          <div className="flex items-center"><Checkbox label="Đã lưu trữ" checked={f.archived} onChange={(v) => setF({ ...f, archived: v })} /></div>
        </div>
      </Card>
      <Card>
        {q.isLoading ? <Spinner /> : list.length === 0 ? <EmptyState icon={<Library />} title="Không có câu hỏi phù hợp" /> : (
          <Table>
            <thead><tr><Th>Mã</Th><Th>Nội dung</Th><Th>Loại</Th><Th>Tiêu chí</Th><Th>Phạm vi</Th><Th>Đã dùng</Th><Th></Th></tr></thead>
            <tbody>
              {list.map((x) => (
                <tr key={x.id} className="hover:bg-slate-50">
                  <Td className="font-mono text-xs font-bold">{x.code ?? "–"}{x.version > 1 && <span className="ml-1 text-muted">v{x.version}</span>}</Td>
                  <Td className="max-w-md">{x.text}{x.uses_outcomes && <Badge tone="sky" className="ml-1">lặp theo CLO</Badge>}{x.reverse_scored && <Badge className="ml-1">đảo chiều</Badge>}</Td>
                  <Td>{vi.qTypes[x.type]}</Td>
                  <Td><Badge tone="sky">{vi.criteria[x.criterion]}</Badge></Td>
                  <Td>{x.scopes.join(", ")}</Td>
                  <Td>{use[x.id]?.survey_count ?? 0}{use[x.id]?.has_responses && <Badge tone="amber" className="ml-1">có dữ liệu</Badge>}</Td>
                  <Td className="whitespace-nowrap text-right">
                    <Button size="sm" variant="ghost" aria-label="Sửa" onClick={() => setForm(x)}><Pencil className="size-4" /></Button>
                    <Button size="sm" variant="ghost" aria-label={x.is_archived ? "Khôi phục" : "Lưu trữ"} onClick={() => toggleArchive.mutate(x)}>{x.is_archived ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}</Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {form && <QuestionForm q={form} locked={!!(form.id && use[form.id]?.has_responses)} onClose={() => setForm(null)} />}
    </>
  );
}

function QuestionForm({ q, locked, onClose }: { q: Partial<Question>; locked: boolean; onClose: () => void }) {
  const { profile } = useAdmin();
  const [f, setF] = useState<Partial<Question>>({ ...q, options: q.options ?? [], likert_labels: q.likert_labels ?? DEFAULT_LIKERT });
  const [err, setErr] = useState<string | null>(null);
  const set = (p: Partial<Question>) => setF({ ...f, ...p });

  const save = useAction(async () => {
    setErr(null);
    if (!f.text?.trim()) { setErr("Vui lòng nhập nội dung câu hỏi."); throw new Error("Thiếu nội dung câu hỏi."); }
    if (f.text.length > 300) throw new Error("Nội dung tối đa 300 ký tự.");
    if (!f.scopes?.length) throw new Error("Chọn ít nhất một phạm vi (A/B/C).");
    const isChoice = f.type === "single_choice" || f.type === "multi_choice";
    const opts = (f.options ?? []).filter((o) => o.label.trim()).map((o, i) => ({ value: o.value || `opt_${i + 1}`, label: o.label.trim() }));
    if (isChoice && opts.length < 2 && !f.options_source) throw new Error("Câu lựa chọn cần ít nhất 2 phương án.");
    if (new Set(opts.map((o) => o.value)).size !== opts.length) throw new Error("Giá trị phương án bị trùng.");
    const row = {
      code: f.code?.trim() || null, text: f.text.trim(), help_text: f.help_text?.trim() || null, type: f.type,
      likert_labels: f.type === "likert5" ? f.likert_labels : null, options: isChoice ? opts : null,
      options_source: isChoice ? f.options_source ?? null : null,
      allow_other: isChoice ? !!f.allow_other : false, max_choices: f.type === "multi_choice" ? f.max_choices || null : null,
      max_length: f.type === "open_text" ? Math.min(1000, Math.max(10, Number(f.max_length) || 1000)) : 1000,
      criterion: f.criterion, scopes: f.scopes, reverse_scored: f.type === "likert5" ? !!f.reverse_scored : false,
      uses_outcomes: f.type === "likert5" ? !!f.uses_outcomes : false,
    };
    if (f.id && locked) await rpc("new_question_version", { p_id: f.id, p_patch: row });
    else if (f.id) await run(supabase.from("questions").update(row).eq("id", f.id));
    else await run(supabase.from("questions").insert({ ...row, owner_id: profile.id }));
  }, { success: locked ? "Đã tạo phiên bản mới" : "Đã lưu câu hỏi", invalidate: [["questions"], ["question-usage"]], onSuccess: onClose });

  const moveOpt = (i: number, d: -1 | 1) => { const o = [...(f.options ?? [])]; [o[i], o[i + d]] = [o[i + d], o[i]]; set({ options: o }); };

  return (
    <Modal open onClose={onClose} wide title={f.id ? "Sửa câu hỏi" : "Thêm câu hỏi"}
      footer={<><Button variant="outline" onClick={onClose}>Hủy</Button><Button loading={save.isPending} onClick={() => save.mutate()}>{locked ? "Lưu thành phiên bản mới" : "Lưu"}</Button></>}>
      {locked && <div className="mb-4 flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900"><AlertTriangle className="mt-0.5 size-4 shrink-0" />Câu này đã có dữ liệu – lưu sẽ tạo phiên bản mới, khảo sát cũ vẫn giữ nội dung cũ.</div>}
      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Mã"><Input value={f.code ?? ""} onChange={(e) => set({ code: e.target.value })} placeholder="VD: A12" /></Field>
          <Field label="Loại câu">
            <Select value={f.type} onChange={(e) => set({ type: e.target.value })}>{Object.entries(vi.qTypes).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
          </Field>
          <Field label="Nội dung câu hỏi" required className="sm:col-span-2" error={err} hint={`${f.text?.length ?? 0}/300`}><Textarea maxLength={300} value={f.text ?? ""} onChange={(e) => set({ text: e.target.value })} /></Field>
          <Field label="Mô tả phụ" className="sm:col-span-2"><Input maxLength={300} value={f.help_text ?? ""} onChange={(e) => set({ help_text: e.target.value })} /></Field>
          <Field label="Nhóm tiêu chí">
            <Select value={f.criterion} onChange={(e) => set({ criterion: e.target.value })}>{Object.entries(vi.criteria).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
          </Field>
          <div>
            <p className="mb-1.5 text-sm font-semibold">Phạm vi dùng</p>
            <div className="flex gap-4 pt-2">{["A", "B", "C"].map((s) => <Checkbox key={s} label={`Phiếu ${s}`} checked={f.scopes?.includes(s) ?? false}
              onChange={(v) => set({ scopes: v ? [...(f.scopes ?? []), s].sort() : (f.scopes ?? []).filter((x) => x !== s) })} />)}</div>
          </div>
          {f.type === "likert5" && (
            <div className="sm:col-span-2 space-y-3">
              <div className="flex flex-wrap items-center gap-2"><span className="text-sm font-semibold">Nhãn 5 mức</span>
                {Object.entries(LIKERT_PRESETS).map(([k, v]) => <Button key={k} size="sm" variant="ghost" onClick={() => set({ likert_labels: v })}>{k}</Button>)}</div>
              <div className="grid gap-2 sm:grid-cols-5">{[0, 1, 2, 3, 4].map((i) => <Input key={i} aria-label={`Nhãn mức ${i + 1}`} value={f.likert_labels?.[i] ?? ""} onChange={(e) => { const l = [...(f.likert_labels ?? DEFAULT_LIKERT)]; l[i] = e.target.value; set({ likert_labels: l }); }} />)}</div>
              <div className="flex flex-wrap gap-4">
                <Checkbox label="Câu phát biểu ngược (đảo chiều khi tính điểm)" checked={!!f.reverse_scored} onChange={(v) => set({ reverse_scored: v })} />
                <Checkbox label="Lặp theo từng CLO của học phần" checked={!!f.uses_outcomes} onChange={(v) => set({ uses_outcomes: v })} />
              </div>
            </div>
          )}
          {(f.type === "single_choice" || f.type === "multi_choice") && (
            <div className="sm:col-span-2 space-y-2">
              <p className="text-sm font-semibold">Phương án</p>
              {(f.options ?? []).map((o, i) => (
                <div key={i} className="flex gap-2">
                  <Input value={o.label} placeholder={`Phương án ${i + 1}`} onChange={(e) => { const opts = [...(f.options ?? [])]; opts[i] = { ...o, label: e.target.value }; set({ options: opts }); }} />
                  <Button variant="ghost" size="sm" aria-label="Lên" disabled={i === 0} onClick={() => moveOpt(i, -1)}><ArrowUp className="size-4" /></Button>
                  <Button variant="ghost" size="sm" aria-label="Xuống" disabled={i === (f.options?.length ?? 0) - 1} onClick={() => moveOpt(i, 1)}><ArrowDown className="size-4" /></Button>
                  <Button variant="ghost" size="sm" aria-label="Xóa" onClick={() => set({ options: (f.options ?? []).filter((_, j) => j !== i) })}><Trash2 className="size-4 text-red-600" /></Button>
                </div>
              ))}
              <Button size="sm" variant="soft" icon={<Plus className="size-4" />} onClick={() => set({ options: [...(f.options ?? []), { value: `opt_${Date.now().toString(36)}`, label: "" }] })}>Thêm phương án</Button>
              <div className="flex flex-wrap items-center gap-4 pt-2">
                <Checkbox label="Cho phép “Khác (ghi rõ)”" checked={!!f.allow_other} onChange={(v) => set({ allow_other: v })} />
                {f.type === "multi_choice" && <label className="flex items-center gap-2 text-sm">Chọn tối đa <Input type="number" min={1} max={10} className="h-9 w-20" value={f.max_choices ?? ""} onChange={(e) => set({ max_choices: e.target.value ? Number(e.target.value) : null })} /></label>}
              </div>
              <Field label="Thêm phương án tự động">
                <Select value={f.options_source ?? ""} onChange={(e) => set({ options_source: e.target.value || null })}>
                  <option value="">Không</option><option value="chapter_topics">Các chủ đề của chương (phiếu B)</option><option value="course_chapters">Các chương của học phần (phiếu C)</option>
                </Select>
              </Field>
            </div>
          )}
          {f.type === "open_text" && <Field label="Độ dài tối đa (ký tự)"><Input type="number" min={10} max={1000} value={f.max_length ?? 1000} onChange={(e) => set({ max_length: Number(e.target.value) })} /></Field>}
        </div>
        <div>
          <p className="mb-2 text-sm font-semibold">Xem trước trên điện thoại</p>
          <div className="mx-auto w-full max-w-[320px] rounded-[32px] border-8 border-slate-800 bg-surface p-3 shadow-xl">
            <div className="rounded-2xl bg-white p-4 shadow-soft ring-1 ring-slate-200">
              <p className="font-semibold text-ink"><span className="mr-1 text-brand-700">1.</span>{f.text || "Nội dung câu hỏi…"}</p>
              {f.help_text && f.type !== "open_text" && <p className="mt-1 text-sm text-muted">{f.help_text}</p>}
              <div className="mt-3">
                {f.type === "likert5" && <LikertInput q={{ id: "p", type: "likert5", text: "", likert_labels: f.likert_labels ?? undefined }} value={undefined} onChange={() => undefined} labelledBy="p" />}
                {(f.type === "single_choice" || f.type === "multi_choice") && (
                  <div className="grid gap-2">
                    {f.options_source && <div className="rounded-xl border-2 border-dashed border-slate-200 px-3 py-2 text-sm text-muted">(phương án tự động)</div>}
                    {[...(f.options ?? []), ...(f.allow_other ? [{ value: "o", label: "Khác (ghi rõ)" }] : [])].map((o, i) => <div key={i} className="rounded-xl border-2 border-slate-200 px-3 py-2 text-sm">{o.label || "…"}</div>)}
                  </div>
                )}
                {f.type === "open_text" && <div className="h-20 rounded-xl border-2 border-slate-200 p-2 text-sm text-slate-400">Viết góp ý của bạn…</div>}
              </div>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
