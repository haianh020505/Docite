const TITLES: Record<string, string> = {
  "/auth": "Đăng nhập hoặc tạo tổ chức",
  "/app/chat": "Hỏi đáp tài liệu",
  "/app/documents": "Kho tài liệu",
  "/app/members": "Thành viên và mã mời",
  "/app/settings": "Cài đặt tài khoản",
};

/** The browser tab's title. The landing page keeps the one in index.html, which search engines read. */
export function pageTitle(pathname: string): string {
  if (pathname === "/") return "Docite: hỏi tài liệu của tổ chức, mở đúng đoạn làm căn cứ";
  return `${TITLES[pathname.replace(/\/+$/, "")] ?? "Không có trang này"} · Docite`;
}
