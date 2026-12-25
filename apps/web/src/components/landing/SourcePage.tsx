import lawUrl from "@/assets/landing/cited-law.webp";
import reportUrl from "@/assets/landing/cited-report.webp";
import { citedPage } from "@/components/landing/citedPage";
import { textBlocks } from "@/lib/reader";
import type { LandingSource } from "@/lib/types";

const PICTURES = { law: lawUrl, report: reportUrl };

const percent = (value: number) => `${value * 100}%`;

/** The picture of the real page, dark but for the passage, with a mark where each shared word stands. */
export function SourcePage({ source, activeRun }: { source: LandingSource; activeRun: number | null }) {
  const { size, place, words } = citedPage(source.book);
  const shared = words.filter((word) => word !== null);
  const top = Math.min(place[1], ...shared.map((word) => word[2])) - 0.008;
  return (
    <article aria-label={`${source.filename}, trang ${source.page}`}>
      <div className="lp-print-page" style={{ aspectRatio: `${size[0]} / ${size[1]}` }} aria-hidden="true">
        <img src={PICTURES[source.book]} width={size[0]} height={size[1]} alt="" />
        <i className="lp-print-page__light" style={{ left: percent(place[0]), top: percent(top), width: percent(place[2] - place[0]), height: percent(place[3] - top) }} />
        {shared.map(([run, x, y, width, height], order) => (
          <i
            key={order}
            className={`lp-print-page__mark ${run === activeRun ? "is-active" : ""}`}
            style={{ left: percent(x - 0.003), top: percent(y), width: percent(width + 0.006), height: percent(height) }}
          />
        ))}
      </div>
      {/* The words of the passage: read aloud everywhere, shown where the picture is too small to read. */}
      <blockquote className="lp-excerpt">
        {textBlocks(source.passages[source.cited]).map((block, at) => block.kind === "text" ? (
          <p key={at}>{block.text}</p>
        ) : (
          <table key={at}>
            {block.header && <thead><tr>{block.header.map((cell) => <th key={cell} scope="col">{cell}</th>)}</tr></thead>}
            <tbody>{block.rows.map((row, order) => <tr key={order}>{row.map((cell, column) => <td key={column}>{cell}</td>)}</tr>)}</tbody>
          </table>
        ))}
        {source.note && <p>{source.note}</p>}
      </blockquote>
    </article>
  );
}
