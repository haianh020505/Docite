import { useState } from "react";
import { Bot, Check, Copy, User } from "lucide-react";
import CitationChip from "@/components/CitationChip";
import type { ChatMessage } from "@/lib/types";

interface MessageBubbleProps {
  message: ChatMessage;
  citationOpen?: boolean;
  onCitationClick?: () => void;
}

export default function MessageBubble({ message, citationOpen, onCitationClick }: MessageBubbleProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      const text = message.citation?.deleted
        ? `${message.content}\n\n(Nguồn: Tài liệu đã bị xoá)`
        : message.citation
        ? `${message.content}\n\n(Nguồn: ${message.citation.docName}, Trang ${message.citation.page})`
        : message.content;
      await navigator.clipboard.writeText(text);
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
        <p>{message.content}</p>
        {message.citation && (
          <div className="docite-chat__citation">
            <CitationChip citation={message.citation} open={citationOpen} onOpenChange={onCitationClick} />
          </div>
        )}
        {message.noSource && (
          <div className="docite-chat__no-source">
            <span>Không tìm thấy nguồn liên quan trong tài liệu của tổ chức.</span>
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
