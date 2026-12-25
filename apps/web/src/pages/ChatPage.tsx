import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Bot, Sparkles } from "lucide-react";
import MessageBubble from "@/components/chat/MessageBubble";
import ChatInput from "@/components/chat/ChatInput";
import ConversationHistory from "@/components/chat/ConversationHistory";
import NewConversationButton from "@/components/chat/NewConversationButton";
import { backendChatMessages, backendChatSessions, backendCreateChatSession, backendDeleteChatSession, backendRenameChatSession, backendSendMessage } from "@/lib/backendApi";
import { apiErrorMessage, getSession } from "@/lib/auth";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import RenameChatDialog from "@/components/chat/RenameChatDialog";
import DocumentReader from "@/components/DocumentReader";
import type { ChatMessage, ChatSession, Citation, Session } from "@/lib/types";

export default function ChatPage() {
  const [session] = useState<Session | null>(() => getSession());
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<ChatSession | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ChatSession | null>(null);
  const [mutationLoading, setMutationLoading] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [source, setSource] = useState<Citation | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void backendChatSessions()
        .then((items) => {
          const validItems = items.filter((item) => item.messages.length > 0);
          setSessions(validItems);
          setSelectedId((current) => current ?? validItems[0]?.id ?? null);
          setError(null);
        })
        .catch((err) => setError(apiErrorMessage(err)));
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [sessions, loading]);

  const selected = sessions.find((item) => item.id === selectedId) ?? null;

  function selectChat(id: string | null) {
    setSelectedId(id);
    setSource(null);
  }

  function onNewChat() {
    selectChat(null);
    setInput("");
    setError(null);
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

  async function handleSendQuestion(questionText: string) {
    if (!session || !questionText.trim() || loading) return;
    const question = questionText.trim();
    setInput("");
    setLoading(true);
    try {
      let targetSessionId = selectedId;
      let isNew = false;
      if (!targetSessionId) {
        const created = await backendCreateChatSession();
        targetSessionId = created.id;
        isNew = true;
      }
      const answer = await backendSendMessage(targetSessionId, question);
      const messages = await backendChatMessages(targetSessionId);
      const finalMessages = messages.length ? messages : [
        { id: `temp-u-${Date.now()}`, role: "user" as const, content: question, citations: [], noSource: false },
        answer,
      ];
      if (isNew) {
        const newSessionItem: ChatSession = {
          id: targetSessionId,
          title: question.slice(0, 200),
          messages: finalMessages,
        };
        setSessions((current) => [newSessionItem, ...current]);
        setSelectedId(targetSessionId);
      } else {
        setSessions((current) =>
          current.map((item) =>
            item.id === targetSessionId
              ? {
                  ...item,
                  title: item.title === "Cuộc trò chuyện mới" ? question.slice(0, 200) : item.title,
                  messages: finalMessages,
                }
              : item
          )
        );
      }
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="docite-page">
      <div className="docite-page__header"><div className="docite-page__header-copy"><p className="docite-page__eyebrow">Không gian hỏi đáp</p><div className="docite-page__title-row"><h1 className="docite-page__title">Hỏi đáp tài liệu nội bộ</h1><span className="docite-badge text-xs">RAG có dẫn nguồn</span></div><p className="docite-page__description">Tra cứu trong kho PDF của tổ chức. Bấm số trong câu trả lời để xem đúng đoạn nguồn.</p></div><NewConversationButton onClick={() => onNewChat()} /></div>
      <div className="docite-chat__layout grid grid-cols-1 gap-5 lg:grid-cols-12"><ConversationHistory sessions={sessions} selectedId={selectedId} onSelect={selectChat} onRename={setRenameTarget} onDelete={setDeleteTarget} className={source ? "lg:!hidden" : "lg:col-span-4 xl:col-span-3"} /><section className={`docite-panel docite-chat__window min-w-0 ${source ? "lg:col-span-7" : "lg:col-span-8 xl:col-span-9"}`} aria-label="Cửa sổ hỏi đáp">
        {error && <div className="docite-notice docite-notice--error" role="alert">{error}</div>}
        <div className="docite-chat__messages space-y-4 overflow-y-auto pr-1">
          {!selected || selected.messages.length === 0 ? (
            <div className="docite-empty flex-1 justify-center my-auto">
              <Bot size={36} aria-hidden="true" />
              <strong>Bắt đầu cuộc trò chuyện mới</strong>
              <span>Đặt câu hỏi về tài liệu của {session?.tenantName ?? "tổ chức"} để tra cứu có dẫn nguồn.</span>
            </div>
          ) : (
            selected.messages.map((m: ChatMessage) => // A new object each time, so choosing the same source again scrolls back to it.
              <MessageBubble key={m.id} message={m} onCitationClick={(citation) => setSource({ ...citation })} />)
          )}
          {loading && <div className="docite-chat__loading" role="status" aria-live="polite"><span className="docite-chat__loading-dot" aria-hidden="true" /><span>Đang tìm kiếm trong tài liệu PDF và tổng hợp trích dẫn…</span></div>}
          <div ref={messagesEndRef} />
        </div>
        <ChatInput value={input} onChange={setInput} onSubmit={() => void handleSendQuestion(input)} placeholder={`Đặt câu hỏi về tài liệu của ${session?.tenantName ?? "tổ chức"}…`} disabled={loading} />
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
