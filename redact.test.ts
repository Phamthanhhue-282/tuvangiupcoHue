import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { redactPII } from "./redact";

const hidden = (s: string) => redactPII(s);

describe("redactPII (AC-SEC-11)", () => {
  const mustRedact: [string, string][] = [
    ["Liên hệ em qua nguyenvana@gmail.com nhé", "[đã ẩn email]"],
    ["mail: sv.2024+abc@apag.edu.vn", "[đã ẩn email]"],
    ["SĐT em 0905123456", "[đã ẩn SĐT]"],
    ["gọi 0905 123 456 giúp em", "[đã ẩn SĐT]"],
    ["số 090.512.3456", "[đã ẩn SĐT]"],
    ["+84 905 123 456 là số của em", "[đã ẩn SĐT]"],
    ["84905123456", "[đã ẩn SĐT]"],
    ["MSSV 2156010123", "[đã ẩn"],
    ["em là 21560101", "[đã ẩn mã số]"],
    ["mã số sinh viên: QT21A0123", "[đã ẩn mã số]"],
    ["Xem thêm https://facebook.com/em.abc", "[đã ẩn liên kết]"],
    ["link www.example.com/abc", "[đã ẩn liên kết]"],
    ["Em tên là Nguyễn Văn A, mong thầy giảng chậm hơn", "[đã ẩn tên]"],
    ["em tên Trần Thị Bích Ngọc", "[đã ẩn tên]"],
    ["Tôi là Lê Minh", "[đã ẩn tên]"],
    ["mình là Đặng Quốc Huy ạ", "[đã ẩn tên]"],
  ];
  for (const [input, marker] of mustRedact) {
    it(`che: ${input}`, () => {
      const r = hidden(input);
      expect(r.redacted).toBe(true);
      expect(r.text).toContain(marker);
    });
  }

  it("không còn số điện thoại gốc", () => {
    expect(hidden("SĐT em 0905123456").text).not.toMatch(/\d{6,}/);
  });
  it("không còn tên gốc", () => {
    expect(hidden("Em tên là Nguyễn Văn A").text).not.toContain("Nguyễn");
  });

  const mustKeep = [
    "Thầy giảng hơi nhanh, mong có thêm ví dụ công văn thực tế.",
    "Em là sinh viên năm nhất nên phần này khó",
    "Tiết 3 đến tiết 5 hơi dài, nên nghỉ giải lao 10 phút.",
    "Chương 2 có 15 trang tài liệu, khá nhiều.",
    "Em thấy bài tập số 4 hay.",
    "Năm 2026 em mong được thực hành nhiều hơn",
    "Điểm 8.5 là hợp lý",
    "Mình là người hướng nội nên ngại phát biểu",
  ];
  for (const s of mustKeep) {
    it(`giữ nguyên: ${s}`, () => {
      const r = hidden(s);
      expect(r.redacted).toBe(false);
      expect(r.text).toBe(s);
    });
  }

  it("chuẩn hóa NFC và cắt khoảng trắng", () => {
    expect(hidden("  Tốt  ").text).toBe("Tốt");
  });

  it("bản trong Edge Function giống hệt bản trong frontend", () => {
    const fn = readFileSync(new URL("../../supabase/functions/submit-response/index.ts", import.meta.url), "utf8");
    const lib = readFileSync(new URL("./redact.ts", import.meta.url), "utf8");
    const block = (s: string) => s.slice(s.indexOf("// ---- BẮT ĐẦU redactPII"), s.indexOf("// ---- KẾT THÚC redactPII ----"));
    expect(block(lib)).toBe(block(fn));
  });
});

describe("Edge Function không đọc định danh (AC-SEC-05)", () => {
  for (const f of ["submit-response", "get-public-survey"]) {
    it(f, () => {
      const src = readFileSync(new URL(`../../supabase/functions/${f}/index.ts`, import.meta.url), "utf8");
      expect(src).not.toMatch(/x-forwarded-for|x-real-ip|cf-connecting-ip|user-agent/i);
      expect(src).not.toMatch(/console\.(log|info|debug|warn|error)/);
    });
  }
});
