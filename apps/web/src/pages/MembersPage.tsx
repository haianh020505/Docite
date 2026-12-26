import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Ban, Check, Copy, Eye, EyeOff, Filter, KeyRound, MoreHorizontal, Plus, Search, Shield, User, UserRoundCheck, UserRoundX, Users, X } from "lucide-react";
import {
  backendChangeMemberRole,
  backendCreateInvite,
  backendDeactivateMember,
  backendInvites,
  backendMembers,
  backendReactivateMember,
  backendRevealInviteCode,
  backendRevokeInvite,
} from "@/lib/backendApi";
import { AUTH_SESSION_CHANGED_EVENT, apiErrorMessage, getSession } from "@/lib/auth";
import { focusFirstItem, onMenuKeyDown, onTabKeyDown } from "@/lib/menu";
import { useKeepFocus } from "@/lib/useKeepFocus";
import type { Invite, Member, Role, Session } from "@/lib/types";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Pagination } from "@/components/Pagination";

const PAGE_SIZE = 5;

type Tab = "invites" | "members";
type MemberRoleFilter = "all" | Role;
type MemberStatusFilter = "all" | "active" | "inactive";
type PendingMemberAction =
  | { type: "role"; member: Member; role: Role }
  | { type: "deactivate"; member: Member }
  | { type: "reactivate"; member: Member }
  | null;

function inviteStatusLabel(status: Invite["status"]) {
  return status === "active" ? "Đang hoạt động" : status === "revoked" ? "Đã thu hồi" : status === "expired" ? "Đã hết hạn" : "Đã dùng";
}

function memberRoleLabel(role: Role) {
  return role === "admin" ? "Quản trị viên" : "Thành viên";
}

