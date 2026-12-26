import { forwardRef, useEffect, useRef, useState, type RefObject } from "react";
import { Building2, ChevronDown, FolderOpen, LogOut, MessageSquare, Settings, Users } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { DociteLogo } from "@/components/DociteLogo";
import { AUTH_SESSION_CHANGED_EVENT, getSession, logout, restoreSession, type AuthState } from "@/lib/auth";
import { focusFirstItem, onMenuKeyDown } from "@/lib/menu";
import type { Session } from "@/lib/types";

const NAV_ITEMS = [
  { href: "/app/chat", label: "Chat có trích dẫn", short: "Hỏi đáp", icon: MessageSquare },
  { href: "/app/documents", label: "Kho tài liệu", short: "Tài liệu", icon: FolderOpen },
  { href: "/app/members", label: "Thành viên & mã mời", short: "Thành viên", icon: Users },
];

const PAGE_TITLES: Record<string, string> = {
  "/app/chat": "Chat có trích dẫn",
  "/app/documents": "Kho tài liệu tổ chức",
  "/app/members": "Thành viên & mã mời",
  "/app/settings": "Cài đặt tài khoản",
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [session, setSession] = useState<Session | null>(() => getSession());
  const [loading, setLoading] = useState(() => !getSession());
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  const accountTriggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!accountOpen) return;

    function handlePointerDown(event: PointerEvent) {
      if (!accountRef.current?.contains(event.target as Node)) setAccountOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setAccountOpen(false);
        accountTriggerRef.current?.focus();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [accountOpen]);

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
    });
    return () => {
      active = false;
    };
  }, [location.pathname, navigate]);

  useEffect(() => {
    if (session?.role === "member" && location.pathname === "/app/members") {
      navigate("/app/chat", { replace: true });
    }
  }, [location.pathname, navigate, session?.role]);

  function closeAccount() {
    accountTriggerRef.current?.focus();
    setAccountOpen(false);
  }

  async function signOut() {
    const state: AuthState = { signedOut: true };
    if (!(await logout())) {
      state.message = "Chưa đăng xuất được hoàn toàn. Phiên vẫn còn mở trên thiết bị này. Khi có mạng, hãy vào lại và đăng xuất lần nữa.";
    }
    setSession(null);
    navigate("/auth", { replace: true, state });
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

  const currentTitle = PAGE_TITLES[location.pathname] ?? "Không gian làm việc";

  return (
    <div className="docite-app">
      <aside className="docite-app__sidebar">
        <Brand theme="dark" />
        <WorkspaceCard session={session} />
        <Navigation pathname={location.pathname} items={visibleNavItems} />
      </aside>

      <div className="docite-app__main">
        <header className="docite-app__header">
          <div className="docite-app__header-left">
            <div className="docite-app__header-mobile-brand">
              <Brand compact theme="light" />
            </div>
            <div className="docite-app__header-desktop-context">
              <span className="docite-app__header-page-title">{currentTitle}</span>
              <span className="docite-app__header-divider">/</span>
              <span className="docite-app__header-tenant-badge">{session.tenantName}</span>
            </div>
          </div>
          <AccountMenu
            ref={accountRef}
            triggerRef={accountTriggerRef}
            session={session}
            open={accountOpen}
            onToggle={() => setAccountOpen((open) => !open)}
            onClose={closeAccount}
            onSettings={() => {
              closeAccount();
              navigate("/app/settings");
            }}
            onLogout={() => {
              closeAccount();
              void signOut();
            }}
          />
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

const AccountMenu = forwardRef<HTMLDivElement, {
  triggerRef: RefObject<HTMLButtonElement | null>;
  session: Session;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onSettings: () => void;
  onLogout: () => void;
}>(function AccountMenu({ triggerRef, session, open, onToggle, onClose, onSettings, onLogout }, ref) {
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
        aria-label="Mở menu tài khoản"
        onClick={onToggle}
      >
        <span className="docite-account-menu__avatar" aria-hidden="true">{initials}</span>
        <span className="docite-account-menu__identity">
          <strong>{displayName}</strong>
          <span>{roleLabel}</span>
        </span>
        <ChevronDown size={16} aria-hidden="true" className={open ? "is-open" : ""} />
      </button>
      {open && (
        <div ref={focusFirstItem} className="docite-account-menu__popover" role="menu" onKeyDown={(event) => onMenuKeyDown(event, onClose)}>
          <div className="docite-account-menu__summary">
            <strong>{displayName}</strong>
            <span>{session.email}</span>
          </div>
          <div className="docite-account-menu__divider" />
          <button type="button" role="menuitem" onClick={onSettings}>
            <Settings size={16} aria-hidden="true" />
            <span>Cài đặt tài khoản</span>
          </button>
          <button type="button" role="menuitem" onClick={onLogout}>
            <LogOut size={16} aria-hidden="true" />
            <span>Đăng xuất</span>
          </button>
        </div>
      )}
    </div>
  );
});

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
      {!compact && <span className="docite-app__workspace-label">Workspace</span>}
    </Link>
  );
}

function WorkspaceCard({ session, compact = false }: { session: Session; compact?: boolean }) {
  return (
    <div className={`docite-app__workspace ${compact ? "docite-app__workspace--compact" : ""}`}>
      <div className="docite-app__workspace-name"><Building2 size={13} aria-hidden="true" /><span className="truncate">{session.tenantName}</span></div>
      <p className="docite-app__workspace-email">{session.email}</p>
      <span className={`docite-app__role ${session.role === "admin" ? "docite-app__role--admin" : ""}`}>
        {session.role === "admin" ? "Quản trị viên (Admin)" : "Thành viên (Member)"}
      </span>
    </div>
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
