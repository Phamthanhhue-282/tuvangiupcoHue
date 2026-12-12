// Bản sao của hàm che PII trong supabase/functions/submit-response/index.ts (test kiểm tra hai bản giống nhau)
// ---- BẮT ĐẦU redactPII (giữ đồng bộ với src/lib/redact.ts) ----
const RULES: [RegExp, string][] = [
  [/https?:\/\/\S+|www\.\S+/gi, "[đã ẩn liên kết]"],
  [/[\w.+-]+@[\w-]+\.[\w.-]+/gi, "[đã ẩn email]"],
  [/(?:\+?84|\b0)(?:[\s.-]?\d){9,10}\b/g, "[đã ẩn SĐT]"],
  [/\b\d{8,12}\b/g, "[đã ẩn mã số]"],
  [/(?<![\p{L}])(?:[Tt]ôi|[Ee]m|[Mm]ình|[Tt]ớ)\s+(?:tên\s+là|tên|là)\s+\p{Lu}\p{Ll}*(?:\s+\p{Lu}\p{Ll}*){0,3}/gu, "[đã ẩn tên]"],
  [/(?<![\p{L}])(?:[Mm]ã\s+(?:số\s+)?(?:sinh\s+viên|SV)|MSSV|mssv)\s*(?:là|:)?\s*[A-Za-z]*\d[\w-]*/gu, "[đã ẩn mã số]"],
];
export function redactPII(input: string): { text: string; redacted: boolean } {
  let text = input.normalize("NFC").trim();
  let redacted = false;
  for (const [re, rep] of RULES) {
    re.lastIndex = 0;
    if (re.test(text)) {
      redacted = true;
      re.lastIndex = 0;
      text = text.replace(re, rep);
    }
    re.lastIndex = 0;
  }
  return { text, redacted };
}
// ---- KẾT THÚC redactPII ----
