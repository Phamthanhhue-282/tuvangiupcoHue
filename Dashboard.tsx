import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList, MessageSquareText, Percent, Star, Target, QrCode, ArrowRight, AlertTriangle, CheckCircle2 } from "lucide-react";
import { Badge, Button, Card, CardHeader, EmptyState, ErrorBox, LockedBlock, PageHeader, Select, Spinner, StatCard } from "@/components/ui";
import { TrendChart, type TrendPoint } from "@/components/charts";
import { rpc } from "@/lib/supabase";
import { fmtDate, fmtNum, fmtPct, timeLeft } from "@/lib/format";
import { useAdmin } from "../context";
import { useClasses, useAction } from "../data";

type Dash = {
  k: number; open_count: number; total_responses: number; avg_rate: number | null; avg_score: number | null;
  actions_open: number; actions_overdue: number;
  open_surveys: { id: string; title: string; class_code: string; response_count: number; expected_size: number | null; closes_at: string; public_code: string }[];
  recent_answers: { id: number; text: string; survey_id: string; survey_title: string; question_text: string }[];
  due_actions: { id: string; description: string; due_date: string; status: string; plan_id: string; plan_title: string; overdue: boolean }[];
  retention_due: { id: string; name: string }[];
};

const LS_CLASS = "nhiplop:dash-class";

