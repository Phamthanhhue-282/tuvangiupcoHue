import { Link, useNavigate } from "react-router-dom";
import { Copy, LayoutTemplate, Plus, Star } from "lucide-react";
import { Badge, Button, Card, EmptyState, PageHeader, Spinner } from "@/components/ui";
import { supabase, rpc } from "@/lib/supabase";
import { vi } from "@/i18n/vi";
import { useAdmin } from "../context";
import { run, useAction, useTable, type Template } from "../data";

export default function Templates() {
  const { profile } = useAdmin();
  const nav = useNavigate();
  const q = useTable<(Template & { template_questions: { count: number }[] })[]>(["templates", "withCount"], () => supabase.from("survey_templates").select("*, template_questions(count)").order("kind").order("is_default", { ascending: false }));
  const clone = useAction((id: string) => rpc<string>("clone_template", { p_id: id }), { success: "Đã nhân bản mẫu", invalidate: [["templates"]], onSuccess: (id) => nav(`/app/templates/${id}`) });
  const create = useAction(async (kind: string) => (await run(supabase.from("survey_templates").insert({ owner_id: profile.id, name: `Mẫu ${kind} mới`, kind }).select("id").single()) as { id: string }).id,
    { invalidate: [["templates"]], onSuccess: (id) => nav(`/app/templates/${id}`) });
  const setDefault = useAction(async (t: Template) => {
    await run(supabase.from("survey_templates").update({ is_default: false }).eq("kind", t.kind).eq("is_default", true));
    await run(supabase.from("survey_templates").update({ is_default: true }).eq("id", t.id));
  }, { success: "Đã đặt làm mẫu mặc định", invalidate: [["templates"]] });
  return (
    <>
      <PageHeader title="Mẫu khảo sát" subtitle="3 mẫu chuẩn A/B/C theo đặc tả; bạn có thể nhân bản và tùy chỉnh."
        actions={<>{["A", "B", "C"].map((k) => <Button key={k} variant="outline" size="sm" icon={<Plus className="size-4" />} onClick={() => create.mutate(k)}>Mẫu {k}</Button>)}</>} />
      {q.isLoading ? <Spinner /> : (q.data ?? []).length === 0 ? <Card><EmptyState icon={<LayoutTemplate />} title="Chưa có mẫu" /></Card> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {q.data!.map((t) => (
            <Card key={t.id} className="flex flex-col p-5">
              <div className="flex items-center gap-2"><Badge tone="brand">Phiếu {t.kind}</Badge>{t.is_default && <Badge tone="green"><Star className="size-3" /> Mặc định</Badge>}</div>
              <h3 className="mt-3 text-lg font-bold">{t.name}</h3>
              <p className="text-sm text-muted">{vi.kinds[t.kind]} · {t.template_questions?.[0]?.count ?? 0} câu{t.description ? ` · ${t.description}` : ""}</p>
              <div className="mt-auto flex flex-wrap gap-2 pt-4">
                <Link to={`/app/templates/${t.id}`}><Button size="sm">Soạn</Button></Link>
                <Button size="sm" variant="outline" icon={<Copy className="size-4" />} onClick={() => clone.mutate(t.id)}>Nhân bản</Button>
                {!t.is_default && <Button size="sm" variant="ghost" onClick={() => setDefault.mutate(t)}>Đặt mặc định</Button>}
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
