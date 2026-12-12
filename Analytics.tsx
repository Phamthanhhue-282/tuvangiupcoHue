import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart3 } from "lucide-react";
import { Card, CardHeader, EmptyState, ErrorBox, Field, LockedBlock, PageHeader, Select, Spinner, Tabs, Table, Td, Th } from "@/components/ui";
import { CompareBars, TrendChart, type CompareGroup, type TrendPoint } from "@/components/charts";
import { supabase, rpc } from "@/lib/supabase";
import { fmtNum } from "@/lib/format";
import { scoreTone } from "@/lib/likert";
import { vi } from "@/i18n/vi";
import { useAdmin } from "../context";
import { useClasses, useCourses, useTable, type Chapter, type Survey } from "../data";
import type { Keywords } from "../stats";

type TabKey = "trend" | "chapters" | "classes" | "semesters" | "clo" | "keywords";
const CRITERIA = Object.keys(vi.criteria).filter((c) => !["suggestion", "other"].includes(c));

export default function Analytics() {
  const { semesterId, semesters } = useAdmin();
  const courses = useCourses(false) ?? [];
  const classes = useClasses(semesterId).data ?? [];
  const [courseId, setCourseId] = useState("");
  const [classId, setClassId] = useState("");
  const [kind, setKind] = useState("");
  const [criterion, setCriterion] = useState("");
  const [tab, setTab] = useState<TabKey>("trend");

  useEffect(() => { if (!courseId && courses.length) setCourseId(courses[0].id); }, [courses, courseId]);
  const courseClasses = classes.filter((c) => c.course_id === courseId);
  useEffect(() => { if (classId && !courseClasses.some((c) => c.id === classId)) setClassId(""); }, [courseId, classes]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!courses.length) return (<><PageHeader title="Phân tích" /><EmptyState icon={<BarChart3 className="size-8" />} title="Chưa có học phần">Thêm học phần, lớp và khảo sát để xem phân tích.</EmptyState></>);

  return (
    <>
      <PageHeader title="Phân tích" subtitle="Xu hướng, so sánh và mức đạt chuẩn đầu ra. Nhóm dưới ngưỡng ẩn danh được hiển thị “Chưa đủ dữ liệu”." />
      <Card className="mb-5 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Học phần">
            <Select value={courseId} onChange={(e) => setCourseId(e.target.value)}>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.code} – {c.name}</option>)}
            </Select>
          </Field>
          <Field label="Lớp (học kỳ đang chọn)">
            <Select value={classId} onChange={(e) => setClassId(e.target.value)}>
              <option value="">{tab === "trend" ? "— Chọn lớp —" : "Mọi lớp"}</option>
              {courseClasses.map((c) => <option key={c.id} value={c.id}>{c.display_name}</option>)}
            </Select>
          </Field>
          <Field label="Loại phiếu">
            <Select value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="">Mọi loại</option>
              {Object.entries(vi.kinds).map(([k, v]) => <option key={k} value={k}>{k} – {v}</option>)}
            </Select>
          </Field>
          <Field label="Tiêu chí">
            <Select value={criterion} onChange={(e) => setCriterion(e.target.value)}>
              <option value="">Điểm TB chung</option>
              {CRITERIA.map((c) => <option key={c} value={c}>{vi.criteria[c]}</option>)}
            </Select>
          </Field>
        </div>
      </Card>
      <Tabs value={tab} onChange={setTab} items={[
        { value: "trend", label: "Xu hướng theo buổi" }, { value: "chapters", label: "So sánh chương" }, { value: "classes", label: "So sánh lớp" },
        { value: "semesters", label: "So sánh học kỳ" }, { value: "clo", label: "Mức đạt CLO" }, { value: "keywords", label: "Từ khóa ý kiến" },
      ]} />
      {tab === "trend" && <Trend classId={classId || courseClasses[0]?.id} kind={kind} criterion={criterion} />}
      {tab === "chapters" && <ChapterCompare courseId={courseId} classId={classId} kind={kind} criterion={criterion} />}
      {tab === "classes" && <Compare title="So sánh các lớp cùng học phần" scope="classes" ids={courseClasses.map((c) => c.id)} kind={kind} criterion={criterion} empty="Học kỳ này chưa có lớp của học phần." />}
      {tab === "semesters" && <Compare title="So sánh qua các học kỳ" scope="semesters" ids={semesters.map((s) => s.id).reverse()} course={courseId} kind={kind} criterion={criterion} empty="Chưa có học kỳ." />}
      {tab === "clo" && <Clo classIds={classId ? [classId] : courseClasses.map((c) => c.id)} />}
      {tab === "keywords" && <KeywordsView courseId={courseId} classId={classId} kind={kind} />}
    </>
  );
}

