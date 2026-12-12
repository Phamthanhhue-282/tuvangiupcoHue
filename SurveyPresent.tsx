import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { Maximize2, X, Users, Clock } from "lucide-react";
import { ApagLogo } from "@/components/Brand";
import { Spinner } from "@/components/ui";
import { supabase, check } from "@/lib/supabase";
import { timeLeft } from "@/lib/format";
import { publicBase, surveyLink } from "./Surveys";

type Row = { id: string; title: string; public_code: string | null; status: string; closes_at: string | null; opens_at: string | null; response_count: number; classes: { display_name: string; expected_size: number | null } };

/** Màn hình chiếu QR (FR-SV-06): chỉ hiện con số, KHÔNG hiện nội dung phản hồi */
export default function SurveyPresent() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const q = useQuery({
    queryKey: ["present", id],
    queryFn: async () => check(await supabase.from("surveys").select("id,title,public_code,status,closes_at,opens_at,response_count,classes(display_name,expected_size)").eq("id", id).single()) as unknown as Row,
    refetchInterval: 10_000,
  });
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 30_000); return () => clearInterval(t); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.fullscreenElement) nav(-1); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [nav]);

  if (q.isLoading) return <Spinner />;
  const s = q.data;
  if (!s || !s.public_code) return <div className="p-10 text-center">Khảo sát chưa được phát hành.</div>;
  const link = surveyLink(s.public_code);
  const shortLink = `${publicBase().replace(/^https?:\/\//, "")}/s/${s.public_code}`;
  const isOpen = s.status === "open";

  return (
    <div className="hero-pattern flex min-h-dvh flex-col text-white">
      <div className="flex items-center gap-3 px-6 py-4">
        <ApagLogo className="size-11" />
        <div className="min-w-0">
          <p className="truncate text-lg font-bold text-white">{s.title}</p>
          <p className="text-sm text-brand-200">{s.classes.display_name}</p>
        </div>
        <div className="ml-auto flex gap-2">
          <button className="rounded-xl bg-white/10 p-3 hover:bg-white/20" aria-label="Toàn màn hình" onClick={() => document.documentElement.requestFullscreen?.()}><Maximize2 className="size-5" /></button>
          <button className="rounded-xl bg-white/10 p-3 hover:bg-white/20" aria-label="Thoát (Esc)" onClick={() => { if (document.fullscreenElement) document.exitFullscreen(); nav(-1); }}><X className="size-5" /></button>
        </div>
      </div>
      <div className="flex flex-1 flex-col items-center justify-center gap-8 px-6 pb-10 lg:flex-row lg:gap-16">
        <div className="rounded-[32px] bg-white p-5 shadow-2xl">
          <QRCodeSVG value={link} level="M" marginSize={1} fgColor="#1e1b4b" style={{ width: "min(60vh, 80vw)", height: "min(60vh, 80vw)" }} title="Mã QR vào phiếu" />
        </div>
        <div className="text-center lg:text-left">
          <p className="text-lg font-semibold text-brand-200">Quét mã QR hoặc vào</p>
          <p className="mt-1 break-all text-2xl font-bold text-white md:text-3xl">{shortLink}</p>
          <p className="mt-6 text-lg font-semibold text-brand-200">Mã phiếu</p>
          <p className="font-mono text-6xl font-extrabold tracking-[0.2em] text-white md:text-7xl">{s.public_code}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3 lg:justify-start">
            <div className="flex items-center gap-3 rounded-2xl bg-white/10 px-5 py-3">
              <Users className="size-7 text-accent-500" />
              <div><p className="text-sm text-brand-200">Đã nhận</p><p className="text-3xl font-extrabold text-white" aria-live="polite">{s.response_count}{s.classes.expected_size ? <span className="text-lg text-brand-200"> / {s.classes.expected_size}</span> : null} phản hồi</p></div>
            </div>
            <div className="flex items-center gap-3 rounded-2xl bg-white/10 px-5 py-3">
              <Clock className="size-7 text-accent-500" />
              <div><p className="text-sm text-brand-200">{isOpen ? "Thời gian" : "Trạng thái"}</p><p className="text-xl font-bold text-white">{isOpen ? timeLeft(s.closes_at) : s.status === "scheduled" ? "Chưa đến giờ mở" : "Đã đóng"}</p></div>
            </div>
          </div>
          <p className="mt-6 max-w-md text-sm text-brand-200">🔒 Phản hồi hoàn toàn ẩn danh · không cần đăng nhập · có thể bỏ qua câu bất kỳ.</p>
        </div>
      </div>
    </div>
  );
}
