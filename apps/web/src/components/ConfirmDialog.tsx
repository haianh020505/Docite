import { useEffect, useRef, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";

type ConfirmDialogProps = {
  open: boolean;
  title: string;
  titleId: string;
  children: ReactNode;
  confirmLabel: string;
  busy?: boolean;
  danger?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmDialog({
  open,
  title,
  titleId,
  children,
  confirmLabel,
  busy = false,
  danger = true,
  error,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
    // busy: a second Escape closes the dialog natively during a request, and it must return with the result.
  }, [open, busy]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="docite-dialog"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="docite-dialog__body">
        <span className="docite-dialog__icon" aria-hidden="true">
          <AlertTriangle size={20} />
        </span>
        <h2 id={titleId} className="docite-dialog__title">{title}</h2>
        <div className="docite-dialog__text">{children}</div>
        {error && <p className="docite-dialog__error" role="alert">{error}</p>}
      </div>
      <div className="docite-dialog__actions">
        <button type="button" disabled={busy} onClick={onCancel} className="docite-btn docite-btn--secondary docite-btn--md">
          Hủy
        </button>
        <button type="button" disabled={busy} onClick={onConfirm} className={`docite-btn ${danger ? "docite-btn--danger" : "docite-btn--primary"} docite-btn--md`}>
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
