import { useCallback, useEffect, useRef, useState, type Ref } from "react";
import { MessageSquare, MoreHorizontal, Pencil, Search, Trash2 } from "lucide-react";
import { focusFirstItem, onMenuKeyDown } from "@/lib/menu";
import type { ChatSession } from "@/lib/types";

interface ConversationHistoryProps {
  ref?: Ref<HTMLElement>;
  sessions: ChatSession[];
  /** Shown in place of the list while it is not there. */
  notReady?: string;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  onRename?: (session: ChatSession) => void;
  onDelete?: (session: ChatSession) => void;
  className?: string;
}

/** The list scrolls, so the menu of its last visible row opens below the edge. */
function showMenu(menu: HTMLElement | null) {
  menu?.scrollIntoView({ block: "nearest" });
  focusFirstItem(menu);
}

export default function ConversationHistory({
  ref,
  sessions,
  notReady,
  selectedId = null,
  onSelect,
  onRename,
  onDelete,
  className = "",
}: ConversationHistoryProps) {
  const [search, setSearch] = useState("");
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const filtered = sessions.filter((session) =>
    session.title.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
  );

  const closeMenu = useCallback(() => {
    menuRef.current?.querySelector<HTMLElement>("[aria-haspopup]")?.focus();
    setOpenMenuId(null);
  }, []);

  useEffect(() => {
    if (!openMenuId) return;
    function closeOnOutside(event: MouseEvent) {
      if (!menuRef.current?.contains(event.target as Node)) setOpenMenuId(null);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") closeMenu();
    }
    document.addEventListener("mousedown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [closeMenu, openMenuId]);

  return (
    <aside ref={ref} tabIndex={-1} className={`docite-panel docite-chat__history ${className}`.trim()} aria-label="Lịch sử trò chuyện">
      <div className="docite-chat__history-head">
        <p className="docite-chat__history-label">Lịch sử trò chuyện</p>
        {!notReady && <span className="docite-chat__history-count">{sessions.length}</span>}
      </div>
      <label className="docite-chat__history-search">
        <Search size={14} aria-hidden="true" />
        <span className="sr-only">Tìm kiếm cuộc trò chuyện</span>
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm cuộc trò chuyện…" />
      </label>
      <div className="docite-chat__sessions">
        {notReady ? <p className="docite-empty flex-1" role="status">{notReady}</p> : filtered.length === 0 ? (
          <div className="docite-empty min-h-0 flex-1 px-2 py-8">
            <MessageSquare size={22} aria-hidden="true" />
            <strong>{sessions.length ? "Không tìm thấy cuộc trò chuyện" : "Chưa có cuộc trò chuyện"}</strong>
            <span>{sessions.length ? "Thử tìm với từ khóa khác." : "Tạo một cuộc trò chuyện mới để bắt đầu."}</span>
          </div>
        ) : filtered.map((session) => (
          <div key={session.id} className="docite-chat__session-wrap" ref={openMenuId === session.id ? menuRef : undefined}>
            <button
              type="button"
              onClick={() => onSelect?.(session.id)}
              aria-pressed={session.id === selectedId}
              className={`docite-chat__session ${session.id === selectedId ? "is-active" : ""}`}
            >
              <MessageSquare size={14} aria-hidden="true" />
              <span className="min-w-0 truncate">{session.title}</span>
            </button>
            <button
              type="button"
              aria-label={`Tùy chọn cho ${session.title}`}
              aria-haspopup="menu"
              aria-expanded={openMenuId === session.id}
              className="docite-chat__session-menu-trigger"
              onClick={(event) => {
                event.stopPropagation();
                setOpenMenuId((current) => current === session.id ? null : session.id);
              }}
            ><MoreHorizontal size={16} aria-hidden="true" /></button>
            {openMenuId === session.id && <div ref={showMenu} className="docite-chat__session-menu" role="menu" onKeyDown={(event) => onMenuKeyDown(event, closeMenu)}>
              <button type="button" role="menuitem" onClick={() => { closeMenu(); onRename?.(session); }}><Pencil size={15} aria-hidden="true" /><span>Đổi tên</span></button>
              <button type="button" role="menuitem" className="is-danger" onClick={() => { closeMenu(); onDelete?.(session); }}><Trash2 size={15} aria-hidden="true" /><span>Xóa</span></button>
            </div>}
          </div>
        ))}
      </div>
    </aside>
  );
}
