import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Pencil } from "lucide-react";
import type { ChatSession } from "@/lib/types";

interface RenameChatDialogProps {
  session: ChatSession | null;
  saving?: boolean;
  error?: string | null;
  onSubmit: (title: string) => void;
  onCancel: () => void;
}

export default function RenameChatDialog({ session, saving = false, error, onSubmit, onCancel }: RenameChatDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState(() => session?.title ?? "");
  const [invalid, setInvalid] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (session && !dialog.open) dialog.showModal();
    if (!session && dialog.open) dialog.close();
    // saving: a second Escape closes the dialog natively during a request, and it must return with the result.
  }, [session, saving]);

  // The page replaces this component to close it; only close() gives the focus back.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    return () => dialog?.close();
  }, []);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextTitle = title.trim();
    if (!nextTitle || nextTitle.length > 200) {
      setInvalid("Tên cuộc trò chuyện phải có từ 1 đến 200 ký tự.");
      return;
    }
    onSubmit(nextTitle);
  }

  return <dialog ref={dialogRef} className="docite-dialog" aria-labelledby="rename-chat-title" onCancel={(event) => { event.preventDefault(); onCancel(); }} onClick={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
    <form onSubmit={submit}>
      <div className="docite-dialog__body">
        <span className="docite-dialog__icon" aria-hidden="true"><Pencil size={20} /></span>
        <h2 id="rename-chat-title" className="docite-dialog__title">Đổi tên cuộc trò chuyện</h2>
        <label className="docite-dialog__field">Tên cuộc trò chuyện
          <input autoFocus value={title} maxLength={200} onChange={(event) => { setTitle(event.target.value); setInvalid(null); }} className="docite-field" />
        </label>
        {(invalid ?? error) && <p className="docite-dialog__error" role="alert">{invalid ?? error}</p>}
      </div>
      <div className="docite-dialog__actions">
        <button type="button" disabled={saving} onClick={onCancel} className="docite-btn docite-btn--secondary docite-btn--md">Hủy</button>
        <button type="submit" disabled={saving} className="docite-btn docite-btn--primary docite-btn--md">{saving ? "Đang lưu…" : "Lưu tên"}</button>
      </div>
    </form>
  </dialog>;
}
