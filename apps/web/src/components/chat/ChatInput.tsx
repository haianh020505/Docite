import type { RefObject } from "react";
import { Send } from "lucide-react";

interface ChatInputProps {
  value: string;
  onChange?: (value: string) => void;
  onSubmit?: () => void;
  placeholder: string;
  disabled?: boolean;
  inputRef?: RefObject<HTMLInputElement | null>;
  demo?: boolean;
}

export default function ChatInput({ value, onChange, onSubmit, placeholder, disabled = false, inputRef, demo = false }: ChatInputProps) {
  return (
    <div className={demo ? "docite-showcase__composer" : "docite-chat__composer"}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit?.();
        }}
        className="flex gap-2"
      >
        <input
          ref={inputRef}
          value={value}
          onChange={(event) => onChange?.(event.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          disabled={disabled}
          className={demo ? "docite-showcase__composer-input" : "docite-field docite-chat__input"}
        />
        <button type="submit" disabled={disabled || !value.trim()} className={demo ? "docite-showcase__composer-send" : "docite-btn docite-btn--primary docite-btn--md disabled:opacity-40 flex items-center gap-1.5"}>
          <span>Gửi</span>
          <Send size={demo ? 13 : 15} aria-hidden="true" />
        </button>
      </form>
      {demo ? <small>Docite chỉ trả lời từ tài liệu của tổ chức.</small> : null}
    </div>
  );
}
