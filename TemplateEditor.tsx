import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowDown, ArrowLeft, ArrowUp, Plus, Save, Trash2, Search } from "lucide-react";
import { Badge, Button, Card, CardHeader, ConfirmDialog, Field, Input, PageHeader, Spinner, Textarea } from "@/components/ui";
import { supabase } from "@/lib/supabase";
import { vi } from "@/i18n/vi";
import { run, useAction, useTable, type Question, type Template } from "../data";

type Item = { question_id: string; section: string; q: Question };
const LIMIT: Record<string, number> = { A: 7, B: 9, C: 12 };

export default function TemplateEditor() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const t = useTable<Template>(["template", id], () => supabase.from("survey_templates").select("*").eq("id", id).single());
  const tq = useTable<{ question_id: string; sort_order: number; section: string | null; questions: Question }[]>(["template-q", id],
    () => supabase.from("template_questions").select("question_id, sort_order, section, questions(*)").eq("template_id", id).order("sort_order"));
  const bank = useTable<Question[]>(["questions"], () => supabase.from("questions").select("*").eq("is_archived", false).order("code"));
  const [meta, setMeta] = useState({ name: "", description: "", intro_text: "", thanks_text: "" });
  const [items, setItems] = useState<Item[]>([]);
  const [search, setSearch] = useState("");
  const [del, setDel] = useState(false);

  useEffect(() => { if (t.data) setMeta({ name: t.data.name, description: t.data.description ?? "", intro_text: t.data.intro_text ?? "", thanks_text: t.data.thanks_text ?? "" }); }, [t.data]);
  useEffect(() => { if (tq.data) setItems(tq.data.map((x) => ({ question_id: x.question_id, section: x.section ?? "", q: x.questions }))); }, [tq.data]);

  const save = useAction(async () => {
    if (!meta.name.trim()) throw new Error("Tên mẫu không được để trống.");
    await run(supabase.from("survey_templates").update({ name: meta.name.trim(), description: meta.description || null, intro_text: meta.intro_text || null, thanks_text: meta.thanks_text || null }).eq("id", id));
    await run(supabase.from("template_questions").delete().eq("template_id", id));
    if (items.length) await run(supabase.from("template_questions").insert(items.map((it, i) => ({ template_id: id, question_id: it.question_id, sort_order: i + 1, section: it.section || null }))));
  }, { success: "Đã lưu mẫu", invalidate: [["templates"], ["template", id], ["template-q", id]] });
  const remove = useAction(async () => { await run(supabase.from("survey_templates").delete().eq("id", id)); }, { success: "Đã xóa mẫu", invalidate: [["templates"]], onSuccess: () => nav("/app/templates") });

  if (t.isLoading || tq.isLoading) return <Spinner />;
  const tpl = t.data!;
  const inTpl = new Set(items.map((i) => i.question_id));
  const avail = (bank.data ?? []).filter((q) => q.scopes.includes(tpl.kind) && !inTpl.has(q.id) && (!search || q.text.toLowerCase().includes(search.toLowerCase()) || (q.code ?? "").toLowerCase().includes(search.toLowerCase())));
  const move = (i: number, d: -1 | 1) => { const a = [...items]; [a[i], a[i + d]] = [a[i + d], a[i]]; setItems(a); };

  return (
    <>
      <PageHeader back={<Link to="/app/templates" className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><ArrowLeft className="size-4" /> Mẫu khảo sát</Link>}
        title={`Soạn mẫu · Phiếu ${tpl.kind}`} subtitle={`${items.length} câu · khoảng ${Math.max(1, Math.ceil(items.length / 3.5))} phút${items.length > LIMIT[tpl.kind] ? ` · nên ≤ ${LIMIT[tpl.kind]} câu` : ""}`}
        actions={<>{!tpl.is_default && <Button variant="danger" size="sm" icon={<Trash2 className="size-4" />} onClick={() => setDel(true)}>Xóa mẫu</Button>}
          <Button icon={<Save className="size-4" />} loading={save.isPending} onClick={() => save.mutate()}>Lưu mẫu</Button></>} />
      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title="Ngân hàng câu hỏi" subtitle={`Câu dùng cho phiếu ${tpl.kind}`} />
          <div className="p-4"><div className="relative"><Search className="absolute left-3 top-3.5 size-4 text-muted" /><Input className="pl-9" placeholder="Tìm…" value={search} onChange={(e) => setSearch(e.target.value)} /></div></div>
          <ul className="max-h-[60vh] divide-y divide-slate-100 overflow-y-auto">
            {avail.map((q) => (
              <li key={q.id} className="flex items-start gap-3 px-4 py-2.5">
                <div className="min-w-0 flex-1"><p className="text-sm">{q.code && <b className="mr-1">{q.code}</b>}{q.text}</p><div className="mt-0.5 flex gap-1"><Badge>{vi.qTypes[q.type]}</Badge><Badge tone="sky">{vi.criteria[q.criterion]}</Badge></div></div>
                <Button size="sm" variant="soft" aria-label="Thêm vào mẫu" onClick={() => setItems([...items, { question_id: q.id, section: items.at(-1)?.section ?? "", q }])}><Plus className="size-4" /></Button>
              </li>
            ))}
          </ul>
        </Card>
        <div className="space-y-5">
          <Card>
            <CardHeader title="Câu hỏi của mẫu" subtitle="Sắp xếp và đặt tên nhóm (section) cho từng câu" />
            <ol className="divide-y divide-slate-100">
              {items.map((it, i) => (
                <li key={it.question_id} className="px-4 py-3">
                  <div className="flex items-start gap-2">
                    <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-brand-50 text-sm font-bold text-brand-800">{i + 1}</span>
                    <p className="flex-1 text-sm">{it.q.code && <b className="mr-1">{it.q.code}</b>}{it.q.text}</p>
                    <Button variant="ghost" size="sm" aria-label="Lên" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="size-4" /></Button>
                    <Button variant="ghost" size="sm" aria-label="Xuống" disabled={i === items.length - 1} onClick={() => move(i, 1)}><ArrowDown className="size-4" /></Button>
                    <Button variant="ghost" size="sm" aria-label="Bỏ" onClick={() => setItems(items.filter((_, j) => j !== i))}><Trash2 className="size-4 text-red-600" /></Button>
                  </div>
                  <Input className="mt-2 h-9 text-sm" placeholder="Tên nhóm câu (tùy chọn)" value={it.section} onChange={(e) => { const a = [...items]; a[i] = { ...it, section: e.target.value }; setItems(a); }} />
                </li>
              ))}
            </ol>
          </Card>
          <Card className="space-y-3 p-5">
            <Field label="Tên mẫu"><Input value={meta.name} onChange={(e) => setMeta({ ...meta, name: e.target.value })} /></Field>
            <Field label="Mô tả"><Input value={meta.description} onChange={(e) => setMeta({ ...meta, description: e.target.value })} /></Field>
            <Field label="Lời mở đầu" hint="Có thể dùng {tên chương}, {tên học phần}"><Textarea value={meta.intro_text} onChange={(e) => setMeta({ ...meta, intro_text: e.target.value })} /></Field>
            <Field label="Lời cảm ơn"><Textarea value={meta.thanks_text} onChange={(e) => setMeta({ ...meta, thanks_text: e.target.value })} /></Field>
          </Card>
        </div>
      </div>
      <ConfirmDialog open={del} onClose={() => setDel(false)} title="Xóa mẫu?" danger confirmLabel="Xóa" message={vi.confirmDelete} loading={remove.isPending} onConfirm={() => remove.mutate()} />
    </>
  );
}
