// Chuỗi giao diện dùng chung (tiếng Việt)
export const vi = {
  appName: "Nhịp Lớp",
  slogan: "Lắng nghe để dạy tốt hơn",
  school: "Học viện Hành chính và Quản trị công",
  schoolShort: "APAG",
  anonymity: {
    title: "Phản hồi của bạn là ẩn danh",
    body: "Không lưu tên, email, mã sinh viên, địa chỉ IP hay thông tin thiết bị. Kết quả chỉ được xem khi có từ 5 người trả lời trở lên. Bạn có thể bỏ qua bất kỳ câu nào.",
  },
  locked: (k: number) => `Chưa đủ ${k} phản hồi để bảo vệ ẩn danh`,
  lockedHint: (k: number) => `Số liệu chỉ hiển thị khi có từ ${k} phản hồi trở lên (hiện: dưới ${k}).`,
  unavailable: "Phiếu khảo sát không tồn tại hoặc đã đóng. Vui lòng kiểm tra lại mã với giảng viên.",
  networkError: "Chưa gửi được, câu trả lời vẫn được giữ. Vui lòng thử lại.",
  saved: "Đã lưu",
  deleted: "Đã xóa",
  confirmDelete: "Bạn chắc chắn muốn xóa? Thao tác này không thể hoàn tác.",
  kinds: { A: "Sau tiết học", B: "Sau chương/chủ đề", C: "Cuối học phần" } as Record<string, string>,
  kindShort: { A: "Phiếu A", B: "Phiếu B", C: "Phiếu C" } as Record<string, string>,
  surveyStatus: { draft: "Nháp", scheduled: "Hẹn giờ", open: "Đang mở", closed: "Đã đóng", archived: "Lưu trữ" } as Record<string, string>,
  qTypes: { likert5: "Thang 5 mức", single_choice: "Chọn một", multi_choice: "Chọn nhiều", open_text: "Câu mở" } as Record<string, string>,
  criteria: {
    clarity: "Dễ hiểu", pace: "Tốc độ", presentation: "Trình bày", examples: "Ví dụ", interaction: "Tương tác",
    difficulty: "Nội dung khó", mastery: "Nắm vững", usefulness: "Hữu ích", activities: "Hoạt động",
    application: "Vận dụng", objectives: "Mục tiêu", materials: "Tài liệu", method: "Phương pháp",
    practice: "Thực hành", overall: "Tổng thể", suggestion: "Đề xuất", other: "Khác",
  } as Record<string, string>,
  formats: { theory: "Lý thuyết", practice: "Thực hành", discussion: "Thảo luận", assessment: "Kiểm tra", mixed: "Kết hợp" } as Record<string, string>,
  actionStatus: { todo: "Chưa làm", doing: "Đang làm", done: "Hoàn thành", cancelled: "Hủy" } as Record<string, string>,
  planStatus: { planned: "Lên kế hoạch", in_progress: "Đang thực hiện", evaluating: "Đang đánh giá", closed: "Đã khép lại" } as Record<string, string>,
  effectiveness: { effective: "Hiệu quả", partial: "Hiệu quả một phần", not_effective: "Chưa hiệu quả" } as Record<string, string>,
  hiddenReasons: { spam: "Rác/spam", offensive: "Xúc phạm", test: "Thử nghiệm", other: "Khác" } as Record<string, string>,
};
export const DEFAULT_LIKERT = ["Rất không đồng ý", "Không đồng ý", "Phân vân", "Đồng ý", "Rất đồng ý"];
