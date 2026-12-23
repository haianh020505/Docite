import { useState } from "react";
import { ChevronDown, FileText } from "lucide-react";
import type { Citation } from "@/lib/types";

interface CitationChipProps {
  citation: Citation;
  open?: boolean;
  onOpenChange?: () => void;
  /** When set, a click opens the source elsewhere instead of expanding the excerpt here. */
  onSelect?: () => void;
}

export default function CitationChip({ citation, open, onOpenChange, onSelect }: CitationChipProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = open ?? internalOpen;

  function toggle() {
    if (onOpenChange) onOpenChange();
    else setInternalOpen((current) => !current);
  }

  if (citation.deleted) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-border-subtle,#E2E8F0)] bg-[var(--color-bg-surface,#FFFFFF)] px-3 py-1 text-xs font-semibold text-[var(--color-text-secondary,#475569)]">
        <FileText size={13} className="shrink-0" aria-hidden="true" />
        Tài liệu đã bị xoá
      </span>
    );
  }

  return (
    <div className="inline-block text-left">
      <button
        type="button"
        onClick={onSelect ?? toggle}
        className="inline-flex items-center gap-1.5 rounded-full border border-[#ccfbf1] bg-[var(--color-brand-cite-bg,#F0FDFA)] px-3 py-1 text-xs font-semibold text-[var(--color-brand-cite,#0D9488)] hover:bg-[#ccfbf1] transition-all duration-150 cursor-pointer shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-cite,#0D9488)]"
        aria-expanded={onSelect ? undefined : isOpen}
      >
        <FileText size={13} className="shrink-0 text-[var(--color-brand-cite,#0D9488)]" aria-hidden="true" />
        <span>{citation.docName} · Trang {citation.page}</span>
        {!onSelect && <ChevronDown
          size={13}
          className={`shrink-0 text-[var(--color-brand-cite,#0D9488)] transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
          aria-hidden="true"
        />}
      </button>

      {isOpen && (
        <div className="mt-2.5 max-w-xl rounded-xl border border-[var(--color-border-subtle,#E2E8F0)] bg-[var(--color-bg-surface,#FFFFFF)] p-3.5 text-xs text-[var(--color-text-secondary,#475569)] shadow-sm animate-in fade-in duration-150">
          <div className="flex items-center gap-2 mb-1.5">
            <span className="inline-block w-2 h-2 rounded-full bg-[var(--color-brand-cite,#0D9488)]" aria-hidden="true" />
            <p className="font-semibold text-[var(--color-text-primary,#0F172A)] text-[13px]">{citation.section}</p>
          </div>
          <p className="leading-relaxed pl-3.5 border-l-2 border-[var(--color-brand-cite,#0D9488)]/40 italic text-[var(--color-text-secondary,#475569)]">
            {citation.excerpt}
          </p>
        </div>
      )}
    </div>
  );
}
