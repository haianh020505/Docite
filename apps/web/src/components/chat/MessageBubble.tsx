import { useCallback, useRef, useState } from "react";
import { Bot, Check, Copy, User } from "lucide-react";
import CitationChip from "@/components/CitationChip";
import CitationPreview from "@/components/chat/CitationPreview";
import { copyText, splitAnswer } from "@/lib/reader";
import type { ChatMessage, Citation } from "@/lib/types";

interface MessageBubbleProps {
  message: ChatMessage;
  /** Set only by the landing demo: its chip expands in place instead of opening the reader. */
  citationOpen?: boolean;
  onCitationClick?: (citation: Citation) => void;
}

export default function MessageBubble({ message, citationOpen, onCitationClick }: MessageBubbleProps) {
  const [copied, setCopied] = useState(false);
  const [preview, setPreview] = useState<{ citation: Citation; anchor: HTMLElement } | null>(null);
  const leaveTimer = useRef<number>(undefined);
  const citations = message.citations ?? [];
  const parts = message.role === "assistant" ? splitAnswer(message.content) : [message.content];
  const numbered = parts.some((part) => typeof part === "number");

  const keepPreview = useCallback(() => window.clearTimeout(leaveTimer.current), []);
  const closePreview = useCallback(() => {
    window.clearTimeout(leaveTimer.current);
    setPreview(null);
  }, []);

  function showPreview(citation: Citation, anchor: HTMLElement) {
    keepPreview();
    setPreview({ citation, anchor });
  }

  // The delay lets the pointer cross the gap between the number and its preview.
  function leavePreview() {
    keepPreview();
    leaveTimer.current = window.setTimeout(() => setPreview(null), 150);
  }

  function openSource(citation: Citation) {
    closePreview();
    onCitationClick?.(citation);
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(copyText(message.content, citations));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard error
    }
  }

  return (
    <div className={`docite-chat__message group ${message.role === "user" ? "justify-end" : "justify-start"}`}>
      {message.role === "assistant" && (
        <div className="docite-chat__message-icon">
          <Bot size={17} aria-hidden="true" />
        </div>
      )}
      <div className={`docite-chat__bubble relative ${message.role === "user" ? "docite-chat__bubble--user" : ""}`}>
        <p>
          {parts.map((part, index) => {
            if (typeof part === "string") return part;
            const citation = citations[part - 1];
            if (!citation) return null;
            return (
              <button
                key={index}
                type="button"
                className={`docite-citation-number ${citation.deleted ? "is-deleted" : ""}`}
                aria-label={`Nguồn ${part}: ${citation.docName}${citation.deleted ? "" : `, Trang ${citation.page}`}`}
                onClick={(event) => citation.deleted ? showPreview(citation, event.currentTarget) : openSource(citation)}
                onPointerEnter={(event) => { if (event.pointerType === "mouse") showPreview(citation, event.currentTarget); }}
                onPointerLeave={leavePreview}
                onFocus={(event) => { if (event.currentTarget.matches(":focus-visible")) showPreview(citation, event.currentTarget); }}
                onBlur={leavePreview}
              >
                {part}
              </button>
            );
          })}
        </p>
        {preview && (
          <CitationPreview
            citation={preview.citation}
            anchor={preview.anchor}
            onOpen={() => openSource(preview.citation)}
            onKeep={keepPreview}
            onLeave={leavePreview}
            onClose={closePreview}
          />
        )}
        {!numbered && citations.length > 0 && (
          <div className="docite-chat__citation">
            {citationOpen === undefined && <p className="docite-chat__sources-label">Nguồn tham khảo</p>}
            <div className="docite-chat__source-list">
              {citations.map((citation, index) => (
                <CitationChip
                  key={index}
                  citation={citation}
                  open={citationOpen}
                  onOpenChange={() => onCitationClick?.(citation)}
                  onSelect={citationOpen === undefined ? () => openSource(citation) : undefined}
                />
              ))}
            </div>
          </div>
        )}
        {message.noSource && (
          <div className="docite-chat__no-source">
            <span>Không có nguồn nào phù hợp. Hãy thử hỏi cụ thể hơn hoặc kiểm tra kho tài liệu.</span>
          </div>
        )}
        {message.role === "assistant" && (
          <div className="mt-1 flex items-center justify-end opacity-0 group-hover:opacity-100 transition-opacity duration-150">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              aria-label={copied ? "Đã sao chép vào bộ nhớ tạm" : "Sao chép câu trả lời"}
              title={copied ? "Đã sao chép" : "Sao chép câu trả lời"}
            >
              {copied ? (
                <>
                  <Check size={12} className="text-emerald-600" aria-hidden="true" />
                  <span className="text-emerald-600 font-medium">Đã chép</span>
                </>
              ) : (
                <>
                  <Copy size={12} aria-hidden="true" />
                  <span>Sao chép</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
      {message.role === "user" && (
        <div className="docite-chat__message-icon docite-chat__message-icon--user">
          <User size={16} aria-hidden="true" />
        </div>
      )}
    </div>
  );
}
