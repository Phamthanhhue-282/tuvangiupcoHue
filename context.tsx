import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase, check } from "@/lib/supabase";
import { Spinner, Button } from "@/components/ui";
import { useAuth } from "./auth";

export type Semester = { id: string; name: string; academic_year: string; start_date: string; end_date: string; is_current: boolean };
export type Settings = {
  owner_id: string; app_name: string; min_group_size: number; default_hours_a: number; default_hours_b: number; default_hours_c: number;
  default_intro: string | null; default_thanks: string | null; allow_resubmit_default: boolean; blocked_words: string[];
  ai_enabled: boolean; ai_provider: string | null; ai_policy_ack_at: string | null; ai_daily_limit: number; retention_years: number;
};
export type Profile = { id: string; full_name: string; academic_title: string | null; unit: string | null };

type Ctx = {
  semesters: Semester[]; semesterId: string | null; setSemesterId: (id: string | null) => void;
  settings: Settings; profile: Profile; k: number;
};
const AdminCtx = createContext<Ctx>(null as unknown as Ctx);

const LS_SEM = "nhiplop:semester";

export function AdminProvider({ children }: { children: ReactNode }) {
  const { signOut } = useAuth();
  const q = useQuery({
    queryKey: ["bootstrap"],
    queryFn: async () => {
      const [profile, settings, semesters] = await Promise.all([
        supabase.from("profiles").select("*").maybeSingle(),
        supabase.from("app_settings").select("*").maybeSingle(),
        supabase.from("semesters").select("*").order("start_date", { ascending: false }),
      ]);
      // cập nhật trạng thái khảo sát theo giờ (phòng khi pg_cron chưa bật)
      supabase.rpc("refresh_survey_statuses").then(() => undefined);
      return { profile: check(profile) as Profile | null, settings: check(settings) as Settings | null, semesters: (check(semesters) ?? []) as Semester[] };
    },
  });
  const [semesterId, setSem] = useState<string | null>(() => localStorage.getItem(LS_SEM));
  const semesters = q.data?.semesters ?? [];
  useEffect(() => {
    if (!q.data) return;
    if (semesterId && semesters.some((s) => s.id === semesterId)) return;
    setSem(semesters.find((s) => s.is_current)?.id ?? semesters[0]?.id ?? null);
  }, [q.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const setSemesterId = (id: string | null) => { setSem(id); if (id) localStorage.setItem(LS_SEM, id); else localStorage.removeItem(LS_SEM); };

  const value = useMemo(() => q.data?.settings && q.data.profile ? {
    semesters, semesterId, setSemesterId, settings: q.data.settings, profile: q.data.profile,
    k: Math.max(5, q.data.settings.min_group_size),
  } : null, [q.data, semesterId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (q.isLoading) return <Spinner />;
  if (!value) {
    return (
      <div className="grid min-h-dvh place-items-center p-6 text-center">
        <div className="max-w-md">
          <h1 className="text-xl font-bold">Tài khoản này không có quyền quản trị</h1>
          <p className="mt-2 text-sm text-muted">Nhịp Lớp chỉ dành cho một tài khoản giảng viên (tài khoản được tạo đầu tiên). Nếu bạn là giảng viên, hãy kiểm tra lại các bước cài đặt cơ sở dữ liệu.</p>
          {q.error && <p className="mt-2 text-xs text-red-600">{String((q.error as Error).message)}</p>}
          <Button className="mt-4" variant="outline" onClick={signOut}>Đăng xuất</Button>
        </div>
      </div>
    );
  }
  return <AdminCtx.Provider value={value}>{children}</AdminCtx.Provider>;
}
export const useAdmin = () => useContext(AdminCtx);
