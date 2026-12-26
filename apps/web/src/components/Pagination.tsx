import type React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface PaginationProps {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  itemLabel?: string;
  scrollTargetRef?: React.RefObject<HTMLElement | null>;
}

export function Pagination({
  currentPage,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
  itemLabel = "mục",
  scrollTargetRef,
}: PaginationProps) {
  if (totalItems <= pageSize) return null;

  const from = totalItems === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const to = Math.min(currentPage * pageSize, totalItems);

  function handlePageChange(newPage: number) {
    onPageChange(newPage);
    if (scrollTargetRef?.current) {
      scrollTargetRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--docite-rule)] px-4 py-3 text-xs text-[var(--docite-ink-muted)] sm:px-5">
      <span>
        Hiển thị <strong>{from}–{to}</strong> trên <strong>{totalItems}</strong> {itemLabel}
      </span>
      <div className="flex items-center gap-1.5 ml-auto">
        <button
          type="button"
          onClick={() => handlePageChange(currentPage - 1)}
          disabled={currentPage <= 1}
          aria-label="Trang trước"
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--docite-rule)] bg-white px-2.5 py-1.5 font-semibold text-[var(--docite-ink-soft)] hover:bg-[var(--docite-surface-tinted)] disabled:opacity-40 disabled:hover:bg-white cursor-pointer disabled:cursor-not-allowed transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--docite-accent)] focus-visible:ring-offset-1"
        >
          <ChevronLeft size={14} aria-hidden="true" />
          <span>Trước</span>
        </button>
        <span className="px-2 font-semibold text-[var(--docite-ink-soft)]">
          {currentPage} / {totalPages}
        </span>
        <button
          type="button"
          onClick={() => handlePageChange(currentPage + 1)}
          disabled={currentPage >= totalPages}
          aria-label="Trang sau"
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--docite-rule)] bg-white px-2.5 py-1.5 font-semibold text-[var(--docite-ink-soft)] hover:bg-[var(--docite-surface-tinted)] disabled:opacity-40 disabled:hover:bg-white cursor-pointer disabled:cursor-not-allowed transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--docite-accent)] focus-visible:ring-offset-1"
        >
          <span>Sau</span>
          <ChevronRight size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

