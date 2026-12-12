// Edge Function: get-public-survey  (SRS 8.1)
// Sinh viên lấy nội dung phiếu theo mã. KHÔNG đọc/ghi địa chỉ IP hay thông tin trình duyệt; KHÔNG ghi log nội dung.
// Triển khai với "Verify JWT" TẮT (verify_jwt = false) vì sinh viên không đăng nhập.

const ALLOWED_ORIGIN = Deno.env.get("ALLOWED_ORIGIN") ?? "*";
const CODE_RE = /^[A-HJ-NP-Z2-9]{8}$/;

function serviceKey(): string {
  const direct = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SECRET_KEY");
  if (direct) return direct;
  const many = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (many) {
    try {
      const obj = JSON.parse(many) as Record<string, string>;
      return obj.default ?? Object.values(obj)[0];
    } catch { /* bỏ qua */ }
  }
  throw new Error("missing service key");
}

function corsHeaders(origin: string | null): Record<string, string> {
  const allow = ALLOWED_ORIGIN === "*" ? "*" : (origin && ALLOWED_ORIGIN.split(",").map((s) => s.trim()).includes(origin) ? origin : ALLOWED_ORIGIN.split(",")[0]);
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Vary": "Origin",
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
  };
}

function json(status: number, body: unknown, origin: string | null) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders(origin) });
}

const UNAVAILABLE = { error: { code: "SURVEY_UNAVAILABLE", message: "Phiếu khảo sát không tồn tại hoặc đã đóng." } };

// Gọi hàm SQL qua REST bằng khóa máy chủ (chỉ tồn tại trong Secrets của Edge Function, không bao giờ ở giao diện).
// Không dùng thư viện ngoài để triển khai được bằng cách dán một file trong Supabase Dashboard.
async function rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  const key = serviceKey();
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: key, Authorization: `Bearer ${key}` },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`rpc ${fn} ${res.status}`);
  const txt = await res.text();
  return (txt ? JSON.parse(txt) : null) as T;
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(origin) });
  if (req.method !== "GET" && req.method !== "POST") {
    return json(405, { error: { code: "METHOD_NOT_ALLOWED", message: "Phương thức không hợp lệ." } }, origin);
  }
  try {
    let raw = new URL(req.url).searchParams.get("code") ?? "";
    if (!raw && req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      raw = typeof body?.code === "string" ? body.code : "";
    }
    const code = raw.toUpperCase().replace(/\s+/g, "");
    if (!CODE_RE.test(code)) return json(404, UNAVAILABLE, origin);

    // Giới hạn dò mã: 60 lượt/phút theo 2 ký tự đầu mã (không theo IP)
    const allowed = await rpc<boolean>("hit_rate", { p_key: `lookup:${code.slice(0, 2)}`, p_limit: 60 });
    if (!allowed) return json(429, { error: { code: "RATE_LIMITED", message: "Có quá nhiều yêu cầu, vui lòng thử lại sau ít phút." } }, origin);

    const data = await rpc<unknown>("public_get_survey", { p_code: code });
    if (!data) return json(404, UNAVAILABLE, origin);
    return json(200, data, origin);
  } catch (_e) {
    return json(500, { error: { code: "INTERNAL", message: "Hệ thống đang bận, vui lòng thử lại." } }, origin);
  }
});
