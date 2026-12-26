import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Bot, Sparkles } from "lucide-react";
import MessageBubble from "@/components/chat/MessageBubble";
import ChatInput from "@/components/chat/ChatInput";
import ConversationHistory from "@/components/chat/ConversationHistory";
import NewConversationButton from "@/components/chat/NewConversationButton";
import { backendDocuments, backendChatMessages, backendChatSessions, backendCreateChatSession, backendDeleteChatSession, backendRenameChatSession, backendSendMessage } from "@/lib/backendApi";
import { apiErrorMessage, getSession } from "@/lib/auth";
import { LIMITS } from "@/config/limits";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import RenameChatDialog from "@/components/chat/RenameChatDialog";
import DocumentReader from "@/components/DocumentReader";
import type { ChatMessage, ChatSession, Citation, Session } from "@/lib/types";

type Pending = { sessionId: string | null; question: string }; // null while the conversation is being created
type Failure = { sessionId: string | null; message: string };

export default function ChatPage() {
  const [session] = useState<Session | null>(() => getSession());
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({}); // key: session id, or "new"
  const [loadError, setLoadError] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<ChatSession | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ChatSession | null>(null);
  const [mutationLoading, setMutationLoading] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [noDocuments, setNoDocuments] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false); // below 1024px only
  const [source, setSource] = useState<Citation | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const startedRef = useRef(false); // the user typed or chose a conversation before the list arrived

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void backendChatSessions()
        .then((items) => {
          const validItems = items.filter((item) => item.messages.length > 0);
          setSessions((current) => [...current, ...validItems.filter((item) => !current.some(({ id }) => id === item.id))]);
          if (!startedRef.current) setSelectedId(validItems[0]?.id ?? null);
        })
        .catch((err) => setLoadError(apiErrorMessage(err)));
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    // Only a hint: when this fails, the normal empty state stays.
    void backendDocuments().then(({ items }) => setNoDocuments(!items.some((item) => item.status === "Ready"))).catch(() => {});
  }, []);
  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [sessions, pending, selectedId]);

  const messages = sessions.find((item) => item.id === selectedId)?.messages ?? [];
  const waitingHere = pending?.sessionId === selectedId;
  const waitingElsewhere = pending !== null && !waitingHere;
  const error = failure?.sessionId === selectedId ? failure.message : loadError;
  const draft = drafts[selectedId ?? "new"] ?? "";
  const draftLength = draft.trim().length;
  const tooLong = draftLength > LIMITS.chatMessageMaxLength;
  const hint = waitingElsewhere
    ? "Đang chờ câu trả lời ở cuộc trò chuyện khác."
    : tooLong ? `Câu hỏi dài ${draftLength}/${LIMITS.chatMessageMaxLength} ký tự. Hãy rút gọn trước khi gửi.` : undefined;

  function setDraft(id: string | null, text: string) {
    setDrafts((current) => ({ ...current, [id ?? "new"]: text }));
  }

  function selectChat(id: string | null) {
    startedRef.current = true;
    setSelectedId(id);
    setSource(null);
    setHistoryOpen(false);
  }

  function closeDialog() {
    if (mutationLoading) return;
    setRenameTarget(null);
    setDeleteTarget(null);
    setDialogError(null);
  }

  async function onRename(title: string) {
    if (!renameTarget) return;
    setMutationLoading(true);
    setDialogError(null);
    try {
      const renamed = await backendRenameChatSession(renameTarget.id, title);
      setSessions((current) => current.map((item) => item.id === renamed.id ? { ...item, title: renamed.title } : item));
      setRenameTarget(null);
    } catch (err) {
      setDialogError(apiErrorMessage(err));
    } finally {
      setMutationLoading(false);
    }
  }

  async function onDelete() {
    if (!deleteTarget) return;
    setMutationLoading(true);
    setDialogError(null);
    try {
      await backendDeleteChatSession(deleteTarget.id);
      setSessions((current) => {
        const remaining = current.filter((item) => item.id !== deleteTarget.id);
        setSelectedId((currentSelected) => currentSelected === deleteTarget.id ? remaining[0]?.id ?? null : currentSelected);
        return remaining;
      });
      if (deleteTarget.id === selectedId) setSource(null);
      setDeleteTarget(null);
    } catch (err) {
      setDialogError(apiErrorMessage(err));
    } finally {
      setMutationLoading(false);
    }
  }

  function updateSession(id: string, change: (item: ChatSession) => ChatSession) {
    setSessions((current) => current.map((item) => (item.id === id ? change(item) : item)));
  }

  async function handleSendQuestion() {
    const question = draft.trim();
    if (!session || !question || pending) return;
    let id = selectedId;
    setPending({ sessionId: id, question });
    setDraft(id, "");
    setFailure(null);
    setLoadError(null);
    startedRef.current = true;
    try {
      if (!id) {
        const created = await backendCreateChatSession();
        id = created.id;
        setSessions((current) => [created, ...current]);
        setPending({ sessionId: created.id, question });
        setSelectedId((current) => current ?? created.id);
      }
      const answer = await backendSendMessage(id, question);
      // The answer is already saved: a failed reload must not look like a failed question.
      const messages = await backendChatMessages(id).catch(() => null);
      updateSession(id, (item) => ({
        ...item,
        title: item.title === "Cuộc trò chuyện mới" ? question.slice(0, 200) : item.title,
        messages: messages ?? [...item.messages, { id: `question-${answer.id}`, role: "user", content: question }, answer],
      }));
    } catch (err) {
      setDraft(id, question);
      setFailure({ sessionId: id, message: apiErrorMessage(err) });
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="docite-page docite-page--chat">
      <div className="docite-page__header"><div className="docite-page__header-copy"><p className="docite-page__eyebrow">Không gian hỏi đáp</p><div className="docite-page__title-row"><h1 className="docite-page__title">Hỏi đáp tài liệu nội bộ</h1><span className="docite-badge text-xs">RAG có dẫn nguồn</span></div><p className="docite-page__description">Tra cứu trong kho PDF của tổ chức. Bấm số trong câu trả lời để xem đúng đoạn nguồn.</p></div><div className="flex flex-wrap gap-2"><button type="button" aria-expanded={historyOpen} onClick={() => setHistoryOpen((open) => !open)} className="docite-btn docite-btn--secondary docite-btn--sm lg:!hidden">Lịch sử ({sessions.length})</button><NewConversationButton onClick={() => selectChat(null)} /></div></div>
      <div className="docite-chat__layout grid grid-cols-1 gap-5 lg:grid-cols-12"><ConversationHistory sessions={sessions} selectedId={selectedId} onSelect={selectChat} onRename={setRenameTarget} onDelete={setDeleteTarget} className={`${historyOpen ? "" : "max-lg:!hidden"} ${source ? "lg:!hidden" : "lg:col-span-4 xl:col-span-3"}`} /><section className={`docite-panel docite-chat__window min-w-0 ${source ? "lg:col-span-7" : "lg:col-span-8 xl:col-span-9"}`} aria-label="Cửa sổ hỏi đáp">
        <div className="docite-chat__messages space-y-4 overflow-y-auto pr-1">
          {messages.length === 0 && !waitingHere ? (
            <div className="docite-empty flex-1 justify-center my-auto">
              <Bot size={36} aria-hidden="true" />
              {noDocuments ? (
                <>
                  <strong>Kho chưa có tài liệu sẵn sàng.</strong>
                  {session?.role === "admin"
                    ? <Link to="/app/documents" className="docite-btn docite-btn--secondary docite-btn--sm">Tải tài liệu lên</Link>
                    : <span>Liên hệ quản trị viên để tải tài liệu lên.</span>}
                </>
              ) : (
                <>
                  <strong>Bắt đầu cuộc trò chuyện mới</strong>
                  <span>Đặt câu hỏi về tài liệu của {session?.tenantName ?? "tổ chức"} để tra cứu có dẫn nguồn.</span>
                </>
              )}
            </div>
          ) : (
            messages.map((m: ChatMessage) => // A new object each time, so choosing the same source again scrolls back to it.
              <MessageBubble key={m.id} message={m} onCitationClick={(citation) => setSource({ ...citation })} />)
          )}
          {waitingHere && <MessageBubble message={{ id: "pending", role: "user", content: pending.question }} />}
          {waitingHere && <div className="docite-chat__loading" role="status" aria-live="polite"><span className="docite-chat__loading-dot" aria-hidden="true" /><span>Đang tìm kiếm trong tài liệu PDF và tổng hợp trích dẫn…</span></div>}
          <div ref={messagesEndRef} />
        </div>
        {error && <div className="docite-notice docite-notice--error mt-4" role="alert">{error}</div>}
        <ChatInput value={draft} onChange={(text) => { startedRef.current = true; setDraft(selectedId, text); }} onSubmit={() => void handleSendQuestion()} placeholder={`Đặt câu hỏi về tài liệu của ${session?.tenantName ?? "tổ chức"}…`} readOnly={waitingHere} sendDisabled={waitingElsewhere || tooLong} hint={hint} />
        <div className="docite-chat__footer"><span className="flex items-start gap-1.5"><Sparkles size={13} aria-hidden="true" /><span>Câu trả lời được lấy từ tài liệu nội bộ của tổ chức.</span></span><Link to="/app/documents">Quản lý kho tài liệu →</Link></div>
      </section>
        {source?.document_id && <DocumentReader documentId={source.document_id} filename={source.docName} citation={source} onClose={() => setSource(null)} className="lg:col-span-5" />}
      </div>
      <RenameChatDialog key={renameTarget?.id ?? "rename-chat-dialog"} session={renameTarget} saving={mutationLoading} error={dialogError} onSubmit={(title) => void onRename(title)} onCancel={closeDialog} />
      <ConfirmDialog open={deleteTarget !== null} busy={mutationLoading} error={dialogError} titleId="delete-chat-title" title="Xóa cuộc trò chuyện này?" confirmLabel="Xóa cuộc trò chuyện" onConfirm={() => void onDelete()} onCancel={closeDialog}>
        {deleteTarget && <p>Cuộc trò chuyện <strong>"{deleteTarget.title}"</strong> và toàn bộ tin nhắn sẽ bị xóa. Hành động này không thể hoàn tác.</p>}
      </ConfirmDialog>
    </div>
  );
}
