"""Compare two eval reports: metric, base, new and delta, overall and per tenant.

Usage (from evals/): python compare.py --base A --new B
Prints the comparison and writes it to reports/<B>-vs-<A>.md.
"""

import argparse
import json

from run_eval import METRICS, REPORTS_DIR, _fmt


def _delta(base, new) -> str:
    if base is None or new is None:
        return "n/a"
    if isinstance(base, int) and isinstance(new, int):
        return f"{new - base:+d}"
    return f"{new - base:+.3f}"


def _table(base: dict, new: dict) -> list[str]:
    lines = ["| Metric | Base | New | Delta |", "|---|---|---|---|"]
    for key, name in METRICS:
        if key in base or key in new:
            b, n = base.get(key), new.get(key)
            lines.append(f"| {name} | {_fmt(b)} | {_fmt(n)} | {_delta(b, n)} |")
    return lines


def render_comparison(base: dict, new: dict) -> str:
    base_label = base["config"].get("label", "base")
    new_label = new["config"].get("label", "new")
    leaks = new["summary"]["overall"].get("cross_tenant_leaks", 0)
    lines = [
        f"# Comparison: {new_label} vs {base_label}",
        "",
        f"- Cross-tenant leaks in {new_label}: {leaks}" + (" — LEAK" if leaks else ""),
        "",
        "## Overall",
        "",
        *_table(base["summary"]["overall"], new["summary"]["overall"]),
    ]
    base_tenants = base["summary"]["per_tenant"]
    for tenant, summary in sorted(new["summary"]["per_tenant"].items()):
        lines += [
            "",
            f"## {tenant}",
            "",
            *_table(base_tenants.get(tenant, {}), summary),
        ]
    return "\n".join(lines) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--base", required=True)
    parser.add_argument("--new", required=True)
    args = parser.parse_args()
    base, new = (
        json.loads((REPORTS_DIR / f"{label}.json").read_text(encoding="utf-8"))
        for label in (args.base, args.new)
    )
    text = render_comparison(base, new)
    (REPORTS_DIR / f"{args.new}-vs-{args.base}.md").write_text(text, encoding="utf-8")
    print(text)


if __name__ == "__main__":
    main()
