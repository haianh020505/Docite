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

export const LANDING_COPY = {
  hero: {
    // Non-breaking spaces: these words must not be split over two lines.
    title: "Hỏi tài liệu của tổ\u00a0chức, mở đúng\u00a0đoạn làm\u00a0căn\u00a0cứ.",
    lead: "Tải PDF lên và hỏi bằng tiếng Việt. Mỗi con số trong câu trả lời mở ra đoạn văn Docite đã dựa vào, để bạn tự kiểm tra.",
    origin: "Câu hỏi, câu trả lời và đoạn văn lấy từ một lần chạy thật của Docite trên tài liệu công khai.",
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
        files: ["Quy-che-nhan-su.pdf", "Chinh-sach-lam-viec-tu-xa.pdf"],
        question: "Thời gian thử việc tối đa là bao lâu?",
        answer: "60 ngày đối với vị trí cần trình độ từ cao đẳng trở lên, 30 ngày đối với vị trí cần trình độ trung cấp.",
        page: 12,
        passage: "Thời gian thử việc không quá 60 ngày đối với vị trí cần trình độ từ cao đẳng trở lên và không quá 30 ngày đối với vị trí cần trình độ trung cấp.",
      },
      {
        name: "Tổ chức B",
        files: ["Bieu-phi-dich-vu-2026.pdf", "Mau-hop-dong-dich-vu.pdf"],
        question: "Mức phí tư vấn tính theo giờ tiêu chuẩn là bao nhiêu?",
        answer: "Chuyên gia phụ trách: 350 USD/giờ, Chuyên viên cao cấp: 220 USD/giờ.",
        page: 3,
        passage: "Phí tư vấn theo giờ tiêu chuẩn: chuyên gia phụ trách 350 USD, chuyên viên cao cấp 220 USD.",
      },
      {
        name: "Tổ chức C",
        files: ["Quy-che-dao-tao-2026.pdf", "Huong-dan-hoc-vu.pdf"],
        question: "Điều kiện xét hoàn thành chương trình đào tạo gồm những gì?",
        answer: "Đủ tín chỉ, GPA từ 2.00 trở lên và hoàn thành chuẩn đầu ra ngoại ngữ.",
        page: 21,
        passage: "Người học được xét hoàn thành chương trình khi tích lũy đủ tín chỉ, có GPA từ 2.00 trở lên và hoàn thành chuẩn đầu ra ngoại ngữ.",
      },
    ],
  },
  coreValue: {
    heading: "Từ tài liệu thô đến câu trả lời có thể kiểm chứng.",
    description: "Docite giúp tổ chức biến kho PDF thành một trợ lý nội bộ có giới hạn rõ ràng: chỉ dùng dữ liệu được cấp quyền và luôn chỉ ra câu trả lời đến từ đâu.",
    libraryTitle: "Một nguồn sự thật cho cả tổ chức.",
    libraryDescription: "Quản trị viên tải PDF lên kho riêng, theo dõi trạng thái xử lý và hạn mức trong cùng một không gian.",
    answerTitle: "Câu trả lời không tách rời căn cứ.",
    answerDescription: "Mỗi câu trả lời được gắn tên tài liệu và số trang. Khi kho không có thông tin, Docite nói rõ thay vì suy diễn.",
    indexedDocuments: "Tài liệu đã lập chỉ mục",
    quota: "7/20 tài liệu · 64 MB / 200 MB",
    question: "Thời gian thử việc tối đa?",
    answer: "Tối đa 60 ngày đối với vị trí cần trình độ từ cao đẳng trở lên.",
    citation: "Quy-che-nhan-su.pdf · Trang 12",
  },
  trust: {
    badge: "Bảo mật & trách nhiệm",
    heading: "Niềm tin được xây từ những giới hạn rõ ràng.",
    description: "Docite thiết kế cho hỏi đáp tài liệu đa tổ chức, nơi quyền truy cập và nguồn trả lời đều phải minh bạch.",
    principlesHeading: "Các nguyên tắc cốt lõi.",
    principles: [
      { title: "Cách ly tổ chức tuyệt đối", description: "Dữ liệu, tệp PDF và vector chỉ truy xuất theo định danh tổ chức từ phiên đăng nhập." },
      { title: "Dẫn nguồn từng trang", description: "Mỗi câu trả lời đều hiển thị chip tên file PDF và số trang để kiểm chứng." },
      { title: "Không có nguồn, không trả lời bịa", description: "Khi thông tin nằm ngoài kho tài liệu, hệ thống từ chối minh bạch và không gọi mô hình ngôn ngữ để suy diễn." },
    ],
    queryStatus: "Trạng thái truy vấn",
    source: "Nguồn",
    result: "Kết quả",
    grounded: "Có căn cứ",
    groundedSource: "PDF · Tr. 12",
    groundedResult: "Trả lời",
    outside: "Ngoài tài liệu",
    outsideSource: "Không có",
    outsideResult: "Báo rõ",
  },
  workspace: {
    badge: "Không gian tổ chức",
    heading: "Thông số không gian tổ chức & phân quyền vai trò.",
    description: "Các giới hạn và quyền truy cập được hiển thị minh bạch để tổ chức bắt đầu đúng quy mô, không bị nhầm với bảng giá thương mại.",
    specs: [
      { value: "20 tài liệu PDF / tổ chức", label: "Quản lý tập trung; xóa tệp sẽ giải phóng hạn mức ngay." },
      { value: "20 MB / tệp · Tổng 200 MB", label: "Kiểm tra và giữ chỗ hạn mức nguyên tử trước khi lập chỉ mục." },
      { value: "Mã mời nội bộ 7 ngày", label: "Mã thành viên dùng nhiều lần, mã quản trị viên dùng một lần. Không có danh bạ tổ chức công khai." },
    ],
    roles: [
      {
        title: "Quản trị viên",
        description: "Điều hành kho tài liệu và thành viên của tổ chức.",
        permissions: ["Tải lên / xóa PDF", "Theo dõi hạn mức lưu trữ", "Tạo / thu hồi mã mời", "Quản lý danh sách thành viên"],
        cta: "Tạo tổ chức mới",
        href: "/auth?tab=register",
      },
      {
        title: "Thành viên",
        description: "Tra cứu tài liệu và giữ lịch sử hỏi đáp riêng tư.",
        permissions: ["Gia nhập bằng mã mời nội bộ", "Xem danh sách tài liệu chỉ đọc", "Đặt câu hỏi", "Quản lý lịch sử chat riêng của mình", "Quản trị viên không đọc được lịch sử chat của thành viên"],
        cta: "Tham gia bằng mã mời",
        href: "/auth?tab=invite",
      },
    ],
  },
} as const;
