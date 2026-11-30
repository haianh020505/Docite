import { Link } from "react-router-dom";

export function CTABanner() {
  return <section className="docite-cta-banner"><div className="docite-cta-banner__inner"><h2 className="docite-cta-banner__heading">Sẵn sàng tạo không gian hỏi đáp tài liệu cho tổ chức?</h2><p className="max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">Khởi tạo tổ chức mới với hạn mức 20 tài liệu PDF, phân quyền Admin / Member và trích dẫn nguồn đến từng trang.</p><div className="docite-cta-banner__actions"><Link to="/auth?tab=register" className="docite-btn docite-btn--primary docite-btn--lg">Đăng ký tổ chức mới →</Link><Link to="/auth" className="docite-btn docite-btn--on-dark docite-btn--lg">Đăng nhập</Link></div></div></section>;
}
