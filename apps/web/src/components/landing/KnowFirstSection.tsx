import { Measure } from "@/components/landing/Measure";
import { LANDING_COPY } from "@/lib/landingCopy";

const copy = LANDING_COPY.knowFirst;

/** The fine print, set as a document that Docite has already marked. */
export function KnowFirstSection() {
  return (
    <section id="can-biet" className="lp-sheet">
      <div className="lp-wrap">
        <h2>{copy.heading}</h2>
        <dl className="lp-facts">
          {copy.items.map(({ term, text: [before, marked, after], ...more }) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>
                <p className="lp-print">{before}<mark>{marked}</mark>{after}</p>
                {"measures" in more && (
                  <div className="lp-measures">
                    {more.measures.map((measure) => (
                      <div key={measure.label}>
                        <Measure total={measure.total} good={measure.good} />
                        <p>{measure.label}</p>
                      </div>
                    ))}
                    <p className="lp-measures__note">{more.note}</p>
                  </div>
                )}
                {"link" in more && <a href={more.link.href} className="lp-link">{more.link.label}</a>}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
