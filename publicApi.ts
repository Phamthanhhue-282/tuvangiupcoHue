// Gọi Edge Function công khai. Trang phiếu KHÔNG tải supabase-js để nhẹ và không đặt cookie.
const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? "";
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? "";

export type PublicQuestion = {
  id: string;
  section?: string;
  type: "likert5" | "single_choice" | "multi_choice" | "open_text";
  text: string;
  help_text?: string;
  likert_labels?: string[];
  options?: { value: string; label: string }[];
  allow_other?: boolean;
  max_choices?: number;
  max_length?: number;
  grid?: boolean;
};
export type PublicSurvey = {
  survey: {
    id: string; kind: string; title: string; course_name: string; course_code: string; app_name: string;
    intro_text?: string; thanks_text?: string; allow_resubmit: boolean; estimated_minutes: number; closes_at: string;
  };
  questions: PublicQuestion[];
};
export type AnswerPayload = { question_id: string; likert?: number; choices?: string[]; other?: string; text?: string };

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

async function call(path: string, init: RequestInit) {
  let res: Response;
  try {
    res = await fetch(`${url}/functions/v1/${path}`, {
      ...init,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(init.headers || {}) },
    });
  } catch {
    throw new ApiError(0, "NETWORK", "Không kết nối được máy chủ.");
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, body?.error?.code ?? "ERROR", body?.error?.message ?? "Có lỗi xảy ra.");
  return body;
}

export function getPublicSurvey(code: string): Promise<PublicSurvey> {
  return call(`get-public-survey?code=${encodeURIComponent(code)}`, { method: "GET" });
}

export function submitResponse(payload: { survey_id: string; code: string; elapsed_ms: number; website: string; answers: AnswerPayload[] }) {
  return call("submit-response", { method: "POST", body: JSON.stringify(payload) });
}
