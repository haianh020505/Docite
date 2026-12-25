import { Link } from "react-router-dom";
import { DociteLogo } from "@/components/DociteLogo";
import { getSession } from "@/lib/auth";

type FooterLink = { label: string; href?: string };
type FooterGroup = { title: string; links: FooterLink[] };

const NAV_GROUPS: FooterGroup[] = [
  { title: "Sản phẩm", links: [{ label: "Cách hoạt động", href: "#cach-hoat-dong" }, { label: "Bảo mật đa tổ chức", href: "#bao-mat" }, { label: "Demo cách ly", href: "#du-lieu-tach-rieng" }, { label: "Câu hỏi thường gặp", href: "#cau-hoi-thuong-gap" }] },
  { title: "Tính năng", links: [{ label: "Trích dẫn tên file & trang" }, { label: "Hạn mức 20 file / 200 MB" }, { label: "Mã mời nội bộ" }, { label: "Báo rõ khi không có nguồn" }] },
  { title: "Truy cập", links: [{ label: "Đăng nhập tổ chức", href: "/auth" }, { label: "Tạo tổ chức mới", href: "/auth?tab=register" }, { label: "Gia nhập bằng mã mời", href: "/auth?tab=invite" }] },
  { title: "Nguyên tắc", links: [{ label: "Kho riêng theo tổ chức" }, { label: "Không suy diễn ngoài nguồn" }, { label: "Phân quyền Admin / Member" }] },
];

export function Footer() {
  const session = getSession();
  return <footer className="docite-footer"><div className="docite-footer__inner"><div className="docite-footer__top"><div className="docite-footer__brand"><Link to={session ? "/app/chat" : "/"} className="docite-footer__logo"><DociteLogo variant="full" size="md" /></Link><p className="m-0 text-xs leading-relaxed text-[#55526b]">Hệ thống hỏi đáp tài liệu đa tổ chức dùng RAG. Kho tài liệu được cách ly theo phiên đăng nhập và câu trả lời có dẫn nguồn.</p></div><nav aria-label="Liên kết chân trang" className="docite-footer__nav">{NAV_GROUPS.map((group) => <div key={group.title}><h2 className="docite-footer__group-title">{group.title}</h2><ul className="docite-footer__list">{group.links.map((link) => <li key={link.label}>{link.href ? link.href.startsWith("/") ? <Link to={link.href} className="docite-footer__link">{link.label}</Link> : <a href={link.href} className="docite-footer__link">{link.label}</a> : <span className="docite-footer__link">{link.label}</span>}</li>)}</ul></div>)}</nav></div></div></footer>;
}
