import { FileText } from "lucide-react";
import type { Citation } from "@/lib/types";

interface CitationChipProps {
  citation: Citation;
  onSelect: () => void;
}

export default function CitationChip({ citation, onSelect }: CitationChipProps) {
  if (citation.deleted) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--docite-rule)] bg-[var(--docite-surface)] px-3 py-1 text-left text-xs font-semibold text-[var(--docite-ink-soft)]">
        <FileText size={13} className="shrink-0" aria-hidden="true" />
        Tài liệu đã bị xóa
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={onSelect}
      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--primitive-marker)] bg-[var(--primitive-marker-soft)] px-3 py-1 text-left text-xs font-semibold text-[var(--docite-ink)] hover:bg-[var(--primitive-marker)] transition-colors cursor-pointer shadow-xs"
    >
      <FileText size={13} className="shrink-0" aria-hidden="true" />
      <span>{citation.docName} · Trang {citation.page}</span>
    </button>
  );
}
