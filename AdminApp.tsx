import { Suspense, lazy } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { AuthProvider, useAuth } from "./auth";
import { AdminProvider } from "./context";
import { LoginPage, ResetPasswordPage, MfaChallenge } from "./LoginPage";
import AdminLayout from "./AdminLayout";
import { Spinner } from "@/components/ui";
import { supabaseConfigured } from "@/lib/supabase";
import { SetupMissing } from "./SetupMissing";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const Courses = lazy(() => import("./pages/Courses"));
const CourseDetail = lazy(() => import("./pages/CourseDetail"));
const Classes = lazy(() => import("./pages/Classes"));
const ClassDetail = lazy(() => import("./pages/ClassDetail"));
const Questions = lazy(() => import("./pages/Questions"));
const Templates = lazy(() => import("./pages/Templates"));
const TemplateEditor = lazy(() => import("./pages/TemplateEditor"));
const Surveys = lazy(() => import("./pages/Surveys"));
const SurveyNew = lazy(() => import("./pages/SurveyNew"));
const SurveyEdit = lazy(() => import("./pages/SurveyEdit"));
const SurveyPresent = lazy(() => import("./pages/SurveyPresent"));
const SurveyResults = lazy(() => import("./pages/SurveyResults"));
const Analytics = lazy(() => import("./pages/Analytics"));
const Improvements = lazy(() => import("./pages/Improvements"));
const ImprovementDetail = lazy(() => import("./pages/ImprovementDetail"));
const Reports = lazy(() => import("./pages/Reports"));
const Settings = lazy(() => import("./pages/Settings"));

const qc = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } },
});

export default function AdminApp() {
  if (!supabaseConfigured) return <SetupMissing />;
  return (
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <Toaster richColors position="top-center" closeButton />
        <Gate />
      </AuthProvider>
    </QueryClientProvider>
  );
}

function Gate() {
  const { pathname } = useLocation();
  const { session, loading, needsMfa } = useAuth();
  if (loading) return <Spinner />;
  if (pathname.startsWith("/reset-password")) return <ResetPasswordPage />;
  if (pathname.startsWith("/login")) {
    if (session && !needsMfa) return <Navigate to="/app" replace />;
    return session && needsMfa ? <MfaChallenge /> : <LoginPage />;
  }
  if (!session) return <Navigate to="/login" replace state={{ from: pathname }} />;
  if (needsMfa) return <MfaChallenge />;
  return (
    <AdminProvider>
      <Routes>
        <Route path="surveys/:id/present" element={<Suspense fallback={<Spinner />}><SurveyPresent /></Suspense>} />
        <Route element={<AdminLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="courses" element={<Courses />} />
          <Route path="courses/:id" element={<CourseDetail />} />
          <Route path="classes" element={<Classes />} />
          <Route path="classes/:id" element={<ClassDetail />} />
          <Route path="questions" element={<Questions />} />
          <Route path="templates" element={<Templates />} />
          <Route path="templates/:id" element={<TemplateEditor />} />
          <Route path="surveys" element={<Surveys />} />
          <Route path="surveys/new" element={<SurveyNew />} />
          <Route path="surveys/:id" element={<SurveyEdit />} />
          <Route path="surveys/:id/results" element={<SurveyResults />} />
          <Route path="analytics" element={<Analytics />} />
          <Route path="improvements" element={<Improvements />} />
          <Route path="improvements/:id" element={<ImprovementDetail />} />
          <Route path="reports" element={<Reports />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/app" replace />} />
        </Route>
      </Routes>
    </AdminProvider>
  );
}
