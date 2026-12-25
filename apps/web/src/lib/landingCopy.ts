/** The three ways in, with the same names on the whole page. */
export const AUTH_LINKS = {
  register: { label: "Tạo tổ chức", href: "/auth?tab=register" },
  invite: { label: "Gia nhập bằng mã mời", href: "/auth?tab=invite" },
  login: { label: "Đăng nhập", href: "/auth" },
} as const;

/** The sections that the header and the footer link to. */
export const SECTION_LINKS = [
  { label: "Cách hoạt động", id: "cach-hoat-dong" },
  { label: "Dữ liệu tách riêng", id: "du-lieu-tach-rieng" },
  { label: "Câu hỏi thường gặp", id: "cau-hoi-thuong-gap" },
] as const;

export const SOURCE_CODE_URL = "https://github.com/haianh020505/Docite";

export const LANDING_COPY = {
  hero: {
    // The middle part gets the marker. Non-breaking spaces: these words must not be split over two lines.
    title: ["Hỏi tài liệu của tổ\u00a0chức, ", "mở\u00a0đúng\u00a0đoạn", " làm\u00a0căn\u00a0cứ."],
    lead: "Tải PDF lên và hỏi bằng tiếng Việt. Mỗi con số trong câu trả lời mở ra đoạn văn Docite đã dựa vào, để bạn tự kiểm tra.",
    legend: "Chữ in có trong nguồn, chữ nhạt do AI viết thêm.",
    origin: "Câu hỏi, câu trả lời và đoạn văn lấy từ một lần chạy thật của Docite trên 282 trang tài liệu công khai.",
    originPages: "Đó cũng là những trang giấy bạn đang thấy.",
  },
  steps: {
    heading: "Ba bước từ tệp PDF đến câu trả lời.",
    items: [
      { title: "Tạo tổ chức và tải PDF", text: "Người tạo là quản trị viên. Khi tệp chuyển sang Sẵn sàng là hỏi được." },
      { title: "Gửi mã mời", text: "Thành viên gia nhập bằng mã bạn gửi qua kênh nội bộ." },
      { title: "Hỏi và mở nguồn", text: "Bấm số trong câu trả lời để mở đoạn văn Docite đã dựa vào." },
    ],
  },
  isolation: {
    heading: "Mỗi tổ chức chỉ thấy tài liệu của mình.",
    lead: "Chọn một tổ chức rồi hỏi về tài liệu của tổ chức khác. Đây là minh họa với dữ liệu giả định.",
    measured: "Qua 180 câu hỏi thử, không đoạn nào của tổ chức khác lọt vào kết quả. Tự đo, mẫu nhỏ.",
    organizations: [
      {
        name: "Tổ chức A",
        file: "Quy-che-nhan-su.pdf",
        question: "Thời gian thử việc tối đa là bao lâu?",
        answer: "60 ngày đối với vị trí cần trình độ từ cao đẳng trở lên, 30 ngày đối với vị trí cần trình độ trung cấp.",
        page: 12,
        passage: "Thời gian thử việc không quá 60 ngày đối với vị trí cần trình độ từ cao đẳng trở lên và không quá 30 ngày đối với vị trí cần trình độ trung cấp.",
      },
      {
        name: "Tổ chức B",
        file: "Bieu-phi-dich-vu-2026.pdf",
        question: "Mức phí tư vấn tính theo giờ tiêu chuẩn là bao nhiêu?",
        answer: "Chuyên gia phụ trách: 350 USD/giờ, Chuyên viên cao cấp: 220 USD/giờ.",
        page: 3,
        passage: "Phí tư vấn theo giờ tiêu chuẩn: chuyên gia phụ trách 350 USD, chuyên viên cao cấp 220 USD.",
      },
      {
        name: "Tổ chức C",
        file: "Quy-che-dao-tao-2026.pdf",
        question: "Điều kiện xét hoàn thành chương trình đào tạo gồm những gì?",
        answer: "Đủ tín chỉ, GPA từ 2.00 trở lên và hoàn thành chuẩn đầu ra ngoại ngữ.",
        page: 21,
        passage: "Người học được xét hoàn thành chương trình khi tích lũy đủ tín chỉ, có GPA từ 2.00 trở lên và hoàn thành chuẩn đầu ra ngoại ngữ.",
      },
    ],
  },
  roles: {
    heading: "Ai làm được gì trong tổ chức.",
    items: [
      { title: "Quản trị viên", link: AUTH_LINKS.register },
      { title: "Thành viên", link: AUTH_LINKS.invite },
    ],
    rights: [
      { right: "Đặt câu hỏi", admin: true, member: true },
      { right: "Đọc mọi tài liệu và mở PDF gốc", admin: true, member: true },
      { right: "Giữ lịch sử chat riêng", admin: true, member: true },
      { right: "Tải lên và xóa PDF", admin: true, member: false },
      { right: "Xem hạn mức của tổ chức", admin: true, member: false },
      { right: "Tạo và thu hồi mã mời", admin: true, member: false },
      { right: "Quản lý thành viên và vai trò", admin: true, member: false },
    ],
    notes: [
      "Mọi thành viên đọc được mọi tài liệu trong tổ chức. Docite chưa phân quyền theo từng tệp.",
      "Quản trị viên không đọc được chat của thành viên.",
    ],
  },
  knowFirst: {
    heading: "Điều cần biết trước khi tải tài liệu lên.",
    // Three parts: before, marked, after.
    items: [
      { term: "Hạn mức", text: ["Mỗi tổ chức có ", "20 tài liệu và 200 MB", ", mỗi tệp tối đa 20 MB. Xóa tài liệu là lấy lại chỗ ngay."] },
      { term: "Dữ liệu được gửi đi đâu", text: ["Câu hỏi và các đoạn liên quan ", "được gửi tới Groq, một dịch vụ AI bên ngoài", ", để viết câu trả lời. Tệp PDF gốc không được gửi đi."] },
      {
        term: "Câu trả lời có thể sai",
        text: ["Không có trong tài liệu thì Docite nói không tìm thấy. Câu trả lời ", "vẫn có thể sai", ", nên hãy mở nguồn để kiểm tra."],
        measures: [
          { total: 33, good: 30, label: "Hỏi thử 33 câu không có đáp án: 30 câu được trả lời là không tìm thấy." },
          { total: 17, good: 17, label: "Đọc tay 17 số trích dẫn: cả 17 trỏ đúng đoạn chứng minh." },
        ],
        note: "Tự đo, mẫu nhỏ.",
      },
      { term: "Đồ án môn học", text: ["Docite là ", "đồ án môn học", " (Project III)."], link: { label: "Mã nguồn và liên hệ trên GitHub", href: SOURCE_CODE_URL } },
    ],
  },
  faq: {
    heading: "Câu hỏi thường gặp",
    items: [
      { question: "Ai trong tổ chức đọc được tài liệu tôi tải lên?", answer: "Mọi thành viên của tổ chức đều đọc được nội dung và mở được PDF gốc. Nếu một tài liệu chỉ dành cho vài người, đừng tải lên. Tổ chức khác không xem được." },
      { question: "Câu hỏi và tài liệu của tôi được gửi đi đâu?", answer: "Khi bạn hỏi, câu hỏi và tối đa năm đoạn liên quan nhất được gửi tới Groq để viết câu trả lời. Docite không gửi cả tệp PDF." },
      { question: "Câu trả lời có đáng tin không?", answer: "Docite được yêu cầu chỉ trả lời từ tài liệu của tổ chức, nhưng vẫn có thể sai. Bấm số trong câu trả lời để đọc đoạn văn nó dựa vào trước khi dùng." },
      { question: "Xóa tài liệu thì chuyện gì xảy ra?", answer: "Tệp và các đoạn trích của nó biến mất khỏi kho và khỏi lịch sử chat của mọi người. Phần chữ của câu trả lời cũ vẫn còn." },
      { question: "Tôi gia nhập một tổ chức đã có như thế nào?", answer: "Xin mã mời từ quản trị viên rồi chọn Gia nhập bằng mã mời. Mỗi email chỉ thuộc một tổ chức, nên đừng tạo tổ chức mới nếu bạn đã có mã." },
      { question: "Docite do ai làm?", answer: "Docite là đồ án môn học (Project III), không phải dịch vụ thương mại. Bạn xem mã nguồn và liên hệ qua GitHub." },
    ],
    closing: "Tải tài liệu đầu tiên của tổ chức bạn.",
  },
  footer: "Hỏi đáp trên PDF của tổ chức, kèm đoạn nguồn. Docite là đồ án môn học (Project III).",
} as const;
