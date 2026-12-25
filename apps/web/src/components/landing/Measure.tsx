/** A measurement drawn page by page: one small page per question or citation. */
export function Measure({ total, good, label }: { total: number; good: number; label: string }) {
  return (
    <div className="lp-measure" role="img" aria-label={label}>
      {Array.from({ length: total }, (_, index) => <i key={index} className={index < good ? "is-good" : undefined} />)}
    </div>
  );
}