export default function Dashboard() {
  const { semesterId, profile, semesters } = useAdmin();
  const classes = useClasses(semesterId).data ?? [];
  const [classId, setClassIdState] = useState<string>(() => localStorage.getItem(LS_CLASS) ?? "");
  const setClassId = (v: string) => { setClassIdState(v); localStorage.setItem(LS_CLASS, v); };
  const effectiveClass = classes.some((c) => c.id === classId) ? classId : "";
  const nav = useNavigate();

  const dash = useQuery({
    queryKey: ["dashboard", semesterId, effectiveClass],
    queryFn: () => rpc<Dash>("get_dashboard", { p_semester: semesterId, p_class: effectiveClass || null }),
    refetchInterval: 30_000,
  });
  const trendClass = effectiveClass || classes[0]?.id;
  const trend = useQuery({
    queryKey: ["trend", trendClass],
    enabled: !!trendClass,
    queryFn: () => rpc<{ k: number; points: TrendPoint[] }>("get_class_trend", { p_class: trendClass, p_kind: null }),
  });
  const close = useAction((id: string) => rpc("close_survey", { p_id: id }), { success: "Đã đóng khảo sát", invalidate: [["dashboard"], ["surveys"]] });

  const d = dash.data;
  const hello = profile.full_name ? `Xin chào, ${[profile.academic_title, profile.full_name].filter(Boolean).join(" ")}` : "Tổng quan";

  if (semesters.length === 0) {
    return (
      <>
        <PageHeader title={hello} subtitle="Bắt đầu bằng cách thiết lập học kỳ, học phần và lớp." />
        <Card><EmptyState icon={<ClipboardList />} title="Chưa có dữ liệu" action={<Link to="/app/classes"><Button>Tạo học kỳ đầu tiên</Button></Link>}>
          Thứ tự gợi ý: Học kỳ → Học phần (chuẩn đầu ra, chương) → Lớp → Buổi học → Phát phiếu.
        </EmptyState></Card>
      </>
    );
  }

  return (
    <>
      <PageHeader title={hello} subtitle="Tín hiệu từ lớp học của bạn trong học kỳ đang chọn."
        actions={
          <Select className="h-10 w-auto text-sm" value={effectiveClass} onChange={(e) => setClassId(e.target.value)} aria-label="Lọc theo lớp">
            <option value="">Tất cả lớp</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.display_name}</option>)}
          </Select>
        } />

      {dash.error && <ErrorBox error={dash.error} />}
      {dash.isLoading && <Spinner />}
      {d && (
        <>
          {d.retention_due.length > 0 && (
            <div className="mb-4 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <AlertTriangle className="mt-0.5 size-5 shrink-0" />
              <p>Học kỳ {d.retention_due.map((s) => s.name).join(", ")} đã quá thời gian lưu trữ. Bạn có thể sao lưu rồi xóa phản hồi trong <Link className="font-semibold underline" to="/app/settings">Cài đặt → Dữ liệu</Link>.</p>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <StatCard label="Đang mở" value={d.open_count} icon={<ClipboardList className="size-5" />} />
            <StatCard label="Phản hồi" value={d.total_responses.toLocaleString("vi-VN")} icon={<MessageSquareText className="size-5" />} tone="accent" />
            <StatCard label="Tỉ lệ phản hồi" value={fmtPct(d.avg_rate)} hint="trung bình / sĩ số" icon={<Percent className="size-5" />} tone="green" />
            <StatCard label="Điểm hài lòng" value={d.avg_score == null ? "–" : fmtNum(d.avg_score)} hint={d.avg_score == null ? `cần ≥ ${d.k} phản hồi/phiếu` : "thang 1–5"} icon={<Star className="size-5" />} tone="amber" />
            <StatCard label="Hành động mở" value={d.actions_open} hint={d.actions_overdue ? <span className="font-semibold text-red-600">quá hạn {d.actions_overdue}</span> : "không quá hạn"} icon={<Target className="size-5" />} />
          </div>

          <div className="mt-5 grid gap-5 xl:grid-cols-[1.4fr_1fr]">
            <Card>
              <CardHeader title="Xu hướng điểm theo buổi" subtitle={classes.find((c) => c.id === trendClass)?.display_name ?? "Chưa có lớp"} />
              <div className="p-4">
                {trend.data && trend.data.points.length > 0 ? <TrendChart points={trend.data.points} /> : <EmptyState title="Chưa có khảo sát nào được phát hành" />}
              </div>
            </Card>
            <Card>
              <CardHeader title="Khảo sát đang mở" actions={<Link to="/app/surveys" className="text-sm font-semibold text-brand-700">Tất cả</Link>} />
              <div className="divide-y divide-slate-100">
                {d.open_surveys.length === 0 && <EmptyState title="Không có phiếu nào đang mở" action={<Link to="/app/surveys/new"><Button variant="soft" size="sm">Tạo khảo sát</Button></Link>} />}
                {d.open_surveys.map((s) => (
                  <div key={s.id} className="px-5 py-3">
                    <p className="font-semibold text-ink">{s.title}</p>
                    <p className="text-xs text-muted">{s.class_code} · {s.response_count}{s.expected_size ? `/${s.expected_size}` : ""} phản hồi · {timeLeft(s.closes_at)}</p>
                    <div className="mt-2 flex gap-2">
                      <Button size="sm" icon={<QrCode className="size-4" />} onClick={() => nav(`/app/surveys/${s.id}/present`)}>Chiếu QR</Button>
                      <Button size="sm" variant="outline" loading={close.isPending && close.variables === s.id} onClick={() => close.mutate(s.id)}>Đóng ngay</Button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader title="Ý kiến mới" subtitle={`Chỉ từ khảo sát đã đủ ${d.k} phản hồi`} />
              <div className="divide-y divide-slate-100">
                {d.recent_answers.length === 0 && <div className="p-5"><LockedBlock k={d.k} hint="Chưa có ý kiến mở nào từ khảo sát đủ ngưỡng ẩn danh." /></div>}
                {d.recent_answers.map((a) => (
                  <div key={a.id} className="flex items-start gap-3 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] text-ink">“{a.text}”</p>
                      <p className="mt-0.5 truncate text-xs text-muted">{a.survey_title}</p>
                    </div>
                    <Link to={`/app/improvements?from_survey=${a.survey_id}&answer=${a.id}`}><Button size="sm" variant="soft" icon={<ArrowRight className="size-4" />}>Hành động</Button></Link>
                  </div>
                ))}
              </div>
            </Card>
            <Card>
              <CardHeader title="Hành động đến hạn trong 7 ngày" actions={<Link to="/app/improvements" className="text-sm font-semibold text-brand-700">Kế hoạch</Link>} />
              <div className="divide-y divide-slate-100">
                {d.due_actions.length === 0 && <EmptyState icon={<CheckCircle2 />} title="Không có hành động nào đến hạn" />}
                {d.due_actions.map((a) => (
                  <Link key={a.id} to={`/app/improvements/${a.plan_id}`} className="flex items-start gap-3 px-5 py-3 hover:bg-slate-50">
                    <div className="min-w-0 flex-1">
                      <p className={a.overdue ? "font-semibold text-red-700" : "font-semibold text-ink"}>{a.description}</p>
                      <p className="text-xs text-muted">{a.plan_title}</p>
                    </div>
                    <Badge tone={a.overdue ? "red" : "amber"}>{a.overdue ? "Quá hạn " : "Hạn "}{fmtDate(a.due_date)}</Badge>
                  </Link>
                ))}
              </div>
            </Card>
          </div>
        </>
      )}
    </>
  );
}
