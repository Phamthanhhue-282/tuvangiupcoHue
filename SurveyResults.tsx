import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownRight, ArrowLeft, ArrowUpRight, Check, EyeOff, Eye, FileSpreadsheet, FileText, Minus, Plus, QrCode, Search, Shuffle, Tag as TagIcon, Target } from "lucide-react";
import { Badge, Button, Card, CardHeader, Checkbox, EmptyState, ErrorBox, Input, LockedBlock, Modal, PageHeader, Select, Spinner, Table, Tabs, Td, Th, statusTone, cn } from "@/components/ui";
import { ChoiceBars, LikertDistBar, LikertStack } from "@/components/charts";
import { supabase, rpc, check } from "@/lib/supabase";
import { fmtDateTime, fmtNum, fmtPct } from "@/lib/format";
import { scoreTone } from "@/lib/likert";
import { vi } from "@/i18n/vi";
import { useAction, useTags, type Tag } from "../data";
import { choiceItems, criterionRows, type Keywords, type OpenItem, type QStat, type SurveyStats } from "../stats";
import { exportSurveyExcel } from "../exportExcel";
import { useAdmin } from "../context";

export default function SurveyResults() {
  const { id = "" } = useParams();
  const { profile } = useAdmin();
  const [tab, setTab] = useState<"overview" | "questions" | "open" | "compare">("overview");
  const stats = useQuery({ queryKey: ["stats", id], queryFn: () => rpc<SurveyStats>("get_survey_stats", { p_survey: id }) });
  const prevId = useQuery({
    queryKey: ["prev-survey", id, stats.data?.survey.class_id],
    enabled: !!stats.data,
    queryFn: async () => {
      const s = stats.data!.survey;
      const r = check(await supabase.from("surveys").select("id,title").eq("class_id", s.class_id).eq("kind", s.kind).neq("id", s.id)
        .neq("status", "draft").lt("published_at", s.published_at ?? new Date().toISOString()).order("published_at", { ascending: false }).limit(1)) as { id: string; title: string }[];
      return r[0] ?? null;
    },
  });
  const prev = useQuery({ queryKey: ["stats", prevId.data?.id], enabled: !!prevId.data, queryFn: () => rpc<SurveyStats>("get_survey_stats", { p_survey: prevId.data!.id }) });
  const [exporting, setExporting] = useState(false);

  if (stats.isLoading) return <Spinner />;
  if (stats.error) return <ErrorBox error={stats.error} />;
  const st = stats.data!;
  const s = st.survey;
  const rate = s.expected_size ? Math.round((s.response_count / s.expected_size) * 100) : null;
  const prevRows = prev.data && !prev.data.suppressed ? Object.fromEntries(criterionRows(prev.data.questions).map((r) => [r.criterion, r.mean])) : null;

  const doExcel = async () => {
    setExporting(true);
    try { await exportSurveyExcel(id, profile); } finally { setExporting(false); }
  };

  return (
    <>
      <PageHeader back={<Link to="/app/surveys" className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><ArrowLeft className="size-4" /> Khảo sát</Link>}
        title={s.title}
        subtitle={<span className="flex flex-wrap items-center gap-2"><Badge tone={statusTone[s.status]}>{vi.surveyStatus[s.status]}</Badge>
          {s.class_name} · <b className="text-ink">{s.response_count} phản hồi</b>{s.expected_size ? ` / ${s.expected_size} (${rate}%)` : ""} · đóng {fmtDateTime(s.closes_at)}</span>}
        actions={<>
          {(s.status === "open" || s.status === "scheduled") && <Link to={`/app/surveys/${id}/present`}><Button variant="outline" size="sm" icon={<QrCode className="size-4" />}>Chiếu QR</Button></Link>}
          <Link to={`/app/reports?survey=${id}`}><Button variant="outline" size="sm" icon={<FileText className="size-4" />}>Xuất PDF</Button></Link>
          <Button variant="outline" size="sm" icon={<FileSpreadsheet className="size-4" />} loading={exporting} onClick={doExcel}>Xuất Excel</Button>
          <Link to={`/app/improvements?from_survey=${id}`}><Button size="sm" variant="accent" icon={<Plus className="size-4" />}>Tạo hành động</Button></Link>
        </>} />
      {st.suppressed ? (
        <Card className="p-6"><LockedBlock k={st.k} hint={<>Khảo sát cần ít nhất {st.k} phản hồi trước khi xem thống kê và ý kiến. Bạn có thể xem gộp theo chương ở <Link to="/app/analytics" className="font-semibold text-brand-700 underline">Phân tích</Link>.</>} /></Card>
      ) : (
        <>
          <Tabs value={tab} onChange={setTab} items={[
            { value: "overview", label: "Tổng quan" }, { value: "questions", label: "Theo câu" }, { value: "open", label: "Ý kiến mở" }, { value: "compare", label: "So với lần trước" },
          ]} />
          {tab === "overview" && <Overview st={st} prev={prevRows} />}
          {tab === "questions" && <ByQuestion qs={st.questions} />}
          {tab === "open" && <OpenAnswers surveyId={id} qs={st.questions} courseId={s.course_id} classId={s.class_id} />}
          {tab === "compare" && <Compare st={st} prev={prev.data ?? null} prevTitle={prevId.data?.title} loading={prevId.isLoading || prev.isLoading} />}
        </>
      )}
    </>
  );
}