export default function MembersPage() {
  const [session, setSession] = useState<Session | null>(() => getSession());
  const [tab, setTab] = useState<Tab>("invites");
  const [invites, setInvites] = useState<Invite[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [done, setDone] = useState(""); // the last change, for screen readers
  const [role, setRole] = useState<Role>("member");
  const [invitePage, setInvitePage] = useState(1);
  const [memberPage, setMemberPage] = useState(1);
  const invitesTableRef = useRef<HTMLElement>(null);
  useKeepFocus(invitesTableRef);
  const membersTableRef = useRef<HTMLElement>(null);
  const [memberQuery, setMemberQuery] = useState("");
  const [memberRoleFilter, setMemberRoleFilter] = useState<MemberRoleFilter>("all");
  const [memberStatusFilter, setMemberStatusFilter] = useState<MemberStatusFilter>("all");
  const [openMemberMenu, setOpenMemberMenu] = useState<string | null>(null);
  const [memberMenuAnchor, setMemberMenuAnchor] = useState<HTMLElement | null>(null);
  const [pendingMemberAction, setPendingMemberAction] = useState<PendingMemberAction>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [createdCode, setCreatedCode] = useState<string | null>(null);
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);
  const [revealedCodes, setRevealedCodes] = useState<Record<string, string>>({});
  const [revealingId, setRevealingId] = useState<string | null>(null);
  const [copyingId, setCopyingId] = useState<string | null>(null);
  const [copyFailedCode, setCopyFailedCode] = useState<string | null>(null);
  const [inviteToRevoke, setInviteToRevoke] = useState<Invite | null>(null);
  const [pendingInviteRole, setPendingInviteRole] = useState<Role | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    const currentSession = getSession();
    if (!currentSession) return;
    setSession(currentSession);
    closeMemberMenu();
    void Promise.all([backendInvites(), backendMembers()])
      .then(([nextInvites, nextMembers]) => {
        setInvites(nextInvites);
        setMembers(nextMembers);
        setLoaded(true);
        setError(null);
      })
      .catch((err) => setError(apiErrorMessage(err)));
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(refresh, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  useEffect(() => {
    function handleWindowFocus() {
      refresh();
    }
    window.addEventListener("focus", handleWindowFocus);
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, handleWindowFocus);
    return () => {
      window.removeEventListener("focus", handleWindowFocus);
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, handleWindowFocus);
    };
  }, [refresh]);

  const visibleMembers = useMemo(() => {
    const query = memberQuery.trim().toLocaleLowerCase("vi-VN");
    return members.filter((member) => {
      const matchesQuery = !query || `${member.name} ${member.email}`.toLocaleLowerCase("vi-VN").includes(query);
      const matchesRole = memberRoleFilter === "all" || member.role === memberRoleFilter;
      const matchesStatus = memberStatusFilter === "all" || (memberStatusFilter === "active" ? member.active !== false : member.active === false);
      return matchesQuery && matchesRole && matchesStatus;
    });
  }, [memberQuery, memberRoleFilter, memberStatusFilter, members]);

  const notReady = loaded ? null : <p className="docite-empty" role="status">{error ? "Chưa tải được danh sách." : "Đang tải…"}</p>;
  const spoken = copiedCode && copiedCode !== createdCode ? "Đã sao chép mã mời."
    : done || (createdCode ? `Đã tạo mã mời mới${copiedCode === createdCode ? " và sao chép" : ""}.` : "");
  const hasMemberFilters = Boolean(memberQuery.trim()) || memberRoleFilter !== "all" || memberStatusFilter !== "all";
  const inviteCounts = useMemo(() => {
    const counts = { active: 0, used: 0, expired: 0, revoked: 0 };
    invites.forEach((invite) => { counts[invite.status] += 1; });
    return counts;
  }, [invites]);

  const totalInvitePages = Math.max(1, Math.ceil(invites.length / PAGE_SIZE));
  const safeInvitePage = Math.min(Math.max(1, invitePage), totalInvitePages);
  const paginatedInvites = useMemo(() => {
    const start = (safeInvitePage - 1) * PAGE_SIZE;
    return invites.slice(start, start + PAGE_SIZE);
  }, [invites, safeInvitePage]);

  const totalMemberPages = Math.max(1, Math.ceil(visibleMembers.length / PAGE_SIZE));
  const safeMemberPage = Math.min(Math.max(1, memberPage), totalMemberPages);
  const paginatedMembers = useMemo(() => {
    const start = (safeMemberPage - 1) * PAGE_SIZE;
    return visibleMembers.slice(start, start + PAGE_SIZE);
  }, [visibleMembers, safeMemberPage]);

  function clearMemberFilters() {
    setMemberQuery("");
    setMemberRoleFilter("all");
    setMemberStatusFilter("all");
    setMemberPage(1);
  }

  function toggleMemberMenu(memberId: string, anchor: HTMLButtonElement) {
    if (openMemberMenu === memberId) {
      closeMemberMenu();
      return;
    }
    setOpenMemberMenu(memberId);
    setMemberMenuAnchor(anchor);
  }

  function closeMemberMenu() {
    setOpenMemberMenu(null);
    setMemberMenuAnchor(null);
  }

  function leaveMemberMenu() {
    memberMenuAnchor?.focus();
    closeMemberMenu();
  }

  useEffect(() => {
    if (!openMemberMenu) return;
    function handleDocumentPointerDown(event: PointerEvent) {
      if (!(event.target instanceof Node) || (!memberMenuAnchor?.parentElement?.contains(event.target) && !(event.target instanceof Element && event.target.closest(".docite-member-menu")))) {
        closeMemberMenu();
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        closeMemberMenu();
        memberMenuAnchor?.focus();
      }
    }
    document.addEventListener("pointerdown", handleDocumentPointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handleDocumentPointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [memberMenuAnchor, openMemberMenu]);

  useEffect(() => {
    if (!openMemberMenu) return;
    const visibleMember = visibleMembers.some((member) => member.id === openMemberMenu);
    if (!visibleMember || tab !== "members") closeMemberMenu();
  }, [openMemberMenu, tab, visibleMembers]);

  function closeDialog() {
    if (busy) return;
    setInviteToRevoke(null);
    setPendingInviteRole(null);
    setPendingMemberAction(null);
    setDialogError(null);
  }

  async function confirmRevokeInvite() {
    if (!inviteToRevoke || busy) return;
    setBusy(true);
    setDialogError(null);
    try {
      await backendRevokeInvite(inviteToRevoke.id);
      setDone("Đã thu hồi mã mời.");
      refresh();
      setInviteToRevoke(null);
    } catch (err) {
      setDialogError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleCopy(code: string, inviteId?: string) {
    setCopyFailedCode(null);
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      if (inviteId) setCopiedInviteId(inviteId);
      window.setTimeout(() => {
        setCopiedCode(null);
        setCopiedInviteId(null);
      }, 2500);
    } catch {
      setCopiedCode(null);
      setCopiedInviteId(null);
      setCopyFailedCode(code);
    }
  }

  async function toggleReveal(invite: Invite) {
    if (revealedCodes[invite.id]) {
      setRevealedCodes((prev) => {
        const next = { ...prev };
        delete next[invite.id];
        return next;
      });
      return;
    }
    if (invite.code) {
      setRevealedCodes((prev) => ({ ...prev, [invite.id]: invite.code! }));
      return;
    }
    setRevealingId(invite.id);
    try {
      const code = await backendRevealInviteCode(invite.id);
      setRevealedCodes((prev) => ({ ...prev, [invite.id]: code }));
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setRevealingId(null);
    }
  }

  async function copyInvite(invite: Invite) {
    let code = revealedCodes[invite.id] || invite.code;
    if (!code) {
      setCopyingId(invite.id);
      try {
        code = await backendRevealInviteCode(invite.id);
      } catch (err) {
        setError(apiErrorMessage(err));
        setCopyingId(null);
        return;
      }
      setCopyingId(null);
    }
    if (code) {
      await handleCopy(code, invite.id);
    }
  }

  async function handleCreateInvite() {
    if (!pendingInviteRole || busy) return;
    const targetRole = pendingInviteRole;
    setBusy(true);
    setDialogError(null);
    try {
      const created = await backendCreateInvite(targetRole);
      setInvites((current) => [created, ...current]);
      setInvitePage(1);
      setCreatedCode(created.code ?? null);
      setDone("");
      setPendingInviteRole(null);
      setError(null);
      if (created.code) {
        setRevealedCodes((prev) => ({ ...prev, [created.id]: created.code! }));
        await handleCopy(created.code, created.id);
      }
    } catch (err) {
      setDialogError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function confirmMemberAction() {
    if (!pendingMemberAction || busy) return;
    setBusy(true);
    setDialogError(null);
    try {
      if (pendingMemberAction.type === "role") {
        await backendChangeMemberRole(pendingMemberAction.member.id, pendingMemberAction.role);
      } else if (pendingMemberAction.type === "deactivate") {
        await backendDeactivateMember(pendingMemberAction.member.id);
      } else {
        await backendReactivateMember(pendingMemberAction.member.id);
      }
      setDone(`${{ role: "Đã đổi vai trò của", deactivate: "Đã vô hiệu hóa", reactivate: "Đã kích hoạt lại" }[pendingMemberAction.type]} ${pendingMemberAction.member.name}.`);
      setPendingMemberAction(null);
      setOpenMemberMenu(null);
      setMemberMenuAnchor(null);
      refresh();
      setError(null);
    } catch (err) {
      setDialogError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const actionTitle = pendingMemberAction?.type === "role" ? "Đổi vai trò thành viên?" : pendingMemberAction?.type === "reactivate" ? "Kích hoạt lại thành viên?" : "Vô hiệu hóa thành viên?";
  const actionConfirmLabel = pendingMemberAction?.type === "role" ? "Đổi vai trò" : pendingMemberAction?.type === "reactivate" ? "Kích hoạt lại" : "Vô hiệu hóa";

  return (
    <div className="docite-page">
      <div className="docite-page__header">
        <div className="docite-page__header-copy">
          <h1 className="docite-page__title">Thành viên và mã mời</h1>
          <p className="docite-page__description">
            Tạo mã mời rồi tự gửi cho đồng nghiệp. Docite không gửi email mời.
          </p>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap gap-2 border-b border-[var(--docite-rule)]" role="tablist" aria-label="Quản lý thành viên và mã mời" onKeyDown={onTabKeyDown}>
        <button id="invite-tab" type="button" role="tab" aria-selected={tab === "invites"} tabIndex={tab === "invites" ? 0 : -1} aria-controls="invite-panel" onClick={() => setTab("invites")} className={`border-b-2 px-4 py-2 text-sm font-semibold transition ${tab === "invites" ? "border-[var(--docite-accent)] text-[var(--docite-accent)]" : "border-transparent text-[var(--docite-ink-muted)] hover:text-[var(--docite-ink)]"}`}>
          Mã mời
        </button>
        <button id="members-tab" type="button" role="tab" aria-selected={tab === "members"} tabIndex={tab === "members" ? 0 : -1} aria-controls="members-panel" onClick={() => setTab("members")} className={`border-b-2 px-4 py-2 text-sm font-semibold transition ${tab === "members" ? "border-[var(--docite-accent)] text-[var(--docite-accent)]" : "border-transparent text-[var(--docite-ink-muted)] hover:text-[var(--docite-ink)]"}`}>
          Thành viên{loaded && ` (${members.length})`}
        </button>
      </div>

      <p className="sr-only" role="status">{spoken}</p>
      {error && <div className="docite-notice docite-notice--error mb-4" role="alert"><AlertCircle size={17} aria-hidden="true" /><span>{error}</span></div>}

      {tab === "invites" && (
        <div id="invite-panel" role="tabpanel" aria-labelledby="invite-tab" className="grid gap-3.5 sm:gap-4 [&>*]:min-w-0">
          {session?.role === "admin" ? (
            <section className="docite-panel docite-invite-panel" aria-labelledby="invite-generator-title">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="min-w-0">
                    <h2 id="invite-generator-title" className="docite-invite-panel__title text-base font-bold">Tạo mã mời nội bộ mới</h2>
                    <p className="docite-invite-panel__copy">Mã Thành viên dùng nhiều lần, mã Quản trị viên dùng 1 lần (hạn 7 ngày).</p>
                  </div>
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as Role)}
                    className="docite-field docite-field--compact min-w-0 max-w-full"
                    aria-label="Phân quyền vai trò"
                  >
                    <option value="member">Thành viên, dùng nhiều lần</option>
                    <option value="admin">Quản trị viên, dùng một lần</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setPendingInviteRole(role)}
                    className="docite-btn docite-btn--primary docite-btn--sm flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Plus size={15} aria-hidden="true" />
                    <span>Tạo mã mời mới</span>
                  </button>
                </div>
              </div>
              {createdCode && (
                <div className="mt-3 flex flex-wrap items-center gap-2.5 rounded-lg border border-[var(--docite-rule)] bg-[var(--docite-surface-tinted)] p-2.5 text-xs">
                  <span className="font-semibold text-[var(--docite-ink)]">Mã mời mới:</span>
                  <strong className="docite-invite-code text-[var(--docite-ink)] font-bold">{createdCode}</strong>
                  <button type="button" onClick={() => void handleCopy(createdCode)} className="docite-btn docite-btn--secondary docite-btn--sm ml-auto sm:ml-0">
                    {copiedCode === createdCode ? <><Check size={13} aria-hidden="true" /> Đã sao chép</> : <><Copy size={13} aria-hidden="true" /> Sao chép mã</>}
                  </button>
                </div>
              )}
              <span className="docite-invite-panel__hint block">Bạn có thể xem lại hoặc sao chép mã trong 7 ngày.</span>
            </section>
          ) : <div className="docite-notice docite-notice--warning"><Shield size={17} aria-hidden="true" /><span>Chỉ quản trị viên mới có quyền tạo và thu hồi mã mời của tổ chức.</span></div>}

          {copyFailedCode && <div className="docite-notice docite-notice--error" role="alert"><AlertCircle size={17} aria-hidden="true" /><div className="grid min-w-0 flex-1 gap-2"><span>Không thể sao chép tự động. Hãy chọn và sao chép mã thủ công:</span><input readOnly value={copyFailedCode} aria-label="Mã mời cần sao chép thủ công" onFocus={(e) => e.currentTarget.select()} className="docite-field docite-invite-code-field" /></div><button type="button" onClick={() => setCopyFailedCode(null)} className="docite-btn docite-btn--ghost docite-btn--sm">Đóng</button></div>}

          <section ref={invitesTableRef} tabIndex={-1} className="docite-panel docite-table-shell scroll-mt-6" aria-labelledby="invites-title">
            <div className="docite-panel__header mx-4 mt-3.5 sm:mx-5"><div><h2 id="invites-title" className="docite-panel__title">Lịch sử mã mời</h2><p className="mt-1 text-xs text-[var(--docite-ink-muted)]">{!loaded ? null : invites.length === 0 ? "Chưa có mã mời" : [inviteCounts.active && `${inviteCounts.active} đang hoạt động`, inviteCounts.used && `${inviteCounts.used} đã dùng`, inviteCounts.expired && `${inviteCounts.expired} hết hạn`, inviteCounts.revoked && `${inviteCounts.revoked} đã thu hồi`].filter(Boolean).join(" · ")}</p></div>{loaded && <span className="docite-panel__muted">{invites.length} mã đã tạo</span>}</div>
            <div className="hidden overflow-x-auto min-[1360px]:block"><table className="docite-table"><thead><tr><th>Mã mời</th><th>Vai trò &amp; Loại mã</th><th>Lượt dùng</th><th>Trạng thái</th><th>Ngày tạo</th><th>Hết hạn</th><th className="text-right">Thao tác</th></tr></thead><tbody>{paginatedInvites.map((invite) => {
              const isRevealed = Boolean(revealedCodes[invite.id] || invite.code);
              const displayCode = revealedCodes[invite.id] || invite.code;
              const canRevealOrCopy = session?.role === "admin" && invite.status === "active" && invite.code_available !== false;
              const isCopied = copiedInviteId === invite.id || (copiedCode && copiedCode === displayCode);
              return (
                <tr key={invite.id}>
                  <td>
                    <div className="flex items-center gap-2">
                      <span className="docite-invite-code text-sm">{isRevealed && displayCode ? displayCode : "••••••••••••••••••••••••"}</span>
                      {canRevealOrCopy && (
                        <div className="flex items-center gap-1">
                          <button type="button" onClick={() => void toggleReveal(invite)} disabled={revealingId === invite.id} title={isRevealed ? "Ẩn mã" : "Xem mã"} aria-label={isRevealed ? "Ẩn mã mời" : "Xem mã mời"} className="rounded p-1 text-[var(--docite-ink-muted)] hover:bg-[var(--docite-surface-tinted)] hover:text-[var(--docite-ink-soft)] transition">
                            {isRevealed ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
                          </button>
                          <button type="button" onClick={() => void copyInvite(invite)} disabled={copyingId === invite.id} title="Sao chép mã" aria-label="Sao chép mã mời" className="rounded p-1 text-[var(--docite-ink-muted)] hover:bg-[var(--docite-surface-tinted)] hover:text-[var(--docite-ink-soft)] transition">
                            {isCopied ? <Check size={14} className="text-[var(--docite-success)]" aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                          </button>
                        </div>
                      )}
                    </div>
                    {!canRevealOrCopy && invite.status === "active" && !invite.code_available && <span className="mt-0.5 block text-xs text-[var(--docite-ink-muted)]">Mã cũ không thể xem lại</span>}
                  </td>
                  <td>
                    <div>
                      <span className={`docite-role ${invite.role === "admin" ? "docite-role--admin" : ""}`}>{invite.role === "admin" ? <Shield size={13} aria-hidden="true" /> : <User size={13} aria-hidden="true" />}<span>{memberRoleLabel(invite.role)}</span></span>
                      <span className="mt-0.5 block text-xs text-[var(--docite-ink-muted)]">{invite.is_reusable || (invite.role === "member" && invite.is_reusable !== false) ? "Dùng nhiều lần" : "Dùng 1 lần"}</span>
                    </div>
                  </td>
                  <td><span className="text-sm font-semibold text-[var(--docite-ink-soft)]">{invite.use_count ?? 0} người</span></td>
                  <td><span className={`docite-status ${invite.status === "active" ? "docite-status--ready" : invite.status === "revoked" ? "docite-status--failed" : invite.status === "expired" ? "docite-status--warning" : ""}`}>{inviteStatusLabel(invite.status)}</span></td>
                  <td>{invite.createdAt ?? "Không rõ"}</td>
                  <td>{invite.expiresAt}</td>
                  <td className="text-right">{session?.role === "admin" && invite.status === "active" && <button type="button" onClick={() => setInviteToRevoke(invite)} className="docite-table__action docite-table__action--danger"><Ban size={13} aria-hidden="true" /> Thu hồi</button>}</td>
                </tr>
              );
            })}{notReady && <tr><td colSpan={7}>{notReady}</td></tr>}{loaded && invites.length === 0 && <tr><td colSpan={7}><div className="docite-empty"><KeyRound size={24} aria-hidden="true" /><strong>Chưa có mã mời</strong><span>Tạo mã đầu tiên để mời thành viên vào tổ chức.</span></div></td></tr>}</tbody></table></div>
            <div className="divide-y divide-[var(--docite-rule)] min-[1360px]:hidden">{paginatedInvites.map((invite) => {
              const isRevealed = Boolean(revealedCodes[invite.id] || invite.code);
              const displayCode = revealedCodes[invite.id] || invite.code;
              const canRevealOrCopy = session?.role === "admin" && invite.status === "active" && invite.code_available !== false;
              const isCopied = copiedInviteId === invite.id || (copiedCode && copiedCode === displayCode);
              return (
                <div key={invite.id} className="space-y-2.5 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="docite-invite-code text-xs">{isRevealed && displayCode ? displayCode : "••••••••••••••••"}</span>
                      {canRevealOrCopy && (
                        <div className="flex items-center gap-1">
                          <button type="button" onClick={() => void toggleReveal(invite)} disabled={revealingId === invite.id} aria-label={isRevealed ? "Ẩn mã" : "Xem mã"} className="rounded p-1 text-[var(--docite-ink-muted)] hover:text-[var(--docite-ink-soft)]">
                            {isRevealed ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
                          </button>
                          <button type="button" onClick={() => void copyInvite(invite)} disabled={copyingId === invite.id} aria-label="Sao chép mã" className="rounded p-1 text-[var(--docite-ink-muted)] hover:text-[var(--docite-ink-soft)]">
                            {isCopied ? <Check size={14} className="text-[var(--docite-success)]" aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                          </button>
                        </div>
                      )}
                    </div>
                    <span className={`docite-role ${invite.role === "admin" ? "docite-role--admin" : ""}`}>{memberRoleLabel(invite.role)}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-[var(--docite-ink-muted)]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`docite-status ${invite.status === "active" ? "docite-status--ready" : invite.status === "revoked" ? "docite-status--failed" : invite.status === "expired" ? "docite-status--warning" : ""}`}>{inviteStatusLabel(invite.status)}</span>
                      <span>· {invite.use_count ?? 0} người tham gia</span>
                      <span>· {invite.is_reusable || (invite.role === "member" && invite.is_reusable !== false) ? "Dùng nhiều lần" : "Dùng 1 lần"}</span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs text-[var(--docite-ink-muted)]">
                    <span>Hết hạn: {invite.expiresAt}</span>
                    {session?.role === "admin" && invite.status === "active" && <button type="button" onClick={() => setInviteToRevoke(invite)} className="docite-table__action docite-table__action--danger"><Ban size={13} aria-hidden="true" /> Thu hồi</button>}
                  </div>
                </div>
              );
            })}{notReady}{loaded && invites.length === 0 && <div className="docite-empty p-8"><KeyRound size={24} aria-hidden="true" /><strong>Chưa có mã mời</strong><span>Tạo mã đầu tiên để mời thành viên vào tổ chức.</span></div>}</div>
            <Pagination
              currentPage={safeInvitePage}
              totalPages={totalInvitePages}
              totalItems={invites.length}
              pageSize={PAGE_SIZE}
              onPageChange={setInvitePage}
              itemLabel="mã mời"
              scrollTargetRef={invitesTableRef}
            />
          </section>
        </div>
      )}

      {tab === "members" && (
        <section id="members-panel" ref={membersTableRef} role="tabpanel" aria-labelledby="members-tab" className="docite-panel docite-members-panel scroll-mt-6">
          <div className="docite-members-panel__head flex-wrap"><div className="flex min-w-0 items-center gap-[9px]"><Users size={18} aria-hidden="true" /><h2 id="members-title" className="docite-members-panel__title">Thành viên trong tổ chức</h2></div>{hasMemberFilters && <button type="button" onClick={clearMemberFilters} className="ml-auto inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-[var(--docite-danger)] hover:text-[var(--docite-danger)]"><X size={14} aria-hidden="true" />Xóa bộ lọc</button>}</div>
          <div className="docite-filter-bar mb-3">
            <div className="docite-filter-bar__search">
              <Search size={16} aria-hidden="true" />
              <input
                value={memberQuery}
                onChange={(e) => {
                  setMemberQuery(e.target.value);
                  setMemberPage(1);
                }}
                placeholder="Tìm theo tên hoặc email…"
                aria-label="Tìm kiếm thành viên"
                className="docite-field"
              />
            </div>
            <div className="docite-filter-bar__select">
              <Filter size={16} aria-hidden="true" />
              <span className="sr-only">Lọc theo vai trò</span>
              <select
                value={memberRoleFilter}
                onChange={(e) => {
                  setMemberRoleFilter(e.target.value as MemberRoleFilter);
                  setMemberPage(1);
                }}
                aria-label="Lọc theo vai trò"
                className="docite-field"
              >
                <option value="all">Tất cả vai trò</option>
                <option value="admin">Quản trị viên</option>
                <option value="member">Thành viên</option>
              </select>
              <span className="sr-only">Lọc theo trạng thái</span>
              <select
                value={memberStatusFilter}
                onChange={(e) => {
                  setMemberStatusFilter(e.target.value as MemberStatusFilter);
                  setMemberPage(1);
                }}
                aria-label="Lọc theo trạng thái"
                className="docite-field"
              >
                <option value="all">Tất cả trạng thái</option>
                <option value="active">Đang hoạt động</option>
                <option value="inactive">Đã vô hiệu hóa</option>
              </select>
            </div>
          </div>
          {loaded && <p className="mb-2 text-xs text-[var(--docite-ink-muted)]">Hiển thị {visibleMembers.length} / {members.length} thành viên</p>}
          <div className="hidden xl:block"><div className="docite-members-table-scroll"><table className="docite-table docite-members-table"><thead><tr><th>Thành viên</th><th>Vai trò</th><th>Trạng thái</th><th>Ngày tham gia</th><th className="text-right">Thao tác</th></tr></thead><tbody>{paginatedMembers.map((member) => <tr key={member.id}><td><div className="docite-members-table__identity"><strong>{member.name}</strong>{member.name !== member.email && <span className="block text-xs text-[var(--docite-ink-muted)]">{member.email}</span>}</div></td><td><span className={`docite-role ${member.role === "admin" ? "docite-role--admin" : ""}`}>{member.role === "admin" ? <Shield size={13} aria-hidden="true" /> : <User size={13} aria-hidden="true" />} {memberRoleLabel(member.role)}</span></td><td><span className={`docite-status ${member.active === false ? "" : "docite-status--ready"}`}>{member.active === false ? "Đã vô hiệu hóa" : "Đang hoạt động"}</span></td><td>{member.createdAt ?? "Không rõ"}</td>{session?.role === "admin" && <td className="text-right"><div className="relative inline-block"><button type="button" aria-label={`Thao tác với ${member.email}`} aria-haspopup="menu" aria-controls={`member-menu-${member.id}`} aria-expanded={openMemberMenu === member.id} onClick={(event) => toggleMemberMenu(member.id, event.currentTarget)} className="docite-table__action"><MoreHorizontal size={17} aria-hidden="true" /></button></div></td>}</tr>)}</tbody></table></div></div>
          <div className="xl:hidden">{paginatedMembers.map((member) => <div key={member.id} className="docite-member-card"><div className="min-w-0"><div><p className="docite-member-card__name">{member.name}</p>{member.name !== member.email && <p className="docite-member-card__email">{member.email}</p>}</div><p className="mt-2 text-xs text-[var(--docite-ink-muted)]"><span className={`docite-role ${member.role === "admin" ? "docite-role--admin" : ""}`}>{memberRoleLabel(member.role)}</span> <span className={`docite-status ${member.active === false ? "" : "docite-status--ready"}`}>{member.active === false ? "Đã vô hiệu hóa" : "Đang hoạt động"}</span> <span className="mt-1 block">Tham gia {member.createdAt ?? "Không rõ"}</span></p></div>{session?.role === "admin" && <div className="relative"><button type="button" aria-label={`Thao tác với ${member.email}`} aria-haspopup="menu" aria-controls={`member-menu-${member.id}`} aria-expanded={openMemberMenu === member.id} onClick={(event) => toggleMemberMenu(member.id, event.currentTarget)} className="docite-table__action"><MoreHorizontal size={17} aria-hidden="true" /></button></div>}</div>)} </div>
          {notReady}{loaded && visibleMembers.length === 0 && <div className="docite-empty"><Users size={24} aria-hidden="true" /><strong>{members.length === 0 ? "Chưa có thành viên" : "Không tìm thấy thành viên phù hợp"}</strong><span>{members.length === 0 ? "Danh sách thành viên của tổ chức sẽ hiển thị tại đây." : "Thử thay đổi từ khóa hoặc bộ lọc."}</span>{hasMemberFilters && <button type="button" onClick={clearMemberFilters} className="docite-btn docite-btn--secondary docite-btn--sm">Xóa bộ lọc</button>}</div>}
          <Pagination
            currentPage={safeMemberPage}
            totalPages={totalMemberPages}
            totalItems={visibleMembers.length}
            pageSize={PAGE_SIZE}
            onPageChange={setMemberPage}
            itemLabel="thành viên"
            scrollTargetRef={membersTableRef}
          />
        </section>
      )}

      {openMemberMenu && memberMenuAnchor && members.filter((member) => member.id === openMemberMenu).map((member) => <MemberMenu key={member.id} anchor={memberMenuAnchor} member={member} busy={busy} onClose={leaveMemberMenu} onRole={(nextRole) => { leaveMemberMenu(); setPendingMemberAction({ type: "role", member, role: nextRole }); }} onDeactivate={() => { leaveMemberMenu(); setPendingMemberAction({ type: "deactivate", member }); }} onReactivate={() => { leaveMemberMenu(); setPendingMemberAction({ type: "reactivate", member }); }} />)}
      <ConfirmDialog open={inviteToRevoke !== null} busy={busy} error={dialogError} titleId="revoke-invite-title" title="Thu hồi mã mời này?" confirmLabel="Thu hồi mã" onConfirm={() => void confirmRevokeInvite()} onCancel={closeDialog}>{inviteToRevoke && <p>Mã mời này sẽ vô hiệu hóa ngay lập tức. Ai chưa dùng mã này sẽ không thể gia nhập bằng mã đó nữa.</p>}</ConfirmDialog>
      <ConfirmDialog open={pendingInviteRole !== null} busy={busy} error={dialogError} danger={false} titleId="create-invite-title" title="Tạo mã mời mới?" confirmLabel="Tạo mã mời" onConfirm={() => void handleCreateInvite()} onCancel={closeDialog}><p>Tạo mã mời mới với vai trò <strong>{pendingInviteRole && memberRoleLabel(pendingInviteRole)}</strong>? {pendingInviteRole === "member" ? "Mã có thể dùng nhiều lần cho nhiều người và hết hạn sau 7 ngày." : "Mã chỉ dùng một lần và hết hạn sau 7 ngày."}</p></ConfirmDialog>
      <ConfirmDialog open={pendingMemberAction !== null} busy={busy} error={dialogError} danger={pendingMemberAction?.type === "deactivate"} titleId="member-action-title" title={actionTitle} confirmLabel={actionConfirmLabel} onConfirm={() => void confirmMemberAction()} onCancel={closeDialog}>{pendingMemberAction && <p>{pendingMemberAction.type === "role" ? <>Vai trò của <strong>{pendingMemberAction.member.email}</strong> sẽ đổi thành <strong>{memberRoleLabel(pendingMemberAction.role)}</strong>.</> : pendingMemberAction.type === "reactivate" ? <>Thành viên <strong>{pendingMemberAction.member.email}</strong> sẽ được kích hoạt lại và có thể đăng nhập.</> : <>Thành viên <strong>{pendingMemberAction.member.email}</strong> sẽ bị vô hiệu hóa và các phiên đăng nhập hiện tại sẽ bị thu hồi.</>}</p>}</ConfirmDialog>
    </div>
  );
}

function MemberMenu({ anchor, member, busy, onClose, onRole, onDeactivate, onReactivate }: { anchor: HTMLElement; member: Member; busy: boolean; onClose: () => void; onRole: (role: Role) => void; onDeactivate: () => void; onReactivate: () => void }) {
  const [position, setPosition] = useState({ left: 8, top: 8 });
  const menuRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    focusFirstItem(menuRef.current);
    function updatePosition() {
      const rect = anchor.getBoundingClientRect();
      const { offsetWidth: menuWidth, offsetHeight: menuHeight } = menuRef.current!; // taller on touch screens
      const left = Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8));
      const openAbove = rect.bottom + menuHeight > window.innerHeight;
      const top = openAbove ? Math.max(8, rect.top - menuHeight - 8) : rect.bottom + 8;
      setPosition({ left, top });
    }
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [anchor]);

  return createPortal(
    <div id={`member-menu-${member.id}`} ref={menuRef} className="docite-member-menu" style={position} role="menu" aria-label={`Thao tác với ${member.email}`} onKeyDown={(event) => onMenuKeyDown(event, onClose)}>
      <label className="px-2 py-1 text-xs font-semibold text-[var(--docite-ink-muted)]">Đổi vai trò</label>
      <button type="button" role="menuitem" disabled={busy || member.role === "admin"} onClick={() => onRole("admin")} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-[var(--docite-surface-tinted)] disabled:opacity-40"><Shield size={16} aria-hidden="true" /><span>Cho làm quản trị viên</span></button>
      <button type="button" role="menuitem" disabled={busy || member.role === "member"} onClick={() => onRole("member")} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-[var(--docite-surface-tinted)] disabled:opacity-40"><User size={16} aria-hidden="true" /><span>Cho làm thành viên</span></button>
      <div className="my-1 border-t border-[var(--docite-rule)]" role="separator" />
      {member.active === false ? <button type="button" role="menuitem" disabled={busy} onClick={onReactivate} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm font-semibold text-[var(--docite-success)] hover:bg-[var(--docite-surface-tinted)] disabled:opacity-40"><UserRoundCheck size={16} aria-hidden="true" /><span>Kích hoạt lại</span></button> : <button type="button" role="menuitem" disabled={busy} onClick={onDeactivate} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm font-semibold text-[var(--docite-danger)] hover:bg-[var(--docite-surface-tinted)] disabled:opacity-40"><UserRoundX size={16} aria-hidden="true" /><span>Vô hiệu hóa</span></button>}
    </div>,
    document.body,
  );
}
