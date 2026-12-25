import { FileText } from "lucide-react";
import type { Citation } from "@/lib/types";

interface CitationChipProps {
  citation: Citation;
  onSelect: () => void;
}

export default function CitationChip({ citation, onSelect }: CitationChipProps) {
  if (citation.deleted) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-border-subtle,#E2E8F0)] bg-[var(--color-bg-surface,#FFFFFF)] px-3 py-1 text-xs font-semibold text-[var(--color-text-secondary,#475569)]">
        <FileText size={13} className="shrink-0" aria-hidden="true" />
        Tài liệu đã bị xoá
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={onSelect}
      className="inline-flex items-center gap-1.5 rounded-full border border-[#ccfbf1] bg-[var(--color-brand-cite-bg)] px-3 py-1 text-xs font-semibold text-[var(--color-brand-cite)] hover:bg-[#ccfbf1] transition-all duration-150 cursor-pointer shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-cite)]"
    >
      <FileText size={13} className="shrink-0" aria-hidden="true" />
      <span>{citation.docName} · Trang {citation.page}</span>
    </button>
  );
}
