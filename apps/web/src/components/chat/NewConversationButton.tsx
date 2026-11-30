import { Plus } from "lucide-react";

interface NewConversationButtonProps {
  onClick?: () => void;
  className?: string;
}

export default function NewConversationButton({ onClick, className = "" }: NewConversationButtonProps) {
  return (
    <button type="button" onClick={onClick} className={`docite-btn docite-btn--primary docite-btn--sm flex items-center gap-1.5 ${className}`.trim()}>
      <Plus size={16} aria-hidden="true" />
      <span>Cuộc trò chuyện mới</span>
    </button>
  );
}
