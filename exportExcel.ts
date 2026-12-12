import { toast } from "sonner";
import { rpc, logAction } from "@/lib/supabase";
import { safeCell } from "@/lib/likert";
import { fmtDate } from "@/lib/format";
import { vi } from "@/i18n/vi";
import type { Profile } from "./context";
import { choiceItems, type OpenItem, type SurveyStats } from "./stats";

const BRAND = "FF1E1B4B";

async function newBook() {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Nhịp Lớp";
  wb.created = new Date();
  return wb;
}
type WB = Awaited<ReturnType<typeof newBook>>;

function header(ws: ReturnType<WB["addWorksheet"]>, cols: { header: string; key: string; width: number }[]) {
  ws.columns = cols;
  const r = ws.getRow(1);
  r.font = { bold: true, color: { argb: "FFFFFFFF" } };
  r.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BRAND } };
  r.alignment = { vertical: "middle", wrapText: true };
  ws.views = [{ state: "frozen", ySplit: 1 }];
}

async function download(wb: WB, filename: string) {
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename.replace(/[\\/:*?"<>|]+/g, "_");
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Thêm 3 sheet của một khảo sát vào workbook (FR-RP-01). Trả về false nếu chưa đủ k. */
export async function addSurveySheets(wb: WB, surveyId: string, profile: Profile, prefix = "") {
  const st = await rpc<SurveyStats>("get_survey_stats", { p_survey: surveyId });
  const s = st.survey;
  const info = wb.addWorksheet(`${prefix}Thông tin`.slice(0, 31));
  header(info, [{ header: "Mục", key: "k", width: 28 }, { header: "Giá trị", key: "v", width: 70 }]);
  const rows: [string, unknown][] = [
    ["Khảo sát", s.title], ["Loại phiếu", `${s.kind} – ${vi.kinds[s.kind]}`], ["Học phần", `${s.course_code} – ${s.course_name}`],
    ["Lớp", s.class_name], ["Sĩ số", s.expected_size ?? ""], ["Số phản hồi", s.response_count],
    ["Thời gian mở", `${fmtDate(s.opens_at)} – ${fmtDate(s.closes_at)}`],
    ["Giảng viên", [profile.academic_title, profile.full_name].filter(Boolean).join(" ")], ["Đơn vị", profile.unit ?? ""],
    ["Ngày xuất", fmtDate(new Date())], ["Ghi chú", `Số liệu chỉ hiển thị khi có từ ${st.k} phản hồi. Không có dữ liệu định danh hay thời gian gửi.`],
  ];
  rows.forEach(([k, v]) => info.addRow({ k: safeCell(k), v: safeCell(v) }));

  const sum = wb.addWorksheet(`${prefix}Tổng hợp`.slice(0, 31));
  if (st.suppressed) {
    header(sum, [{ header: "Thông báo", key: "m", width: 80 }]);
    sum.addRow({ m: `Chưa đủ dữ liệu: khảo sát cần ít nhất ${st.k} phản hồi để bảo vệ ẩn danh.` });
    return false;
  }
  header(sum, [
    { header: "STT", key: "i", width: 6 }, { header: "Câu hỏi", key: "q", width: 60 }, { header: "Loại", key: "t", width: 14 },
    { header: "Tiêu chí", key: "c", width: 14 }, { header: "Số trả lời", key: "n", width: 11 }, { header: "Trung bình", key: "m", width: 11 },
    { header: "Độ lệch chuẩn", key: "sd", width: 13 }, { header: "% đồng ý (4–5)", key: "a", width: 14 },
    { header: "Mức 1", key: "d1", width: 8 }, { header: "Mức 2", key: "d2", width: 8 }, { header: "Mức 3", key: "d3", width: 8 },
    { header: "Mức 4", key: "d4", width: 8 }, { header: "Mức 5", key: "d5", width: 8 }, { header: "Phân bố lựa chọn", key: "ch", width: 60 },
  ]);
  st.questions.forEach((q, i) => {
    sum.addRow({
      i: i + 1, q: safeCell(q.grid ? `${q.help_text} → ${q.text}` : q.text), t: vi.qTypes[q.type], c: vi.criteria[q.criterion], n: q.answered,
      m: q.mean ?? "", sd: q.sd ?? "", a: q.agree_pct ?? "",
      d1: q.dist?.["1"] ?? "", d2: q.dist?.["2"] ?? "", d3: q.dist?.["3"] ?? "", d4: q.dist?.["4"] ?? "", d5: q.dist?.["5"] ?? "",
      ch: safeCell(q.type.includes("choice") ? choiceItems(q).map((o) => `${o.label}: ${o.count}`).join("; ") : ""),
    });
  });
  sum.getColumn("q").alignment = { wrapText: true, vertical: "top" };

  const open = await rpc<{ suppressed: boolean; items?: OpenItem[] }>("get_open_answers", { p_survey: surveyId, p_question: null, p_search: null, p_tag: null, p_seed: "export", p_include_hidden: false });
  const ow = wb.addWorksheet(`${prefix}Ý kiến mở`.slice(0, 31));
  header(ow, [{ header: "Câu hỏi", key: "q", width: 45 }, { header: "Ý kiến (đã che thông tin cá nhân)", key: "t", width: 90 }, { header: "Nhãn", key: "g", width: 24 }]);
  (open.items ?? []).forEach((a) => ow.addRow({ q: safeCell(a.question_text), t: safeCell(a.text), g: safeCell(a.tags.map((t) => t.name).join(", ")) }));
  ow.getColumn("t").alignment = { wrapText: true, vertical: "top" };
  return true;
}

export async function exportSurveyExcel(surveyId: string, profile: Profile) {
  try {
    const wb = await newBook();
    await addSurveySheets(wb, surveyId, profile);
    const st = await rpc<SurveyStats>("get_survey_stats", { p_survey: surveyId });
    await download(wb, `NhipLop_${st.survey.class_code}_${st.survey.title.slice(0, 40)}.xlsx`);
    logAction("export_xlsx", "survey", surveyId);
    toast.success("Đã xuất file Excel");
  } catch (e) {
    toast.error("Không xuất được Excel: " + (e as Error).message);
  }
}

/** Xuất bảng tùy ý (dùng cho báo cáo lớp / học phần / cải tiến) */
export async function exportTables(filename: string, sheets: { name: string; columns: { header: string; key: string; width: number }[]; rows: Record<string, unknown>[] }[], logEntity: string, logId?: string) {
  try {
    const wb = await newBook();
    for (const sh of sheets) {
      const ws = wb.addWorksheet(sh.name.slice(0, 31));
      header(ws, sh.columns);
      sh.rows.forEach((r) => ws.addRow(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, safeCell(v)]))));
    }
    await download(wb, filename);
    logAction("export_xlsx", logEntity, logId);
    toast.success("Đã xuất file Excel");
  } catch (e) {
    toast.error("Không xuất được Excel: " + (e as Error).message);
  }
}
