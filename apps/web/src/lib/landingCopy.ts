/** The three ways in, with the same names on the whole page. */
export const AUTH_LINKS = {
  register: { label: "Tạo tổ chức", href: "/auth?tab=register" },
  invite: { label: "Gia nhập bằng mã mời", href: "/auth?tab=invite" },
  login: { label: "Đăng nhập", href: "/auth" },
} as const;

export const LANDING_COPY = {
  hero: {
    // Non-breaking spaces: these words must not be split over two lines.
    title: "Hỏi tài liệu của tổ\u00a0chức, mở đúng\u00a0đoạn làm\u00a0căn\u00a0cứ.",
    lead: "Tải PDF lên và hỏi bằng tiếng Việt. Mỗi con số trong câu trả lời mở ra đoạn văn Docite đã dựa vào, để bạn tự kiểm tra.",
    origin: "Câu hỏi, câu trả lời và đoạn văn lấy từ một lần chạy thật của Docite trên tài liệu công khai.",
  },
  headerTrialCta: "Dùng thử miễn phí",
  howItWorks: {
    badge: "Khởi chạy nhanh chóng",
    title: "Triển khai trong 3 bước đơn giản",
    steps: [
      {
        number: "01",
        actor: "Quản trị viên",
        title: "Tải tài liệu PDF & Giữ chỗ hạn mức",
        description: "Quản trị viên tải tệp PDF lên kho riêng của tổ chức. Docite kiểm tra hạn mức nguyên tử, tách trang và lập chỉ mục gắn chặt với tenant_id.",
        quota: "7/20 tài liệu · 64 MB / 200 MB",
        processing: "Đang xử lý",
        ready: "Sẵn sàng",
      },
      {
        number: "02",
        actor: "Hệ thống Docite",
        title: "Truy xuất cô lập & Chốt chặn độ liên quan",
        description: "Thành viên đặt câu hỏi bằng tiếng Việt tự nhiên. Hệ thống chỉ tìm kiếm trên các đoạn văn bản thuộc đúng tổ chức và từ chối khi không đủ căn cứ.",
        filter: "tenant_id",
        check: "Kiểm tra nguồn",
        refusal: "Từ chối nếu thiếu căn cứ",
      },
      {
        number: "03",
        actor: "Thành viên",
        title: "Trả lời gắn liền tên tệp và số trang",
        description: "Mỗi câu trả lời đi kèm chip trích dẫn tên tệp PDF và số trang cụ thể để thành viên đối chiếu ngay lập tức, không dùng kiến thức bên ngoài.",
        citation: "Chinh-sach-noi-bo.pdf · Trang 18",
        excerpt: "Đoạn trích gốc để đối chiếu ngay.",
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
