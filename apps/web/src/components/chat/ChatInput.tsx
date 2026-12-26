import { useId } from "react";
import { Send } from "lucide-react";

interface ChatInputProps {
  value: string;
  onChange?: (value: string) => void;
  onSubmit?: () => void;
  placeholder: string;
  readOnly?: boolean;
  sendDisabled?: boolean;
  hint?: string;
}

export default function ChatInput({ value, onChange, onSubmit, placeholder, readOnly = false, sendDisabled = false, hint }: ChatInputProps) {
  const hintId = useId();
  return (
    <div className="docite-chat__composer">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          event.currentTarget.querySelector("input")?.focus(); // a click on Gửi took the focus
          onSubmit?.();
        }}
        className="flex gap-2"
      >
        <input
          value={value}
          onChange={(event) => onChange?.(event.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          aria-describedby={hint ? hintId : undefined}
          readOnly={readOnly}
          className="docite-field docite-chat__input"
        />
        <button type="submit" disabled={readOnly || sendDisabled || !value.trim()} className="docite-btn docite-btn--primary docite-btn--md disabled:opacity-40 flex items-center gap-1.5">
          <span>Gửi</span>
          <Send size={15} aria-hidden="true" />
        </button>
      </form>
      {hint && <p id={hintId} className="mt-2 text-xs text-[var(--docite-ink-soft)]">{hint}</p>}
    </div>
  );
}
