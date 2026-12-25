import { ChevronDown } from "lucide-react";
import { Link } from "react-router-dom";
import { AUTH_LINKS, LANDING_COPY } from "@/lib/landingCopy";

const copy = LANDING_COPY.faq;

export function FAQSection() {
  return (
    <>
      <section id="cau-hoi-thuong-gap" className="lp-sheet lp-sheet--last">
        <div className="lp-wrap lp-faq">
          <h2>{copy.heading}</h2>
          <div>
            {copy.items.map((item, index) => (
              <details key={item.question} name="faq" open={index === 0}>
                <summary>{item.question}<ChevronDown size={20} aria-hidden="true" /></summary>
                <p>{item.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
      <section className="lp-scene lp-closing" data-scene="logo">
        <div className="lp-wrap">
          <div className="lp-scene__text">
            <h2>{copy.closing}</h2>
            <div className="lp-actions">
              <Link to={AUTH_LINKS.register.href} className="lp-btn lp-btn--solid">{AUTH_LINKS.register.label}</Link>
              <Link to={AUTH_LINKS.invite.href} className="lp-btn lp-btn--line">{AUTH_LINKS.invite.label}</Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
