import { useCallback, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import CitationChip from "@/components/CitationChip";
import CitationPreview from "@/components/chat/CitationPreview";
import { NO_SOURCE_HINT, copyText, splitAnswer } from "@/lib/reader";
import type { ChatMessage, Citation } from "@/lib/types";

interface MessageBubbleProps {
  message: ChatMessage;
  onCitationClick?: (citation: Citation) => void;
}

export default function MessageBubble({ message, onCitationClick }: MessageBubbleProps) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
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
      setCopyFailed(false);
    } catch {
      setCopyFailed(true); // stays until a copy works
    }
  }

  return (
    <div className={`docite-chat__message ${message.role === "user" ? "justify-end" : "justify-start"}`}>
      <div className={`docite-chat__bubble relative ${message.role === "user" ? "docite-chat__bubble--user" : ""}`}>
        <span className="sr-only">{message.role === "user" ? "Bạn:" : "Docite:"} </span>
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
            <p className="docite-chat__sources-label">Nguồn tham khảo</p>
            <div className="docite-chat__source-list">
              {citations.map((citation, index) => (
                <CitationChip key={index} citation={citation} onSelect={() => openSource(citation)} />
              ))}
            </div>
          </div>
        )}
        {message.noSource && (
          <div className="docite-chat__no-source">
            <span>{NO_SOURCE_HINT}</span>
          </div>
        )}
        {message.role === "assistant" && (
          <div className="mt-1 flex items-center justify-end gap-2">
            <span role="status" className={copyFailed ? "text-xs text-[var(--docite-danger)]" : "sr-only"}>{copyFailed ? "Không sao chép được. Hãy chọn chữ rồi sao chép." : copied && "Đã sao chép."}</span>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="docite-chat__copy inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-[var(--docite-ink-soft)] hover:text-[var(--docite-ink-soft)] hover:bg-[var(--docite-surface-tinted)] transition-colors cursor-pointer"
              aria-label={copied ? "Đã sao chép vào bộ nhớ tạm" : "Sao chép câu trả lời"}
              title={copied ? "Đã sao chép" : "Sao chép câu trả lời"}
            >
              {copied ? (
                <>
                  <Check size={12} className="text-[var(--docite-success)]" aria-hidden="true" />
                  <span className="text-[var(--docite-success)] font-semibold">Đã chép</span>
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
    </div>
  );
}
