import { ChevronDown } from "lucide-react";
import { Link } from "react-router-dom";
import { AUTH_LINKS, LANDING_COPY } from "@/lib/landingCopy";

const copy = LANDING_COPY.faq;

export function FAQSection() {
  return (
    <>
      <section id="cau-hoi-thuong-gap" className="lp-section">
        <div className="lp-wrap">
          <h2>{copy.heading}</h2>
          <div className="lp-faq">
            {copy.items.map((item, index) => (
              <details key={item.question} name="faq" open={index === 0}>
                <summary>{item.question}<ChevronDown size={20} aria-hidden="true" /></summary>
                <p>{item.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
      <section className="lp-closing">
        <div className="lp-wrap">
          <h2>{copy.closing}</h2>
          <div className="lp-actions">
            <Link to={AUTH_LINKS.register.href} className="lp-btn lp-btn--white">{AUTH_LINKS.register.label}</Link>
            <Link to={AUTH_LINKS.invite.href} className="lp-btn lp-btn--outline">{AUTH_LINKS.invite.label}</Link>
          </div>
        </div>
      </section>
    </>
  );
}
