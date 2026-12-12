const TZ = "Asia/Ho_Chi_Minh";

export function fmtDate(v?: string | Date | null): string {
  if (!v) return "";
  const d = typeof v === "string" ? new Date(v.length === 10 ? v + "T00:00:00+07:00" : v) : v;
  return new Intl.DateTimeFormat("vi-VN", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
}
export function fmtDateTime(v?: string | Date | null): string {
  if (!v) return "";
  const d = typeof v === "string" ? new Date(v) : v;
  return new Intl.DateTimeFormat("vi-VN", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(d);
}
export function fmtNum(v: number | string | null | undefined, digits = 2): string {
  if (v === null || v === undefined || v === "") return "–";
  const n = typeof v === "string" ? Number(v) : v;
  if (Number.isNaN(n)) return "–";
  return new Intl.NumberFormat("vi-VN", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
}
export function fmtPct(v: number | string | null | undefined, digits = 0): string {
  if (v === null || v === undefined) return "–";
  return fmtNum(v, digits) + "%";
}
/** Giá trị cho <input type="datetime-local"> theo giờ Việt Nam */
export function toLocalInput(d: Date): string {
  const p = new Intl.DateTimeFormat("sv-SE", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(d);
  return p.replace(" ", "T");
}
export function fromLocalInput(s: string): string {
  return new Date(s + ":00+07:00").toISOString();
}
export function todayISO(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: TZ }).format(new Date());
}
export function timeLeft(iso?: string | null): string {
  if (!iso) return "";
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "đã hết hạn";
  const m = Math.floor(ms / 60000);
  if (m < 60) return `còn ${m} phút`;
  const h = Math.floor(m / 60);
  if (h < 48) return `còn ${h} giờ ${m % 60} phút`;
  return `còn ${Math.floor(h / 24)} ngày`;
}
