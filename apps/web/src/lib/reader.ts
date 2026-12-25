import type { Citation, DocChunk } from "./types";

export type TextBlock =
  | { kind: "text"; text: string }
  | { kind: "table"; header: string[] | null; rows: string[][] };

/** Shown under an answer that has no source. */
export const NO_SOURCE_HINT = "Không có nguồn nào phù hợp. Hãy thử hỏi cụ thể hơn hoặc kiểm tra kho tài liệu.";

const MARKER = /\[\[(\d+)\]\]/g;

/** Text pieces and the source numbers written between them as [[n]]. */
export function splitAnswer(content: string): Array<string | number> {
  // split() with a capture group puts the captured numbers at odd positions.
  return content
    .split(MARKER)
    .map((part, position) => (position % 2 ? Number(part) : part))
    .filter((part) => part !== "");
}

/** Position of the cited passage in chunks; exact is false when only the page could be found. */
export function findPassage(chunks: DocChunk[], citation: Citation): { index: number; exact: boolean } {
  const { chunkIndex, excerpt, page } = citation;
  if (excerpt) {
    const same = chunks.findIndex((chunk) => chunk.index === chunkIndex && chunk.content === excerpt);
    if (same >= 0) return { index: same, exact: true };

    const distance = (index: number) => Math.abs((chunks[index].page ?? 0) - page);
    const matches = [...chunks.keys()].filter((index) => chunks[index].content.startsWith(excerpt));
    if (matches.length) {
      const nearest = matches.reduce((best, index) => (distance(index) < distance(best) ? index : best));
      // Old chats kept 240 characters, which the chunks of one table share: do not guess between them.
      return { index: nearest, exact: matches.filter((index) => distance(index) === distance(nearest)).length === 1 };
    }
  }
  const onPage = chunks.findLastIndex((chunk) => chunk.page !== null && chunk.page <= page);
  return { index: Math.max(0, onPage), exact: false };
}

/** The closing | may be missing: a header row longer than the chunk limit is stored cut short. */
function isRow(line: string): boolean {
  return line.startsWith("|") && line.lastIndexOf("|") > 0;
}

/** Chunk text as plain text and tables, without the formatting tags the extractor leaves. */
export function textBlocks(content: string): TextBlock[] {
  const blocks: TextBlock[] = [];
  let lines: string[] = [];
  let inTable = false;

  function flush() {
    if (inTable) {
      const cells = lines.map((line) => line.replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim()));
      const isRule = (row: string[]) => row.every((cell) => /^:?-+:?$/.test(cell));
      const header = cells.length > 1 && isRule(cells[1]) ? cells[0] : null;
      const rows = (header ? cells.slice(1) : cells).filter((row) => !isRule(row));
      blocks.push({ kind: "table", header, rows });
    } else if (lines.join("").trim()) {
      blocks.push({ kind: "text", text: lines.join("\n").trim() });
    }
    lines = [];
  }

  for (const raw of content.replace(/<\/?(?:su[bp]|mark|u)>/g, "").split("\n")) {
    const line = raw.trim();
    if (isRow(line) !== inTable) {
      flush();
      inTable = !inTable;
    }
    lines.push(inTable ? line : raw);
  }
  flush();
  return blocks;
}

/** The answer for the clipboard: [n] in the text, then the numbered sources. */
export function copyText(content: string, citations: Citation[]): string {
  const text = content.replace(MARKER, (_, n) => (citations[Number(n) - 1] ? `[${n}]` : ""));
  if (!citations.length) return text;
  const sources = citations.map((citation, index) =>
    `[${index + 1}] ${citation.docName}${citation.deleted ? "" : `, Trang ${citation.page}`}`,
  );
  return `${text}\n\nNguồn:\n${sources.join("\n")}`;
}
