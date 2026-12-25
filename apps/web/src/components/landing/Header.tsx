import { useEffect, useRef, useState } from "react";
import { Menu, Pause, Play, X } from "lucide-react";
import { Link } from "react-router-dom";
import { DociteLogo } from "@/components/DociteLogo";
import type { Stage } from "@/components/landing/stage/stage";
import { getSession } from "@/lib/auth";
import { AUTH_LINKS, SECTION_LINKS } from "@/lib/landingCopy";

/** The linked section that crosses a line at 40% of the screen height. */
function useSectionInView(): string | null {
  const [current, setCurrent] = useState<string | null>(null);
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) {
        setCurrent((id) => isIntersecting ? target.id : id === target.id ? null : id);
      }
    }, { rootMargin: "-40% 0px -60% 0px" });
    for (const { id } of SECTION_LINKS) {
      const section = document.getElementById(id);
      if (section) observer.observe(section);
    }
    return () => observer.disconnect();
  }, []);
  return current;
}

/** Motion that starts by itself must have a way to stop it (WCAG 2.2.2). */
function PauseButton({ stage }: { stage: Stage }) {
  const [paused, setPaused] = useState(false);
  function toggle() {
    stage.setPaused(!paused);
    setPaused(!paused);
  }
  return (
    <button type="button" className="lp-header__icon" onClick={toggle} aria-label={paused ? "Cho trang giấy chuyển động" : "Dừng chuyển động"}>
      {paused ? <Play size={18} aria-hidden="true" /> : <Pause size={18} aria-hidden="true" />}
    </button>
  );
}

export function Header({ stage }: { stage: Stage | null | undefined }) {
  const menuRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const followedRef = useRef(false); // a section link closed the menu: the focus goes on from that section
  const [menuOpen, setMenuOpen] = useState(false);
  const inView = useSectionInView();

  const actions = getSession() ? (
    <Link to="/app/chat" className="lp-btn lp-btn--solid">Vào không gian làm việc</Link>
  ) : (
    <>
      <Link to={AUTH_LINKS.login.href} className="lp-btn">{AUTH_LINKS.login.label}</Link>
      <Link to={AUTH_LINKS.invite.href} className="lp-btn lp-btn--line">{AUTH_LINKS.invite.label}</Link>
      <Link to={AUTH_LINKS.register.href} className="lp-btn lp-btn--solid">{AUTH_LINKS.register.label}</Link>
    </>
  );
  function onToggle(state: string) {
    setMenuOpen(state === "open");
    // The browser gives the focus back after Escape, but not after a press outside.
    if (state === "closed" && !followedRef.current && document.activeElement?.matches("body, main")) toggleRef.current!.focus();
    followedRef.current = false;
  }

  const links = (
    <ul>
      {SECTION_LINKS.map(({ label, id }) => <li key={id}><a href={`#${id}`} aria-current={inView === id ? "true" : undefined}>{label}</a></li>)}
    </ul>
  );

  return (
    <>
      <a href="#main-content" className="lp-skip">Bỏ qua menu</a>
      <header className="lp-header">
        <Link to="/" className="lp-logo" onClick={() => scrollTo({ top: 0 })}><DociteLogo theme="dark" /></Link>
        <nav aria-label="Điều hướng trang chủ" className="lp-header__nav">{links}</nav>
        {stage && !stage.still && <PauseButton stage={stage} />}
        <div className="lp-header__actions">{actions}</div>
        {/* A popover: the browser closes it on Escape and on a press outside. */}
        <button ref={toggleRef} type="button" className="lp-header__icon lp-header__toggle" popoverTarget="lp-menu" aria-expanded={menuOpen} aria-label={menuOpen ? "Đóng menu" : "Mở menu"}>
          {menuOpen ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
        </button>
        <div ref={menuRef} id="lp-menu" popover="auto" className="lp-menu" onToggle={(event) => onToggle(event.newState)}>
          <div className="lp-menu__actions">{actions}</div>
          <nav aria-label="Điều hướng trang chủ" onClick={() => { followedRef.current = true; menuRef.current!.hidePopover(); }}>{links}</nav>
        </div>
      </header>
    </>
  );
}
