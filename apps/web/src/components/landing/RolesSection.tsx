import { Check, Minus } from "lucide-react";
import { Link } from "react-router-dom";
import { LANDING_COPY } from "@/lib/landingCopy";

const copy = LANDING_COPY.roles;

function Can({ yes }: { yes: boolean }) {
  return yes ? <><Check size={22} aria-hidden="true" /><span className="sr-only">Có</span></> : <><Minus size={22} aria-hidden="true" /><span className="sr-only">Không</span></>;
}

export function RolesSection() {
  return (
    <section id="vai-tro" className="lp-sheet lp-sheet--first">
      <div className="lp-wrap">
        <h2>{copy.heading}</h2>
        <table className="lp-roles">
          <thead>
            <tr>
              <td />
              {copy.items.map((role) => <th key={role.title} scope="col">{role.title}</th>)}
            </tr>
          </thead>
          <tbody>
            {copy.rights.map(({ right, admin, member }) => (
              <tr key={right}>
                <th scope="row">{right}</th>
                <td className={admin ? "is-yes" : undefined}><Can yes={admin} /></td>
                <td className={member ? "is-yes" : undefined}><Can yes={member} /></td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td />
              {copy.items.map((role) => <td key={role.title}><Link to={role.link.href} className="lp-btn lp-btn--ink">{role.link.label}</Link></td>)}
            </tr>
          </tfoot>
        </table>
        <div className="lp-roles__notes">{copy.notes.map((note) => <p key={note}>{note}</p>)}</div>
      </div>
    </section>
  );
}
