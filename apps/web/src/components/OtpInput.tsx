import { useEffect, useRef, type ClipboardEvent, type KeyboardEvent } from "react";

interface OtpInputProps {
  value: string[];
  onChange: (value: string[]) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  className?: string;
  length?: number;
}

export default function OtpInput({
  value,
  onChange,
  disabled = false,
  autoFocus = false,
  className = "",
  length = 6,
}: OtpInputProps) {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (autoFocus) {
      inputRefs.current[0]?.focus();
    }
  }, [autoFocus]);

  function handleChange(index: number, rawValue: string) {
    const digits = rawValue.replace(/\D/g, "");
    const current = value.length === length ? [...value] : Array.from({ length }, (_, i) => value[i] ?? "");
    if (!digits) {
      onChange(current.map((item, i) => (i === index ? "" : item)));
      return;
    }
    digits.slice(0, length - index).split("").forEach((digit, offset) => {
      current[index + offset] = digit;
    });
    onChange(current);
    inputRefs.current[Math.min(index + digits.length, length - 1)]?.focus();
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    event.preventDefault();
    const digits = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, length);
    onChange(digits.split("").concat(Array(length).fill("")).slice(0, length));
    inputRefs.current[Math.min(digits.length, length - 1)]?.focus();
  }

  function handleKeyDown(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Backspace" && !value[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (event.key === "ArrowLeft" && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (event.key === "ArrowRight" && index < length - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  }

  return (
    <div
      className={`auth-otp ${className}`.trim()}
      role="group"
      aria-label={`Mã xác nhận ${length} chữ số`}
    >
      {Array.from({ length }).map((_, index) => (
        <input
          key={index}
          ref={(element) => {
            inputRefs.current[index] = element;
          }}
          className="auth-otp__input"
          inputMode="numeric"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          maxLength={index === 0 ? length : 1} // autofill puts the whole code into the first box
          disabled={disabled}
          aria-label={`Chữ số ${index + 1}`}
          value={value[index] ?? ""}
          onChange={(event) => handleChange(index, event.target.value)}
          onPaste={handlePaste}
          onKeyDown={(event) => handleKeyDown(index, event)}
        />
      ))}
    </div>
  );
}

