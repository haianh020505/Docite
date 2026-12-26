import { useEffect, useRef, useState } from "react";
import { ChevronDown, FolderOpen, LogOut, MessageSquare, Settings, Users } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { DociteLogo } from "@/components/DociteLogo";
import { AUTH_SESSION_CHANGED_EVENT, apiErrorMessage, getSession, logout, restoreSession, type AuthState } from "@/lib/auth";
import { focusFirstItem, onMenuKeyDown } from "@/lib/menu";
import type { Session } from "@/lib/types";

const NAV_ITEMS = [
  { href: "/app/chat", label: "Hỏi đáp tài liệu", short: "Hỏi đáp", icon: MessageSquare },
  { href: "/app/documents", label: "Kho tài liệu", short: "Tài liệu", icon: FolderOpen },
  { href: "/app/members", label: "Thành viên và mã mời", short: "Thành viên", icon: Users },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [session, setSession] = useState<Session | null>(() => getSession());
  const [loading, setLoading] = useState(() => !getSession());
  const [connectError, setConnectError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    function handleSessionChanged() {
      const current = getSession();
      setSession(current);
      if (!current) {
        const state: AuthState = {
          message: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
          from: location.pathname,
        };
        navigate("/auth", { replace: true, state });
      }
    }

    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, handleSessionChanged);
    return () => window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, handleSessionChanged);
  }, [location.pathname, navigate]);

  useEffect(() => {
    let active = true;
    void restoreSession().then((restored) => {
      if (!active) return;
      setSession(restored);
      setLoading(false);
      if (!restored) navigate("/auth", { replace: true, state: { from: location.pathname } satisfies AuthState });
    }).catch((error) => {
      if (active) setConnectError(apiErrorMessage(error)); // maybe signed in: do not ask for the password again
    });
    return () => {
      active = false;
    };
  }, [location.pathname, navigate, attempt]);

  useEffect(() => {
    if (session?.role === "member" && location.pathname === "/app/members") {
      navigate("/app/chat", { replace: true });
    }
  }, [location.pathname, navigate, session?.role]);

  async function signOut() {
    const state: AuthState = { signedOut: true };
    if (!(await logout())) {
      state.message = "Chưa đăng xuất được hoàn toàn. Phiên vẫn còn mở trên thiết bị này. Khi có mạng, hãy vào lại và đăng xuất lần nữa.";
    }
    setSession(null);
    navigate("/auth", { replace: true, state });
  }

  if (connectError) {
    return (
      <div className="docite-app__loading">
        <div className="docite-empty" role="alert">
          <strong>{connectError}</strong>
          <button type="button" onClick={() => { setConnectError(null); setAttempt((count) => count + 1); }} className="docite-btn docite-btn--primary docite-btn--md">Thử lại</button>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="docite-app__loading">
        <div className="flex items-center gap-2" role="status" aria-live="polite">
          <span className="docite-app__loading-dot" />
          <span>Đang tải không gian làm việc Docite…</span>
        </div>
      </div>
    );
  }

  if (!session) {
    return null;
  }

  const visibleNavItems = session.role === "admin"
    ? NAV_ITEMS
    : NAV_ITEMS.filter((item) => item.href !== "/app/members");

  if (session.role === "member" && location.pathname === "/app/members") {
    return null;
  }

  const tenant = <p className="docite-app__tenant" title={session.tenantName}>{session.tenantName}</p>;
  const account = <AccountMenu session={session} onSettings={() => navigate("/app/settings")} onLogout={() => void signOut()} />;

  return (
    <div className="docite-app">
      <aside className="docite-app__sidebar">
        <Brand theme="dark" />
        {tenant}
        <Navigation pathname={location.pathname} items={visibleNavItems} />
        {account}
      </aside>

      <div className="docite-app__main">
        {/* Phones only: from 768px the sidebar shows the logo and the account. */}
        <header className="docite-app__header">
          <Brand compact theme="light" />
          {tenant}
          {account}
        </header>

        <main className="docite-app__content">{children}</main>

        <nav aria-label="Điều hướng di động" className="docite-app__bottom-nav">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.href;
            return (
              <Link
                key={item.href}
                to={item.href}
                aria-current={active ? "page" : undefined}
                className={`docite-app__bottom-nav-link ${active ? "is-active" : ""}`}
              >
                <Icon size={18} />
                <span>{item.short}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

function AccountMenu({ session, onSettings, onLogout }: { session: Session; onSettings: () => void; onLogout: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: PointerEvent) {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function close() {
    triggerRef.current?.focus();
    setOpen(false);
  }

  const displayName = session.display_name?.trim() || session.email;
  const initials = displayName.slice(0, 1).toUpperCase();
  const roleLabel = session.role === "admin" ? "Quản trị viên" : "Thành viên";

  return (
    <div ref={ref} className="docite-account-menu">
      <button
        ref={triggerRef}
        type="button"
        className="docite-account-menu__trigger"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Mở menu tài khoản ${displayName}, ${roleLabel}`}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="docite-account-menu__avatar" aria-hidden="true">{initials}</span>
        <span className="docite-account-menu__identity">
          <strong>{displayName}</strong>
          <span>{roleLabel}</span>
        </span>
        <ChevronDown size={16} aria-hidden="true" className={open ? "is-open" : ""} />
      </button>
      {open && (
        <div ref={focusFirstItem} className="docite-account-menu__popover" role="menu" onKeyDown={(event) => onMenuKeyDown(event, close)}>
          <p className="docite-account-menu__email">{session.email}</p>
          <button type="button" role="menuitem" onClick={() => { close(); onSettings(); }}>
            <Settings size={16} aria-hidden="true" />
            <span>Cài đặt tài khoản</span>
          </button>
          <button type="button" role="menuitem" onClick={() => { close(); onLogout(); }}>
            <LogOut size={16} aria-hidden="true" />
            <span>Đăng xuất</span>
          </button>
        </div>
      )}
    </div>
  );
}

function Brand({
  compact = false,
  theme = "dark",
  to = "/app/chat",
}: {
  compact?: boolean;
  theme?: "light" | "dark";
  to?: string;
}) {
  return (
    <Link to={to} className={`docite-app__brand ${compact ? "docite-app__brand--compact" : ""}`}>
      <DociteLogo
        variant={compact ? "mark" : "full"}
        size={compact ? "sm" : "md"}
        theme={theme}
      />
    </Link>
  );
}

function Navigation({ pathname, items }: { pathname: string; items: typeof NAV_ITEMS }) {
  return (
    <nav aria-label="Điều hướng không gian làm việc" className="docite-app__nav">
      {items.map((item) => {
        const Icon = item.icon;
        const active = pathname === item.href;
        return (
          <Link
            key={item.href}
            to={item.href}
            aria-current={active ? "page" : undefined}
            className={`docite-app__nav-link ${active ? "is-active" : ""}`}
          >
            <Icon size={17} />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