function Delta({ now, before }: { now: number | null; before: number | null | undefined }) {
  if (now == null || before == null) return <span className="text-muted">–</span>;
  const d = Math.round((now - before) * 100) / 100;
  if (Math.abs(d) < 0.05) return <span className="inline-flex items-center text-muted"><Minus className="size-4" />0</span>;
  return d > 0
    ? <span className="inline-flex items-center font-semibold text-emerald-600"><ArrowUpRight className="size-4" />+{fmtNum(d)}</span>
    : <span className="inline-flex items-center font-semibold text-red-600"><ArrowDownRight className="size-4" />{fmtNum(d)}</span>;
}

const toneCls = { good: "text-emerald-700", warn: "text-amber-700", bad: "text-red-700", none: "text-muted" };

function Overview({ st, prev }: { st: Extract<SurveyStats, { suppressed: false }>; prev: Record<string, number | null> | null }) {
  const likerts = st.questions.filter((q) => q.type === "likert5");
  const crit = criterionRows(st.questions);
  return (
    <div className="grid gap-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4"><p className="text-xs font-semibold uppercase text-muted">Điểm TB chung</p><p className={cn("text-3xl font-extrabold", toneCls[scoreTone(st.overall.mean)])}>{fmtNum(st.overall.mean)}</p><p className="text-xs text-muted">thang 1–5, đã quy đổi câu đảo chiều</p></Card>
        <Card className="p-4"><p className="text-xs font-semibold uppercase text-muted">Số phản hồi hợp lệ</p><p className="text-3xl font-extrabold text-ink">{st.n}</p><p className="text-xs text-muted">không tính phiếu đã ẩn</p></Card>
        <Card className="p-4"><p className="text-xs font-semibold uppercase text-muted">Tiêu chí thấp nhất</p>
          {(() => { const lo = [...crit].sort((a, b) => (a.mean ?? 9) - (b.mean ?? 9))[0]; return lo ? <><p className="text-2xl font-extrabold text-ink">{vi.criteria[lo.criterion]}</p><p className="text-xs text-muted">{fmtNum(lo.mean)} điểm</p></> : <p>–</p>; })()}
        </Card>
      </div>
      <Card>
        <CardHeader title="Bảng tiêu chí" subtitle={prev ? "So sánh với khảo sát cùng loại trước đó của lớp" : undefined} />
        <Table>
          <thead><tr><Th>Câu hỏi</Th><Th>Tiêu chí</Th><Th>Số trả lời</Th><Th>TB</Th><Th>ĐLC</Th><Th>% đồng ý</Th>{prev && <Th>So với trước</Th>}</tr></thead>
          <tbody>
            {likerts.map((q) => (
              <tr key={q.id}>
                <Td className="max-w-md">{q.grid && <span className="text-muted">{q.help_text} → </span>}{q.text}{q.reverse_scored && <Badge className="ml-1">đảo chiều</Badge>}</Td>
                <Td><Badge tone="sky">{vi.criteria[q.criterion]}</Badge></Td>
                <Td>{q.answered}</Td>
                <Td className={cn("font-bold", toneCls[scoreTone(q.mean)])}>{fmtNum(q.mean)}</Td>
                <Td>{fmtNum(q.sd)}</Td>
                <Td>{fmtPct(q.agree_pct)}</Td>
                {prev && <Td><Delta now={q.mean} before={prev[q.criterion]} /></Td>}
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      {likerts.length > 0 && (
        <Card><CardHeader title="Phân bố câu trả lời (100%)" /><div className="p-4"><LikertStack rows={likerts.map((q) => ({ name: q.grid ? q.text : q.text, dist: q.dist ?? {}, mean: q.mean, labels: q.likert_labels }))} /></div></Card>
      )}
    </div>
  );
}

function ByQuestion({ qs }: { qs: QStat[] }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {qs.map((q, i) => (
        <Card key={q.id} className="p-5">
          <p className="text-xs font-bold uppercase tracking-wide text-brand-700">Câu {i + 1} · {vi.qTypes[q.type]} · {vi.criteria[q.criterion]}</p>
          <p className="mt-1 font-semibold text-ink">{q.grid && <span className="text-muted">{q.help_text} → </span>}{q.text}</p>
          <p className="mb-3 text-xs text-muted">{q.answered} lượt trả lời{q.type === "likert5" ? ` · TB ${fmtNum(q.mean)} · ĐLC ${fmtNum(q.sd)} · đồng ý ${fmtPct(q.agree_pct)}` : ""}</p>
          {q.type === "likert5" && q.dist && <LikertDistBar dist={q.dist} labels={q.likert_labels} />}
          {(q.type === "single_choice" || q.type === "multi_choice") && <>
            <ChoiceBars items={choiceItems(q)} base={q.answered} />
            {q.type === "multi_choice" && <p className="text-xs text-muted">% tính trên số người trả lời câu này.</p>}
          </>}
          {q.type === "open_text" && <p className="text-sm text-muted">Xem nội dung ở thẻ “Ý kiến mở”.</p>}
        </Card>
      ))}
    </div>
  );
}

function OpenAnswers({ surveyId, qs, courseId, classId }: { surveyId: string; qs: QStat[]; courseId: string; classId: string }) {
  const qc = useQueryClient();
  const tags = useTags().data ?? [];
  const [search, setSearch] = useState("");
  const [question, setQuestion] = useState("");
  const [tag, setTag] = useState("");
  const [hideHandled, setHideHandled] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [seed, setSeed] = useState(() => Math.random().toString(36).slice(2));
  const [tagFor, setTagFor] = useState<OpenItem | null>(null);
  const key = ["open", surveyId, search, question, tag, seed, showHidden];
  const q = useQuery({
    queryKey: key,
    queryFn: () => rpc<{ suppressed: boolean; k: number; items?: OpenItem[] }>("get_open_answers", {
      p_survey: surveyId, p_question: question || null, p_search: search || null, p_tag: tag || null, p_seed: seed, p_include_hidden: showHidden,
    }),
  });
  const kw = useQuery({ queryKey: ["kw", surveyId, question], queryFn: () => rpc<Keywords>("get_keyword_freq", { p_surveys: [surveyId], p_question: question || null }) });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["open", surveyId] }); qc.invalidateQueries({ queryKey: ["stats", surveyId] }); qc.invalidateQueries({ queryKey: ["kw", surveyId] }); };
  const flags = useAction((a: { id: number; hidden?: boolean; handled?: boolean }) => rpc("set_answer_flags", { p_answer: a.id, p_is_hidden: a.hidden ?? null, p_is_handled: a.handled ?? null }), { onSuccess: refresh });
  const items = (q.data?.items ?? []).filter((i) => !hideHandled || !i.is_handled);
  const openQs = qs.filter((x) => x.type === "open_text" || x.allow_other);

  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_300px]">
      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-4">
          <div className="relative min-w-48 flex-1"><Search className="absolute left-3 top-3 size-4 text-muted" /><Input className="pl-9" placeholder="Tìm trong ý kiến…" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
          <Select className="w-auto" value={question} onChange={(e) => setQuestion(e.target.value)} aria-label="Lọc theo câu hỏi">
            <option value="">Mọi câu hỏi</option>{openQs.map((x) => <option key={x.id} value={x.id}>{x.text.slice(0, 60)}</option>)}
          </Select>
          <Select className="w-auto" value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Lọc theo nhãn">
            <option value="">Mọi nhãn</option>{tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
          <Button variant="ghost" size="sm" icon={<Shuffle className="size-4" />} onClick={() => setSeed(Math.random().toString(36).slice(2))}>Xáo trộn</Button>
          <div className="flex w-full flex-wrap gap-4">
            <Checkbox label="Ẩn ý kiến đã xử lý" checked={hideHandled} onChange={setHideHandled} />
            <Checkbox label="Hiện cả ý kiến đã ẩn" checked={showHidden} onChange={setShowHidden} />
          </div>
        </div>
        {q.isLoading ? <Spinner /> : q.data?.suppressed ? <div className="p-5"><LockedBlock k={q.data.k} /></div> : items.length === 0 ? <EmptyState title="Không có ý kiến phù hợp" /> : (
          <ul className="divide-y divide-slate-100">
            {items.map((a) => (
              <li key={a.id} className={cn("px-5 py-4", a.is_hidden && "bg-slate-50 opacity-60")}>
                <p className="text-xs text-muted">{a.is_other ? "Lựa chọn khác · " : ""}{a.question_text}</p>
                <p className={cn("mt-1 whitespace-pre-line text-[15px] text-ink", a.is_handled && "text-muted line-through decoration-slate-300")}>{a.text}</p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {a.pii_redacted && <Badge tone="amber">đã che thông tin cá nhân</Badge>}
                  {a.tags.map((t) => <span key={t.id} className="rounded-full px-2 py-0.5 text-xs font-semibold text-white" style={{ background: t.color ?? "#3730a3" }}>{t.name}</span>)}
                  <span className="ml-auto flex flex-wrap gap-1">
                    <Button size="sm" variant="ghost" icon={<TagIcon className="size-4" />} onClick={() => setTagFor(a)}>Nhãn</Button>
                    <Button size="sm" variant="ghost" icon={<Check className="size-4" />} onClick={() => flags.mutate({ id: a.id, handled: !a.is_handled })}>{a.is_handled ? "Bỏ đã xử lý" : "Đã xử lý"}</Button>
                    <Button size="sm" variant="ghost" icon={a.is_hidden ? <Eye className="size-4" /> : <EyeOff className="size-4" />} onClick={() => flags.mutate({ id: a.id, hidden: !a.is_hidden })}>{a.is_hidden ? "Hiện" : "Ẩn"}</Button>
                    <Link to={`/app/improvements?from_survey=${surveyId}&answer=${a.id}&course=${courseId}&class=${classId}`}><Button size="sm" variant="soft" icon={<Target className="size-4" />}>Hành động</Button></Link>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card className="h-fit">
        <CardHeader title="Từ khóa nổi bật" subtitle="Đã bỏ từ phổ biến (và, là, của…)" />
        <div className="space-y-4 p-4">
          {kw.data?.suppressed && <LockedBlock k={kw.data.k} />}
          {(kw.data?.phrases?.length ?? 0) > 0 && <KwList title="Cụm từ" items={kw.data!.phrases!} onPick={setSearch} />}
          {(kw.data?.words?.length ?? 0) > 0 && <KwList title="Từ" items={kw.data!.words!} onPick={setSearch} />}
          {kw.data && !kw.data.suppressed && !kw.data.words?.length && <p className="text-sm text-muted">Chưa có ý kiến.</p>}
        </div>
      </Card>
      {tagFor && <TagDialog item={tagFor} tags={tags} onClose={() => setTagFor(null)} onChanged={refresh} />}
    </div>
  );
}

function KwList({ title, items, onPick }: { title: string; items: { term: string; count: number }[]; onPick: (s: string) => void }) {
  const max = items[0]?.count ?? 1;
  return (
    <div>
      <p className="mb-2 text-xs font-bold uppercase text-muted">{title}</p>
      <ul className="space-y-1">
        {items.map((w) => (
          <li key={w.term}>
            <button onClick={() => onPick(w.term)} className="relative flex w-full items-center justify-between overflow-hidden rounded-lg px-2 py-1 text-left text-sm hover:bg-brand-50">
              <span className="absolute inset-y-0 left-0 bg-brand-100/60" style={{ width: `${(w.count / max) * 100}%` }} />
              <span className="relative font-medium text-ink">{w.term}</span><span className="relative text-xs font-bold text-brand-800">{w.count}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TagDialog({ item, tags, onClose, onChanged }: { item: OpenItem; tags: Tag[]; onClose: () => void; onChanged: () => void }) {
  const qc = useQueryClient();
  const { profile } = useAdmin();
  const [name, setName] = useState("");
  const has = useMemo(() => new Set(item.tags.map((t) => t.id)), [item]);
  const [sel, setSel] = useState<Set<string>>(has);
  const save = useAction(async () => {
    const add = [...sel].filter((x) => !has.has(x));
    const del = [...has].filter((x) => !sel.has(x));
    if (add.length) check(await supabase.from("answer_tags").insert(add.map((t) => ({ answer_id: item.id, tag_id: t }))));
    for (const t of del) check(await supabase.from("answer_tags").delete().eq("answer_id", item.id).eq("tag_id", t));
  }, { success: "Đã cập nhật nhãn", onSuccess: () => { onChanged(); onClose(); } });
  const create = useAction(async () => {
    if (!name.trim()) return;
    const r = check(await supabase.from("tags").insert({ owner_id: profile.id, name: name.trim(), color: "#3730a3" }).select("id").single()) as { id: string };
    setSel(new Set([...sel, r.id])); setName("");
  }, { onSuccess: () => qc.invalidateQueries({ queryKey: ["tags"] }) });
  return (
    <Modal open onClose={onClose} title="Gắn nhãn chủ đề"
      footer={<><Button variant="outline" onClick={onClose}>Hủy</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Lưu</Button></>}>
      <p className="mb-3 rounded-xl bg-slate-50 p-3 text-sm">“{item.text}”</p>
      <div className="flex flex-wrap gap-2">
        {tags.map((t) => {
          const on = sel.has(t.id);
          return <button key={t.id} onClick={() => { const n = new Set(sel); if (on) n.delete(t.id); else n.add(t.id); setSel(n); }}
            className={cn("rounded-full border-2 px-3 py-1 text-sm font-semibold", on ? "border-transparent text-white" : "border-slate-200 text-body")}
            style={on ? { background: t.color ?? "#3730a3" } : undefined}>{t.name}</button>;
        })}
      </div>
      <div className="mt-4 flex gap-2"><Input placeholder="Nhãn mới…" value={name} onChange={(e) => setName(e.target.value)} /><Button variant="outline" onClick={() => create.mutate()} loading={create.isPending}>Tạo</Button></div>
    </Modal>
  );
}

function Compare({ st, prev, prevTitle, loading }: { st: Extract<SurveyStats, { suppressed: false }>; prev: SurveyStats | null; prevTitle?: string; loading: boolean }) {
  if (loading) return <Spinner />;
  if (!prev) return <Card><EmptyState title="Chưa có khảo sát cùng loại trước đó của lớp để so sánh" /></Card>;
  if (prev.suppressed) return <Card className="p-6"><p className="mb-3 text-sm text-muted">Khảo sát trước: {prevTitle}</p><LockedBlock k={prev.k} /></Card>;
  const now = Object.fromEntries(criterionRows(st.questions).map((r) => [r.criterion, r.mean]));
  const before = Object.fromEntries(criterionRows(prev.questions).map((r) => [r.criterion, r.mean]));
  const keys = Array.from(new Set([...Object.keys(now), ...Object.keys(before)]));
  return (
    <Card>
      <CardHeader title="So với khảo sát trước" subtitle={`Trước: ${prevTitle}`} />
      <Table>
        <thead><tr><Th>Tiêu chí</Th><Th>Trước</Th><Th>Hiện tại</Th><Th>Chênh lệch</Th></tr></thead>
        <tbody>
          <tr className="bg-brand-50/50"><Td className="font-bold">Điểm TB chung</Td><Td>{fmtNum(prev.overall.mean)}</Td><Td className="font-bold">{fmtNum(st.overall.mean)}</Td><Td><Delta now={st.overall.mean} before={prev.overall.mean} /></Td></tr>
          {keys.map((k) => <tr key={k}><Td>{vi.criteria[k]}</Td><Td>{fmtNum(before[k] ?? null)}</Td><Td className="font-semibold">{fmtNum(now[k] ?? null)}</Td><Td><Delta now={now[k] ?? null} before={before[k]} /></Td></tr>)}
        </tbody>
      </Table>
    </Card>
  );
}
