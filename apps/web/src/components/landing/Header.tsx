import { useState } from "react";
import { ArrowRight, Menu, X } from "lucide-react";
import { Link } from "react-router-dom";
import { DociteLogo } from "@/components/DociteLogo";
import { LANDING_COPY } from "@/lib/landingCopy";
import { getSession } from "@/lib/auth";

const NAV_LINKS = [
  { label: "Giải pháp", href: "#giai-phap" },
  { label: "Cách hoạt động", href: "#cach-hoat-dong" },
  { label: "Bảo mật", href: "#bao-mat" },
  { label: "Câu hỏi thường gặp", href: "#faq" },
];

export function Header() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const session = getSession();
  const closeMobile = () => setMobileOpen(false);

  return (
    <>
      <div className="docite-announcement">
        <span>Hỏi đáp tài liệu nội bộ, rõ nguồn và tách biệt theo tổ chức</span>
        <a href="#cach-hoat-dong">Xem cách hoạt động <ArrowRight size={16} aria-hidden="true" /></a>
      </div>
      <header className="docite-template-header">
        <div className="docite-template-header__inner">
          <div className="docite-template-header__cluster docite-template-header__cluster--brand">
            <Link to={session ? "/app/chat" : "/"} className="docite-template-header__logo" onClick={closeMobile}>
              <DociteLogo variant="full" size="md" />
            </Link>
            <nav aria-label="Điều hướng trang chủ" className="docite-template-header__nav">
              <ul className="docite-template-header__nav-list">
                {NAV_LINKS.map((link) => <li key={link.label}><a href={link.href} className="docite-template-header__nav-link">{link.label}</a></li>)}
              </ul>
            </nav>
          </div>
          <div className="docite-template-header__actions">
            {session ? (
              <Link to="/app/chat" className="docite-btn docite-btn--primary docite-btn--sm">
                Vào Workspace
              </Link>
            ) : (
              <>
                <Link to="/auth" className="docite-btn docite-btn--ghost docite-btn--sm">Đăng nhập</Link>
                <Link to="/auth?tab=invite" className="docite-btn docite-btn--secondary docite-btn--sm">Mã mời</Link>
                <Link to="/auth?tab=register" className="docite-btn docite-btn--primary docite-btn--sm">{LANDING_COPY.headerTrialCta}</Link>
              </>
            )}
          </div>
          <button type="button" className="docite-template-header__toggle" aria-expanded={mobileOpen} aria-controls="landing-mobile-nav" aria-label={mobileOpen ? "Đóng menu" : "Mở menu"} onClick={() => setMobileOpen((open) => !open)}>
            {mobileOpen ? <X size={21} /> : <Menu size={21} />}
          </button>
        </div>
        {mobileOpen && (
          <div id="landing-mobile-nav" className="docite-template-header__drawer">
            <nav aria-label="Điều hướng mobile">
              <ul className="docite-template-header__drawer-list">
                {NAV_LINKS.map((link) => <li key={link.label}><a href={link.href} onClick={closeMobile} className="docite-template-header__drawer-link">{link.label}</a></li>)}
              </ul>
            </nav>
            <div className="docite-template-header__drawer-actions">
              {session ? (
                <Link to="/app/chat" onClick={closeMobile} className="docite-btn docite-btn--primary docite-btn--md docite-btn--full">
                  Vào Workspace
                </Link>
              ) : (
                <>
                  <Link to="/auth" onClick={closeMobile} className="docite-btn docite-btn--secondary docite-btn--md docite-btn--full">Đăng nhập</Link>
                  <Link to="/auth?tab=invite" onClick={closeMobile} className="docite-btn docite-btn--ghost docite-btn--md docite-btn--full">Gia nhập bằng mã mời</Link>
                  <Link to="/auth?tab=register" onClick={closeMobile} className="docite-btn docite-btn--primary docite-btn--md docite-btn--full">{LANDING_COPY.headerTrialCta}</Link>
                </>
              )}
            </div>
          </div>
        )}
      </header>
    </>
  );
}
