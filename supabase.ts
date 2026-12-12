import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabaseConfigured = Boolean(url && key);

// Chỉ dùng khóa công khai (anon/publishable). Mọi quyền được bảo vệ bằng RLS.
export const supabase = createClient(url ?? "https://example.supabase.co", key ?? "missing", {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: "nhiplop-auth" },
});

/** Ném lỗi tiếng Việt dễ hiểu từ lỗi Supabase */
export function check<T>(res: { data: T; error: { message: string; code?: string } | null }): T {
  if (res.error) throw new Error(viError(res.error));
  return res.data;
}

export function viError(e: { message: string; code?: string }): string {
  const m = e.message || "";
  if (e.code === "23505" || /duplicate key/i.test(m)) return "Dữ liệu bị trùng (ví dụ mã đã tồn tại).";
  if (e.code === "23503" || /foreign key/i.test(m)) return "Không thể xóa vì dữ liệu đang được sử dụng ở nơi khác (chỉ có thể lưu trữ).";
  if (e.code === "42501" || /permission|forbidden|row-level security/i.test(m)) return "Bạn không có quyền thực hiện thao tác này.";
  if (/check constraint|violates check/i.test(m)) return "Giá trị nhập vào không hợp lệ.";
  if (/Failed to fetch|NetworkError/i.test(m)) return "Không kết nối được máy chủ. Kiểm tra mạng và thử lại.";
  return m;
}

export async function rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args ?? {});
  if (error) throw new Error(viError(error));
  return data as T;
}

export async function logAction(action: string, entity?: string, entityId?: string, meta?: Record<string, unknown>) {
  try {
    await supabase.rpc("log_action", { p_action: action, p_entity: entity ?? null, p_entity_id: entityId ?? null, p_meta: meta ?? null });
  } catch {
    /* không chặn thao tác chính */
  }
}
