import { LANDING_COPY } from "@/lib/landingCopy";

const copy = LANDING_COPY.knowFirst;

export function KnowFirstSection() {
  return (
    <section id="can-biet" className="lp-section lp-section--field">
      <div className="lp-wrap">
        <h2>{copy.heading}</h2>
        <dl className="lp-facts">
          {copy.items.map((item) => (
            <div key={item.term}>
              <dt>{item.term}</dt>
              <dd>
                {item.text.map((text) => <p key={text}>{text}</p>)}
                {"link" in item && <a href={item.link.href} className="lp-link">{item.link.label}</a>}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
