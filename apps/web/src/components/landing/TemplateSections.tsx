import { CheckCircle2 } from "lucide-react";
import { Link } from "react-router-dom";
import { DociteLogo } from "@/components/DociteLogo";
import { LANDING_COPY } from "@/lib/landingCopy";

const MARQUEE_ITEMS = ["Quy chế nhân sự", "Hợp đồng dịch vụ", "Sổ tay vận hành", "Chính sách nội bộ", "Tài liệu đào tạo", "Biên bản & quy trình", "Kho riêng theo tổ chức", "Trích dẫn theo trang"];

export function MarqueeSection() {
  const items = [...MARQUEE_ITEMS, ...MARQUEE_ITEMS];
  return <section className="docite-marquee-section" aria-label="Các loại tài liệu Docite hỗ trợ"><p className="docite-marquee__caption">Một không gian hỏi đáp cho mọi kho tài liệu nội bộ</p><div className="docite-marquee__viewport"><ul className="docite-marquee__track">{items.map((item, index) => <li key={`${item}-${index}`} className="docite-marquee__item"><span className="docite-marquee__pill">{item}</span></li>)}</ul></div></section>;
}

export function ShowcaseSection() {
  return <section className="docite-section docite-section--soft"><div className="docite-container docite-container--narrow"><div className="docite-shead docite-shead--centered"><p className="docite-shead__badge">Thiết kế cho sự tin cậy</p><h2 className="docite-shead__title">Mọi thành viên đều biết câu trả lời đến từ đâu.</h2></div><div className="docite-testimonial"><div className="docite-testimonial__slide"><div className="docite-testimonial__head"><div className="docite-testimonial__avatar" aria-hidden="true"><DociteLogo variant="mark" size="lg" /></div><div className="docite-testimonial__who"><span className="docite-testimonial__name">Không gian mẫu Docite</span><span className="docite-testimonial__role">Dữ liệu minh họa · tổ chức ẩn danh</span></div><span className="docite-testimonial__org">Kho nội bộ</span></div><blockquote className="docite-testimonial__quote">“Thay vì hỏi hệ thống một cách mơ hồ, thành viên nhìn thấy ngay tài liệu và số trang để tự kiểm chứng. Khi không có nguồn, câu trả lời cũng minh bạch như vậy.”</blockquote><ul className="docite-testimonial__stats"><li className="docite-testimonial__stat"><strong className="docite-testimonial__stat-value">PDF</strong><span className="docite-testimonial__stat-label">Nguồn được hỗ trợ</span></li><li className="docite-testimonial__stat"><strong className="docite-testimonial__stat-value">20</strong><span className="docite-testimonial__stat-label">Tài liệu / tổ chức</span></li><li className="docite-testimonial__stat"><strong className="docite-testimonial__stat-value">1</strong><span className="docite-testimonial__stat-label">Kho riêng / tenant</span></li></ul></div></div><div className="docite-centered-cta"><Link to="/auth?tab=register" className="docite-btn docite-btn--secondary docite-btn--md">Tạo không gian mẫu của bạn →</Link></div></div></section>;
}

export function PlansSection() {
  const copy = LANDING_COPY.workspace;
  return <section id="workspace" className="docite-section docite-section--tinted"><div className="docite-container docite-container--narrow"><div className="docite-shead docite-shead--centered"><p className="docite-shead__badge">{copy.badge}</p><h2 className="docite-shead__title">{copy.heading}</h2><div className="docite-shead__desc"><p>{copy.description}</p></div></div><div className="docite-workspace-specs">{copy.specs.map((spec) => <article key={spec.value} className="docite-workspace-spec"><strong>{spec.value}</strong><p>{spec.label}</p></article>)}</div><div className="docite-role-grid">{copy.roles.map((role) => <article key={role.title} className="docite-role-card"><div><span className="docite-role-card__eyebrow">Vai trò trong tổ chức</span><h3>{role.title}</h3><p>{role.description}</p></div><ul>{role.permissions.map((permission) => <li key={permission}><CheckCircle2 size={16} aria-hidden="true" />{permission}</li>)}</ul><Link to={role.href} className="docite-plans__link">{role.cta}</Link></article>)}</div></div></section>;
}