function Trend({ classId, kind, criterion }: { classId?: string; kind: string; criterion: string }) {
  const q = useQuery({
    queryKey: ["trend", classId, kind], enabled: !!classId,
    queryFn: () => rpc<{ k: number; points: (TrendPoint & { survey_id: string })[] }>("get_class_trend", { p_class: classId, p_kind: kind || null }),
  });
  if (!classId) return <EmptyState title="Chọn một lớp để xem xu hướng" />;
  return (
    <Card>
      <CardHeader title="Điểm trung bình theo từng khảo sát" subtitle="Mỗi điểm là một phiếu khảo sát của lớp, theo thứ tự thời gian" />
      <div className="px-5 pb-5">
        {q.isLoading ? <Spinner /> : q.error ? <ErrorBox error={q.error} /> : !q.data?.points.length ? <p className="text-sm text-muted">Lớp chưa có khảo sát đã mở.</p> :
          <TrendChart points={q.data.points} criteria={criterion ? [criterion] : []} />}
      </div>
    </Card>
  );
}

function ChapterCompare({ courseId, classId, kind, criterion }: { courseId: string; classId: string; kind: string; criterion: string }) {
  const chapters = useTable<Chapter[]>(["chapters-flat", courseId], () => supabase.from("chapters").select("*").eq("course_id", courseId).order("chapter_no"), !!courseId);
  return <Compare title="So sánh giữa các chương" scope="chapters" ids={(chapters.data ?? []).map((c) => c.id)} cls={classId || null} kind={kind} criterion={criterion}
    empty="Học phần chưa có chương. Thêm chương trong trang Học phần." />;
}

function Compare({ title, scope, ids, cls, course, kind, criterion, empty }: {
  title: string; scope: "chapters" | "classes" | "semesters"; ids: string[]; cls?: string | null; course?: string; kind: string; criterion: string; empty: string;
}) {
  const q = useQuery({
    queryKey: ["compare", scope, ids.join(","), cls, course, kind], enabled: ids.length > 0,
    queryFn: () => rpc<{ k: number; groups: CompareGroup[] }>("get_compare", { p_scope: scope, p_ids: ids, p_class: cls ?? null, p_course: course ?? null, p_kind: kind || null }),
  });
  if (!ids.length) return <EmptyState title={empty} />;
  return (
    <Card>
      <CardHeader title={title} subtitle={criterion ? `Tiêu chí: ${vi.criteria[criterion]}` : "Điểm trung bình chung các câu thang 5 mức"} />
      <div className="px-5 pb-5">
        {q.isLoading ? <Spinner /> : q.error ? <ErrorBox error={q.error} /> : <CompareBars groups={q.data?.groups ?? []} criterion={criterion || null} />}
      </div>
    </Card>
  );
}

