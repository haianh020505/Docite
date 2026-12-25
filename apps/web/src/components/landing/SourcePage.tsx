import type { CSSProperties } from "react";
import { textBlocks } from "@/lib/reader";
import type { LandingSource } from "@/lib/types";

/** Order of the pen strokes over the cited passage, see lp-pen in landing.css. */
const stroke = (order: number) => ({ "--i": order }) as CSSProperties;

export function SourcePage({ source }: { source: LandingSource }) {
  return (
    <article aria-label={`${source.filename}, trang ${source.page}`} className="lp-paper">
      <p className="lp-paper__heading">{source.heading}</p>
      {source.passages.map((passage, index) => (
        <div key={index} className={`lp-passage ${index === source.cited ? "is-cited" : ""}`}>
          {index === source.cited && <b className="lp-passage__number">1</b>}
          {textBlocks(passage).map((block, at) => block.kind === "text" ? (
            block.text.split("\n").map((line, order) => (
              <p key={`${at}-${order}`} className={line.startsWith("Điều ") ? "lp-passage__title" : undefined}>
                {index === source.cited ? <mark style={stroke(order * 2)}>{line}</mark> : line}
              </p>
            ))
          ) : (
            <table key={at}>
              {block.header && <thead><tr style={stroke(0)}>{block.header.map((cell) => <th key={cell} scope="col">{cell}</th>)}</tr></thead>}
              <tbody>
                {block.rows.map((row, order) => <tr key={order} style={stroke(order + 1)}>{row.map((cell, column) => <td key={column}>{cell}</td>)}</tr>)}
              </tbody>
            </table>
          ))}
        </div>
      ))}
      {source.note && <p className="lp-paper__note">{source.note}</p>}
      <p className="lp-paper__folio">{source.page}</p>
    </article>
  );
}
