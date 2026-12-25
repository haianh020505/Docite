import { Check } from "lucide-react";
import { Link } from "react-router-dom";
import { LANDING_COPY } from "@/lib/landingCopy";

const copy = LANDING_COPY.roles;

export function RolesSection() {
  return (
    <section id="vai-tro" className="lp-section">
      <div className="lp-wrap">
        <h2>{copy.heading}</h2>
        <div className="lp-roles">
          {copy.items.map((role) => (
            <article key={role.title}>
              <h3>{role.title}</h3>
              <ul>{role.can.map((item) => <li key={item}><Check size={20} aria-hidden="true" />{item}</li>)}</ul>
              <Link to={role.link.href} className="lp-btn lp-btn--line">{role.link.label}</Link>
            </article>
          ))}
        </div>
        <div className="lp-roles__notes">{copy.notes.map((note) => <p key={note}>{note}</p>)}</div>
      </div>
    </section>
  );
}
