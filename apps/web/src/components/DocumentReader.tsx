import { memo, useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, X } from "lucide-react";
import { ApiError, apiErrorMessage } from "@/lib/auth";
import { backendDocumentChunks, backendDocumentFile } from "@/lib/backendApi";
import { findPassage, textBlocks } from "@/lib/reader";
import type { Citation, DocChunk } from "@/lib/types";

interface DocumentReaderProps {
  documentId: string;
  filename: string;
  citation?: Citation;
  onClose: () => void;
  className?: string;
}

function errorText(error: unknown, notFound: string): string {
  return error instanceof ApiError && error.status === 404 ? notFound : apiErrorMessage(error);
}

export default function DocumentReader({ documentId, filename, citation, onClose, className = "" }: DocumentReaderProps) {
  // Results carry their document id, so nothing from an earlier document is ever shown.
  const [loaded, setLoaded] = useState<{ id: string; chunks: DocChunk[]; error: string | null } | null>(null);
  const [pdfError, setPdfError] = useState<{ id: string; message: string } | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const current = loaded?.id === documentId ? loaded : null;
  const chunks = current?.chunks;
  const passage = useMemo(
    () => (citation && chunks?.length ? findPassage(chunks, citation) : null),
    [chunks, citation],
  );

  useEffect(() => {
    let active = true;
    backendDocumentChunks(documentId)
      .then((items) => { if (active) setLoaded({ id: documentId, chunks: items, error: null }); })
      .catch((error) => { if (active) setLoaded({ id: documentId, chunks: [], error: errorText(error, "Tài liệu đã bị xoá") }); });
    return () => { active = false; };
    // Every click on a source reloads: the document may have been re-chunked, deleted or failed to load.
  }, [documentId, citation]);

  useEffect(() => {
    let lastOutside = document.activeElement;
    function remember(event: FocusEvent) {
      if (!panelRef.current?.contains(event.target as Node)) lastOutside = event.target as Element;
    }
    document.addEventListener("focusin", remember);

    // Below 1024px the reader covers the page, so nothing behind it may take the focus.
    const covering = window.matchMedia("(max-width: 1023.98px)");
    let hidden: Element[] = [];
    function hideTheRest() {
      hidden.forEach((element) => element.removeAttribute("inert"));
      hidden = [];
      if (!covering.matches) return;
      for (let node: Element | null = panelRef.current; node && node !== document.body; node = node.parentElement) {
        hidden.push(...[...node.parentElement!.children].filter((other) => other !== node && !other.hasAttribute("inert")));
      }
      hidden.forEach((element) => element.setAttribute("inert", ""));
    }
    hideTheRest();
    covering.addEventListener("change", hideTheRest);

    return () => {
      document.removeEventListener("focusin", remember);
      covering.removeEventListener("change", hideTheRest);
      hidden.forEach((element) => element.removeAttribute("inert"));
      if (lastOutside instanceof HTMLElement) lastOutside.focus({ preventScroll: true });
    };
  }, []);

  // Runs after the effect above has recorded where focus was.
  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true });
  }, [documentId, citation]);

  useEffect(() => {
    const body = bodyRef.current;
    const target = passage && body?.children[passage.index];
    if (body && target) body.scrollTop += target.getBoundingClientRect().top - body.getBoundingClientRect().top;
  }, [passage]);

  function pageInView(): number {
    const body = bodyRef.current;
    if (!body || !chunks?.length) return 1;
    const view = body.getBoundingClientRect();
    const visible = [...chunks.keys()].filter((index) => {
      const box = body.children[index].getBoundingClientRect();
      return box.bottom > view.top + 1 && box.top < view.bottom;
    });
    // A passage near the end cannot scroll to the top, so it wins over the chunk above it.
    const index = passage && visible.includes(passage.index) ? passage.index : visible[0];
    return chunks[index]?.page ?? 1;
  }

  async function openPdf() {
    setPdfError(null);
    const page = pageInView();
    // Opened during the click: after the download, the browser would block it.
    const tab = window.open("", "_blank");
    if (!tab) {
      setPdfError({ id: documentId, message: "Trình duyệt đã chặn cửa sổ mới." });
      return;
    }
    try {
      // shortcut: the blob stays in memory until this tab reloads, revoke it if users open many PDFs.
      const url = URL.createObjectURL(await backendDocumentFile(documentId));
      tab.location.href = `${url}#page=${page}`;
    } catch (error) {
      tab.close();
      setPdfError({ id: documentId, message: errorText(error, "Không tìm thấy tệp PDF gốc.") });
    }
  }

  return (
    <aside
      ref={panelRef}
      tabIndex={-1}
      aria-label={filename}
      className={`docite-panel docite-reader ${className}`}
      onKeyDown={(event) => { if (event.key === "Escape") onClose(); }}
    >
      <header className="docite-reader__header">
        <h2 title={filename}>{filename}</h2>
        <button type="button" className="docite-btn docite-btn--secondary docite-btn--sm" onClick={() => void openPdf()}>
          <ExternalLink size={14} aria-hidden="true" />
          Mở PDF gốc
        </button>
        <button type="button" className="docite-reader__close" onClick={onClose} aria-label="Đóng tài liệu">
          <X size={18} aria-hidden="true" />
        </button>
      </header>
      {pdfError?.id === documentId && <p className="docite-notice docite-notice--error" role="alert">{pdfError.message}</p>}
      {passage && !passage.exact && <p className="docite-notice docite-notice--warning" role="status">Không xác định được đoạn trích</p>}
      {!current && <p className="docite-reader__state" role="status">Đang tải tài liệu…</p>}
      {current?.error && <p className="docite-reader__state" role="alert">{current.error}</p>}
      {chunks && chunks.length > 0 && (
        <div ref={bodyRef} className="docite-reader__body">
          <Passages chunks={chunks} highlighted={passage?.exact ? passage.index : null} />
        </div>
      )}
    </aside>
  );
}

// Memoized: the chat page renders on every keystroke, and a document can hold hundreds of chunks.
// shortcut: renders every chunk at once, add paging if large documents open slowly
const Passages = memo(function Passages({ chunks, highlighted }: { chunks: DocChunk[]; highlighted: number | null }) {
  return chunks.map((chunk, index) => {
    const previous = chunks[index - 1];
    return (
      <div key={chunk.index} className="docite-reader__chunk">
        {chunk.page !== null && chunk.page !== previous?.page && <p className="docite-reader__page">Trang {chunk.page}</p>}
        {chunk.section && chunk.section !== previous?.section && <p className="docite-reader__section">{chunk.section}</p>}
        <PassageText content={chunk.content} highlighted={index === highlighted} />
      </div>
    );
  });
});

export function PassageText({ content, highlighted = false }: { content: string; highlighted?: boolean }) {
  return (
    <div className={`docite-passage ${highlighted ? "is-highlighted" : ""}`}>
      {textBlocks(content).map((block, index) => block.kind === "text" ? (
        <p key={index}>{highlighted ? <mark>{block.text}</mark> : block.text}</p>
      ) : (
        <div key={index} className="docite-passage__table">
          <table>
            {block.header && <thead><tr>{block.header.map((cell, column) => <th key={column} scope="col">{cell}</th>)}</tr></thead>}
            <tbody>
              {block.rows.map((row, line) => <tr key={line}>{row.map((cell, column) => <td key={column}>{cell}</td>)}</tr>)}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
