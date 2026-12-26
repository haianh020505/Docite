import { useEffect, useLayoutEffect, useRef } from "react";
import { PassageText } from "@/components/DocumentReader";
import type { Citation } from "@/lib/types";

const GAP = 6;
const EDGE = 8;

interface CitationPreviewProps {
  citation: Citation;
  anchor: HTMLElement;
  onOpen: () => void;
  onKeep: () => void;
  onLeave: () => void;
  onClose: () => void;
}

/** A popover, so it sits in the top layer and the scrolling message list cannot clip it. */
export default function CitationPreview({ citation, anchor, onOpen, onKeep, onLeave, onClose }: CitationPreviewProps) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const preview = ref.current;
    if (!preview) return;
    const element = preview;

    function place() {
      const target = anchor.getBoundingClientRect();
      const { width, height } = element.getBoundingClientRect();
      const fitsBelow = target.bottom + GAP + height <= window.innerHeight - EDGE;
      element.style.top = `${fitsBelow ? target.bottom + GAP : Math.max(EDGE, target.top - GAP - height)}px`;
      element.style.left = `${Math.max(EDGE, Math.min(target.left, window.innerWidth - width - EDGE))}px`;
    }

    element.showPopover();
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
      element.hidePopover();
    };
  }, [anchor, citation]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.stopPropagation(); // the first Escape closes only the preview, not the reader behind it
      onClose();
    }
    function onPointerDown(event: PointerEvent) {
      if (!ref.current?.contains(event.target as Node)) onClose();
    }
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      popover="manual"
      className="docite-citation-preview"
      onPointerEnter={onKeep}
      onPointerLeave={onLeave}
      onFocus={onKeep}
      onBlur={onLeave}
    >
      {citation.deleted ? <p>Tài liệu đã bị xóa</p> : (
        <>
          <p className="docite-citation-preview__title">{citation.docName} · Trang {citation.page}</p>
          {citation.section && <p className="docite-reader__section">{citation.section}</p>}
          <div className="docite-citation-preview__text"><PassageText content={citation.excerpt} /></div>
          <button type="button" onClick={onOpen}>Xem nguồn</button>
        </>
      )}
    </div>
  );
}
