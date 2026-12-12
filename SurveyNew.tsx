import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, BookOpenCheck, GraduationCap, NotebookPen } from "lucide-react";
import { Button, Card, Field, PageHeader, Select, cn } from "@/components/ui";
import { supabase, rpc } from "@/lib/supabase";
import { fmtDate } from "@/lib/format";
import { useAdmin } from "../context";
import { useAction, useClasses, useTable, type Chapter, type Session, type Template, type Topic } from "../data";

const KINDS = [
  { v: "A", t: "Sau tiết học", d: "7 câu · ~2 phút · gắn với một buổi", icon: NotebookPen },
  { v: "B", t: "Sau chương/chủ đề", d: "8 câu · ~3 phút · gắn với một chương", icon: BookOpenCheck },
  { v: "C", t: "Cuối học phần", d: "11 câu + CLO · ~4 phút", icon: GraduationCap },
];

export default function SurveyNew() {
  const [params] = useSearchParams();
  const { semesterId } = useAdmin();
  const classes = useClasses(semesterId).data?.filter((c) => c.status === "active") ?? [];
  const [kind, setKind] = useState(params.get("kind") ?? "A");
  const [classId, setClassId] = useState(params.get("class") ?? "");
  const [sessionId, setSessionId] = useState(params.get("session") ?? "");
  const [chapterId, setChapterId] = useState("");
  const [topicId, setTopicId] = useState("");
  const [templateId, setTemplateId] = useState("");
  const nav = useNavigate();

  useEffect(() => { if (!classId && classes[0]) setClassId(classes[0].id); }, [classes, classId]);
  const cls = classes.find((c) => c.id === classId);
  const sessions = useTable<Session[]>(["sessions", classId], () => supabase.from("class_sessions").select("*").eq("class_id", classId).order("session_no"), !!classId).data ?? [];
  const chapters = useTable<(Chapter & { topics: Topic[] })[]>(["chapters", cls?.course_id], () => supabase.from("chapters").select("*, topics(*)").eq("course_id", cls!.course_id).order("chapter_no"), !!cls).data ?? [];
  const templates = useTable<Template[]>(["templates"], () => supabase.from("survey_templates").select("*").order("kind").order("name")).data ?? [];
  const kindTemplates = templates.filter((t) => t.kind === kind);
  useEffect(() => { setTemplateId(kindTemplates.find((t) => t.is_default)?.id ?? kindTemplates[0]?.id ?? ""); }, [kind, templates.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (kind === "A" && !sessionId && sessions.length) setSessionId(sessions.at(-1)!.id); }, [sessions, kind, sessionId]);

  const create = useAction(() => {
    if (!classId) throw new Error("Vui lòng chọn lớp.");
    if (kind === "A" && !sessionId) throw new Error("Phiếu sau tiết học cần chọn buổi học.");
    if (kind === "B" && !chapterId) throw new Error("Phiếu sau chương cần chọn chương.");
    return rpc<string>("create_survey_from_template", {
      p_template: templateId || null, p_class: classId, p_kind: kind,
      p_session: kind === "A" ? sessionId : null, p_chapter: kind === "B" ? chapterId : null, p_topic: kind === "B" ? topicId || null : null,
    });
  }, { success: "Đã tạo bản nháp", invalidate: [["surveys"]], onSuccess: (id) => nav(`/app/surveys/${id}`) });

  const topics = chapters.find((c) => c.id === chapterId)?.topics ?? [];

  return (
    <>
      <PageHeader back={<Link to="/app/surveys" className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><ArrowLeft className="size-4" /> Khảo sát</Link>}
        title="Tạo khảo sát" subtitle="Bước 1/3 · Chọn loại phiếu và đối tượng" />
      <div className="grid gap-3 md:grid-cols-3">
        {KINDS.map((k) => (
          <button key={k.v} onClick={() => setKind(k.v)} aria-pressed={kind === k.v}
            className={cn("flex items-start gap-3 rounded-2xl border-2 bg-white p-4 text-left transition-all",
              kind === k.v ? "border-brand-700 shadow-lg" : "border-slate-200 hover:border-brand-200")}>
            <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl", kind === k.v ? "bg-brand-900 text-white" : "bg-brand-50 text-brand-700")}><k.icon className="size-5" /></span>
            <span><span className="block font-bold text-ink">Phiếu {k.v} · {k.t}</span><span className="text-sm text-muted">{k.d}</span></span>
          </button>
        ))}
      </div>
      <Card className="mt-5 p-5">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Lớp" required>
            <Select value={classId} onChange={(e) => { setClassId(e.target.value); setSessionId(""); setChapterId(""); }}>
              {classes.length === 0 && <option value="">Chưa có lớp trong học kỳ</option>}
              {classes.map((c) => <option key={c.id} value={c.id}>{c.display_name}</option>)}
            </Select>
          </Field>
          <Field label="Mẫu khảo sát">
            <Select value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
              {kindTemplates.map((t) => <option key={t.id} value={t.id}>{t.name}{t.is_default ? " (mặc định)" : ""}</option>)}
            </Select>
          </Field>
          {kind === "A" && (
            <Field label="Buổi học" required hint={sessions.length === 0 ? "Lớp chưa có buổi học – hãy thêm buổi ở trang chi tiết lớp." : undefined}>
              <Select value={sessionId} onChange={(e) => setSessionId(e.target.value)}>
                <option value="">– Chọn buổi –</option>
                {sessions.map((s) => <option key={s.id} value={s.id}>Buổi {s.session_no} · {fmtDate(s.session_date)}{s.content ? ` · ${s.content}` : ""}</option>)}
              </Select>
            </Field>
          )}
          {kind === "B" && (
            <>
              <Field label="Chương" required>
                <Select value={chapterId} onChange={(e) => { setChapterId(e.target.value); setTopicId(""); }}>
                  <option value="">– Chọn chương –</option>
                  {chapters.map((c) => <option key={c.id} value={c.id}>Chương {c.chapter_no}: {c.title}</option>)}
                </Select>
              </Field>
              <Field label="Chủ đề (tùy chọn)">
                <Select value={topicId} disabled={!chapterId} onChange={(e) => setTopicId(e.target.value)}>
                  <option value="">– Cả chương –</option>
                  {topics.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
                </Select>
              </Field>
            </>
          )}
        </div>
        <div className="mt-6 flex justify-end">
          <Button size="lg" loading={create.isPending} onClick={() => create.mutate()} icon={<ArrowRight className="size-5" />}>Tiếp tục: xem lại câu hỏi</Button>
        </div>
      </Card>
    </>
  );
}
