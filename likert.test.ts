import { describe, expect, it } from "vitest";
import { adjustLikert, mean, safeCell, scoreTone } from "./likert";

describe("likert", () => {
  it("quy đổi đảo chiều", () => {
    expect(adjustLikert(1, true)).toBe(5);
    expect(adjustLikert(4, false)).toBe(4);
  });
  it("trung bình làm tròn 2 chữ số", () => {
    expect(mean([5, 4, 4, 3, 2])).toBe(3.6);
    expect(mean([])).toBeNull();
  });
  it("màu điểm", () => {
    expect(scoreTone(4.2)).toBe("good");
    expect(scoreTone(3.5)).toBe("warn");
    expect(scoreTone(2.9)).toBe("bad");
  });
  it("chống chèn công thức (AC-SEC-13)", () => {
    expect(safeCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(safeCell("+1")).toBe("'+1");
    expect(safeCell("-a")).toBe("'-a");
    expect(safeCell("@x")).toBe("'@x");
    expect(safeCell("bình thường")).toBe("bình thường");
    expect(safeCell(3)).toBe(3);
  });
});
