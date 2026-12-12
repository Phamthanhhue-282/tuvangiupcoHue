/** Màu thang Likert phân kỳ theo bộ nhận diện: đỏ APAG → xám → chàm APAG */
export const LIKERT_COLORS = ["#e11d48", "#fb7185", "#cbd5e1", "#818cf8", "#3730a3"];
export const SERIES_COLORS = ["#3730a3", "#e11d48", "#0d9488", "#d97706", "#6366f1", "#be123c", "#0369a1", "#7c3aed"];

/** Quy đổi câu đảo chiều */
export const adjustLikert = (v: number, reverse: boolean) => (reverse ? 6 - v : v);

export function mean(values: number[]): number | null {
  if (!values.length) return null;
  return Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100) / 100;
}

/** Màu cho điểm trung bình 1–5 */
export function scoreTone(v: number | null | undefined): "good" | "warn" | "bad" | "none" {
  if (v === null || v === undefined) return "none";
  if (v >= 4) return "good";
  if (v >= 3.4) return "warn";
  return "bad";
}

/** Chống chèn công thức khi xuất Excel/CSV (SEC-13) */
export function safeCell(v: unknown): string | number {
  if (typeof v === "number") return v;
  const s = v === null || v === undefined ? "" : String(v);
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}
