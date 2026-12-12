import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Zap } from "lucide-react";
import { Button, Field, Modal, Select } from "@/components/ui";
import { supabase, check, rpc } from "@/lib/supabase";
import { fmtDate, todayISO } from "@/lib/format";
import { useAdmin } from "./context";
import { useClasses, type Session } from "./data";
import { toast } from "sonner";

const NEW = "__new__";

export function QuickSurveyDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (surveyId: string) => void }) {
  const { semesterId } = useAdmin();
  const classes = useClasses(semesterId).data?.filter((c) => c.status === "active") ?? [];
  const today = todayISO();
  const allSessions = useQuery({
    queryKey: ["sessions-quick", semesterId, open],
    enabled: open && classes.length > 0,
    queryFn: async () => check(await supabase.from("class_sessions").select("*").in("class_id", classes.map((c) => c.id)).order("session_no")) as Session[],
  });
  const [classId, setClassId] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [busy, setBusy] = useState(false);

  // mặc định: lớp có buổi học hôm nay
  useEffect(() => {
    if (!open || classId) return;
    const todays = allSessions.data?.find((s) => s.session_date === today);
    setClassId(todays?.class_id ?? classes[0]?.id ?? "");
  }, [open, allSessions.data, classes, classId, today]);

  const sessions = useMemo(() => (allSessions.data ?? []).filter((s) => s.class_id === classId), [allSessions.data, classId]);
  useEffect(() => {
    const t = sessions.find((s) => s.session_date === today) ?? [...sessions].reverse().find((s) => s.session_date <= today);
    setSessionId(t?.id ?? NEW);
  }, [sessions, today]);

  const go = async () => {
    if (!classId) return;
    setBusy(true);
    try {
      let sid = sessionId;
      if (sid === NEW) {
        const next = (sessions.reduce((m, s) => Math.max(m, s.session_no), 0) || 0) + 1;
        const r = check(await supabase.from("class_sessions").insert({ class_id: classId, session_no: next, session_date: today, format: "mixed" }).select("id").single()) as { id: string };
        sid = r.id;
      }
      const surveyId = await rpc<string>("create_survey_from_template", { p_template: null, p_class: classId, p_kind: "A", p_session: sid, p_chapter: null, p_topic: null });
      await rpc("publish_survey", { p_id: surveyId, p_opens_at: null, p_closes_at: null });
      toast.success("Đã phát hành phiếu sau tiết học");
      setClassId("");
      onCreated(surveyId);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={() => { setClassId(""); onClose(); }} title="Phiếu nhanh sau tiết học"
      footer={<>
        <Button variant="outline" onClick={onClose}>Hủy</Button>
        <Button variant="accent" icon={<Zap className="size-4" />} loading={busy} disabled={!classId} onClick={go}>Phát hành & chiếu QR</Button>
      </>}>
      {classes.length === 0 ? (
        <p className="text-sm text-muted">Học kỳ đang chọn chưa có lớp nào. Hãy vào <b>Lớp & học kỳ</b> để tạo lớp trước.</p>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted">Dùng mẫu A mặc định (7 câu, khoảng 2 phút), mở trong thời hạn mặc định.</p>
          <Field label="Lớp">
            <Select value={classId} onChange={(e) => setClassId(e.target.value)}>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.display_name}</option>)}
            </Select>
          </Field>
          <Field label="Buổi học">
            <Select value={sessionId} onChange={(e) => setSessionId(e.target.value)}>
              {sessions.map((s) => <option key={s.id} value={s.id}>Buổi {s.session_no} · {fmtDate(s.session_date)}{s.content ? ` · ${s.content}` : ""}</option>)}
              <option value={NEW}>+ Tạo buổi mới hôm nay ({fmtDate(today)})</option>
            </Select>
          </Field>
        </div>
      )}
    </Modal>
  );
}
