import { Link } from "react-router-dom";
import { DociteLogo } from "@/components/DociteLogo";
import { AUTH_LINKS, LANDING_COPY, SECTION_LINKS, SOURCE_CODE_URL } from "@/lib/landingCopy";

export function Footer() {
  return (
    <footer className="lp-footer">
      <div className="lp-wrap">
        <div>
          <div className="lp-logo"><DociteLogo theme="dark" /></div>
          <p>{LANDING_COPY.footer}</p>
        </div>
        <nav aria-label="Liên kết chân trang">
          <ul>
            {SECTION_LINKS.map(({ label, id }) => <li key={id}><a href={`#${id}`}>{label}</a></li>)}
          </ul>
          <ul>
            {Object.values(AUTH_LINKS).map(({ label, href }) => <li key={href}><Link to={href}>{label}</Link></li>)}
            <li><a href={SOURCE_CODE_URL}>GitHub</a></li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
