import { Suspense, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  LayoutDashboard, BookOpen, Users, Library, ClipboardList, BarChart3, Target, FileText, Settings as Cog,
  LogOut, Zap, Menu, X, LayoutTemplate, MoreHorizontal,
} from "lucide-react";
import { ApagLogo } from "@/components/Brand";
import { Button, Select, Spinner, cn } from "@/components/ui";
import { useAuth } from "./auth";
import { useAdmin } from "./context";
import { QuickSurveyDialog } from "./QuickSurvey";

const NAV = [
  { to: "/app", label: "Tổng quan", icon: LayoutDashboard, end: true },
  { to: "/app/courses", label: "Học phần", icon: BookOpen },
  { to: "/app/classes", label: "Lớp & học kỳ", icon: Users },
  { to: "/app/questions", label: "Ngân hàng câu hỏi", icon: Library },
  { to: "/app/templates", label: "Mẫu khảo sát", icon: LayoutTemplate },
  { to: "/app/surveys", label: "Khảo sát", icon: ClipboardList },
  { to: "/app/analytics", label: "Phân tích", icon: BarChart3 },
  { to: "/app/improvements", label: "Cải tiến", icon: Target },
  { to: "/app/reports", label: "Báo cáo", icon: FileText },
  { to: "/app/settings", label: "Cài đặt", icon: Cog },
];

export default function AdminLayout() {
  const { signOut, session } = useAuth();
  const { semesters, semesterId, setSemesterId, settings, profile } = useAdmin();
  const [drawer, setDrawer] = useState(false);
  const [quick, setQuick] = useState(false);
  const nav = useNavigate();

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="bg-brand-gradient px-5 pb-5 pt-6 text-white">
        <div className="flex flex-col items-center text-center">
          <ApagLogo className="size-14" />
          <p className="mt-3 text-lg font-extrabold leading-tight text-white">{settings.app_name}</p>
          <p className="text-xs text-brand-200">{[profile.academic_title, profile.full_name].filter(Boolean).join(" ") || session?.user.email}</p>
        </div>
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label="Điều hướng chính">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} onClick={() => setDrawer(false)}
            className={({ isActive }) => cn("flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors",
              isActive ? "bg-brand-900 text-white shadow" : "text-body hover:bg-slate-100")}>
            <n.icon className="size-[18px]" aria-hidden /> {n.label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-slate-100 p-3">
        <button onClick={signOut} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-body hover:bg-slate-100">
          <LogOut className="size-[18px]" /> Đăng xuất
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-surface">
      {/* Sidebar máy tính */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-[264px] border-r border-slate-200 bg-white lg:block">{sidebar}</aside>

      {/* Drawer điện thoại */}
      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setDrawer(false)} />
          <aside className="absolute inset-y-0 left-0 w-[280px] bg-white shadow-2xl">
            <button className="absolute right-2 top-2 z-10 rounded-lg p-2 text-white" onClick={() => setDrawer(false)} aria-label="Đóng menu"><X className="size-5" /></button>
            {sidebar}
          </aside>
        </div>
      )}

      <div className="lg:pl-[264px] print:pl-0">
        <header className="no-print sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
          <div className="flex items-center gap-3 px-4 py-3 md:px-6">
            <button className="rounded-lg p-2 hover:bg-slate-100 lg:hidden" onClick={() => setDrawer(true)} aria-label="Mở menu"><Menu className="size-5" /></button>
            <div className="flex min-w-0 items-center gap-2">
              <label htmlFor="sem" className="hidden text-sm font-semibold text-muted sm:block">Học kỳ</label>
              <Select id="sem" className="h-10 w-auto min-w-0 max-w-[200px] text-sm" value={semesterId ?? ""} onChange={(e) => setSemesterId(e.target.value || null)}>
                {semesters.length === 0 && <option value="">Chưa có học kỳ</option>}
                {semesters.map((s) => <option key={s.id} value={s.id}>{s.name}{s.is_current ? " (hiện tại)" : ""}</option>)}
              </Select>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <Button variant="accent" size="sm" icon={<Zap className="size-4" />} onClick={() => setQuick(true)}>Phiếu nhanh</Button>
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-4 pb-28 pt-6 md:px-6 lg:pb-10 print:max-w-none print:p-0">
          <Suspense fallback={<Spinner />}><Outlet /></Suspense>
        </main>
      </div>

      {/* Thanh điều hướng dưới (điện thoại) */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label="Điều hướng nhanh">
        {[
          { to: "/app", label: "Tổng quan", icon: LayoutDashboard, end: true },
          { to: "/app/surveys", label: "Khảo sát", icon: ClipboardList },
        ].map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cn("flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold", isActive ? "text-brand-900" : "text-muted")}>
            <n.icon className="size-5" /> {n.label}
          </NavLink>
        ))}
        <button onClick={() => setQuick(true)} className="flex flex-col items-center py-1.5">
          <span className="grid size-10 place-items-center rounded-full bg-accent-600 text-white shadow-lg"><Zap className="size-5" /></span>
          <span className="sr-only">Phiếu nhanh</span>
        </button>
        <NavLink to="/app/analytics" className={({ isActive }) => cn("flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold", isActive ? "text-brand-900" : "text-muted")}>
          <BarChart3 className="size-5" /> Phân tích
        </NavLink>
        <button onClick={() => setDrawer(true)} className="flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold text-muted">
          <MoreHorizontal className="size-5" /> Thêm
        </button>
      </nav>

      <QuickSurveyDialog open={quick} onClose={() => setQuick(false)} onCreated={(id) => { setQuick(false); nav(`/app/surveys/${id}/present`); }} />
    </div>
  );
}
