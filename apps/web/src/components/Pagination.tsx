import type React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { glide } from "@/lib/scroll";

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
    if (newPage < 1 || newPage > totalPages) return;
    onPageChange(newPage);
    if (scrollTargetRef?.current) {
      scrollTargetRef.current.scrollIntoView({ behavior: glide(), block: "start" });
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
          aria-disabled={currentPage <= 1} // disabled would drop the focus on the first and last page
          aria-label="Trang trước"
          className="docite-btn docite-btn--secondary docite-btn--sm"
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
          aria-disabled={currentPage >= totalPages}
          aria-label="Trang sau"
          className="docite-btn docite-btn--secondary docite-btn--sm"
        >
          <span>Sau</span>
          <ChevronRight size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

