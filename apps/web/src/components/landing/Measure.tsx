/** A measurement drawn page by page: one small page per question or citation. The sentence below it says the same. */
export function Measure({ total, good }: { total: number; good: number }) {
  return (
    <div className="lp-measure" aria-hidden="true">
      {Array.from({ length: total }, (_, index) => <i key={index} className={index < good ? "is-good" : undefined} />)}
    </div>
  );
}
