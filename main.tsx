import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import "./index.css";
import HomePage from "./public/HomePage";
import SurveyPage from "./public/SurveyPage";
import PrivacyPage from "./public/PrivacyPage";
import NotFound from "./public/NotFound";
import { Spinner } from "./components/ui";

// Vùng quản trị tách bundle riêng (không tải khi sinh viên mở phiếu)
const AdminApp = lazy(() => import("./admin/AdminApp"));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Suspense fallback={<Spinner />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/s/:code" element={<SurveyPage />} />
          <Route path="/quyen-rieng-tu" element={<PrivacyPage />} />
          <Route path="/login" element={<AdminApp />} />
          <Route path="/reset-password" element={<AdminApp />} />
          <Route path="/app/*" element={<AdminApp />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  </StrictMode>,
);