function Clo({ classIds }: { classIds: string[] }) {
  const q = useQuery({
    queryKey: ["clo", classIds.join(",")], enabled: classIds.length > 0,
    queryFn: () => rpc<{ suppressed: boolean; k: number; n?: number; items?: { outcome_id: string; code: string; content: string; answered: number; mean: number }[] }>("get_clo_attainment", { p_classes: classIds }),
  });
  if (!classIds.length) return <EmptyState title="Chưa có lớp trong học kỳ này" />;
  return (
    <Card>
      <CardHeader title="Mức đạt chuẩn đầu ra (tự đánh giá của sinh viên, phiếu C)" subtitle={q.data && !q.data.suppressed ? `${q.data.n} phản hồi` : undefined} />
      <div className="px-5 pb-5">
        {q.isLoading ? <Spinner /> : q.error ? <ErrorBox error={q.error} /> : q.data?.suppressed ? <LockedBlock k={q.data.k} /> : !q.data?.items?.length ? <p className="text-sm text-muted">Chưa có phiếu C có câu hỏi theo CLO.</p> : (
          <Table>
            <thead><tr><Th>CLO</Th><Th>Nội dung</Th><Th className="text-right">Số trả lời</Th><Th className="w-56">Điểm TB (1–5)</Th></tr></thead>
            <tbody>
              {q.data.items.map((i) => {
                const t = scoreTone(i.mean);
                return (
                  <tr key={i.outcome_id}>
                    <Td className="font-bold">{i.code}</Td><Td>{i.content}</Td><Td className="text-right">{i.answered}</Td>
                    <Td>
                      <div className="flex items-center gap-2">
                        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                          <div className={`h-full rounded-full ${t === "good" ? "bg-brand-700" : t === "warn" ? "bg-amber-500" : "bg-accent-600"}`} style={{ width: `${((i.mean - 1) / 4) * 100}%` }} />
                        </div>
                        <b className="w-10 text-right">{fmtNum(i.mean)}</b>
                      </div>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </div>
    </Card>
  );
}

function KeywordsView({ courseId, classId, kind }: { courseId: string; classId: string; kind: string }) {
  const surveys = useTable<Survey[]>(["surveys-kw", courseId, classId, kind], () => {
    let q = supabase.from("surveys").select("id,class_id,kind,status,classes!inner(course_id)").neq("status", "draft").eq("classes.course_id", courseId);
    if (classId) q = q.eq("class_id", classId);
    if (kind) q = q.eq("kind", kind);
    return q;
  }, !!courseId);
  const ids = (surveys.data ?? []).map((s) => s.id);
  const q = useQuery({ queryKey: ["kw", ids.join(",")], enabled: ids.length > 0, queryFn: () => rpc<Keywords>("get_keyword_freq", { p_surveys: ids, p_question: null }) });
  if (surveys.isLoading) return <Spinner />;
  if (!ids.length) return <EmptyState title="Chưa có khảo sát phù hợp bộ lọc" />;
  const d = q.data;
  const max = Math.max(1, ...(d?.words ?? []).map((w) => w.count));
  return (
    <Card>
      <CardHeader title="Từ và cụm từ xuất hiện nhiều trong ý kiến mở" subtitle="Chỉ tính các khảo sát đạt ngưỡng ẩn danh; đã bỏ hư từ phổ biến" />
      <div className="px-5 pb-5">
        {q.isLoading ? <Spinner /> : q.error ? <ErrorBox error={q.error} /> : d?.suppressed ? <LockedBlock k={d.k} /> : (
          <div className="grid gap-6 md:grid-cols-2">
            <div>
              <h4 className="mb-2 text-sm font-bold text-ink">Từ đơn</h4>
              <div className="flex flex-wrap gap-2">
                {(d?.words ?? []).map((w) => (
                  <span key={w.term} className="rounded-full bg-brand-50 px-3 py-1 font-semibold text-brand-800" style={{ fontSize: `${12 + (w.count / max) * 10}px` }}>
                    {w.term} <span className="text-xs text-muted">{w.count}</span>
                  </span>
                ))}
                {!d?.words?.length && <p className="text-sm text-muted">Chưa có dữ liệu.</p>}
              </div>
            </div>
            <div>
              <h4 className="mb-2 text-sm font-bold text-ink">Cụm hai từ (≥ 2 lần)</h4>
              <ul className="space-y-1 text-sm">
                {(d?.phrases ?? []).map((p) => <li key={p.term} className="flex justify-between rounded-lg px-2 py-1 odd:bg-slate-50"><span>{p.term}</span><b>{p.count}</b></li>)}
                {!d?.phrases?.length && <p className="text-sm text-muted">Chưa có cụm từ lặp lại.</p>}
              </ul>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
