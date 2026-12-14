import { Link } from "react-router";

import type { Route } from "./+types/labels";

import { currentYear, formatAddress } from "~/lib/address";
import { dbContext } from "~/lib/context";
import {
  AVERY_8163 as G,
  LABELS_PER_SHEET,
  labelSheets,
  startPosition
} from "~/lib/labels";
import { mailingList } from "~/lib/mailing-list.server";

export const meta: Route.MetaFunction = () => [
  { title: "Print labels · Christmas Cards" }
];

export async function loader({ request, context }: Route.LoaderArgs) {
  const year = currentYear();
  const start = startPosition(new URL(request.url).searchParams.get("start"));
  const list = await mailingList(context.get(dbContext), year);
  const labels = list.map((h) => ({
    id: h.id,
    lines: [h.cardName, ...formatAddress(h.address)]
  }));
  return {
    year,
    start,
    count: labels.length,
    sheets: labelSheets(labels, start)
  };
}

const inches = (n: number) => `${n}in`;

/**
 * Print rules for the sheets only. Kept in this page (not styles.css) because
 * @page can't be scoped and would change how every admin page prints.
 */
const PRINT_CSS = `
@page { size: letter; margin: 0; }
@media print {
  html, body { background: #fff; }
  .admin { display: block; height: auto; background: #fff; }
  .admin .sidebar, .labels-controls { display: none !important; }
  .admin-main { margin: 0; border: 0; border-radius: 0; overflow: visible; }
  .label-sheets { padding: 0; gap: 0; background: none; }
  .label-sheet { box-shadow: none; break-after: page; }
  .label-sheet:last-child { break-after: auto; }
  .label { outline: none; }
}
`;

export default function LabelsPage({ loaderData }: Route.ComponentProps) {
  const { year, start, count, sheets } = loaderData;

  return (
    <div className="labels-page">
      <style>{PRINT_CSS}</style>
      <header className="page-header labels-controls">
        <h1>
          Print labels <span className="badge total">{count}</span>
        </h1>
        <p>
          Avery 8163 (2″ × 4″, 10 per sheet) for everyone on the {year} card
          list with a mailing address.{" "}
          {count > 0 &&
            `${sheets.length} sheet${sheets.length === 1 ? "" : "s"}.`}
        </p>
        <div className="toolbar">
          <nav className="start-picker" aria-label="Start at label">
            <span className="small">Start at</span>
            <span className="start-grid">
              {Array.from({ length: LABELS_PER_SHEET }, (_, i) => (
                <Link
                  key={i + 1}
                  to={i ? `?start=${i + 1}` : "?"}
                  preventScrollReset
                  replace
                  aria-label={`Start at label ${i + 1}`}
                  aria-current={start === i + 1 ? "true" : undefined}
                  className={i + 1 < start ? "used" : undefined}
                >
                  {i + 1}
                </Link>
              ))}
            </span>
          </nav>
          <button
            type="button"
            className="small"
            disabled={count === 0}
            onClick={() => window.print()}
          >
            Print
          </button>
          <a
            href="/admin/export.csv"
            download
            className="button small secondary"
          >
            Download CSV
          </a>
        </div>
        <p className="small muted">
          Print at 100% (“Actual size”) with no margins and no headers or
          footers. To reuse a partly used sheet, pick its first free spot (spots
          go across, then down).
        </p>
      </header>

      {count === 0 ? (
        <p className="muted empty">
          Nobody on the {year} list has a mailing address yet.{" "}
          <Link to="/admin?filter=on-list">See the list</Link>
        </p>
      ) : (
        <div className="label-sheets">
          {sheets.map((sheet, s) => (
            <section
              key={s}
              className="label-sheet"
              aria-label={`Sheet ${s + 1}`}
              style={{
                width: "8.5in",
                height: "11in",
                padding: `${inches(G.topMargin)} ${inches(G.sideMargin)}`,
                gridTemplateColumns: `repeat(${G.columns}, ${inches(G.labelWidth)})`,
                gridTemplateRows: `repeat(${G.rows}, ${inches(G.labelHeight)})`,
                columnGap: inches(G.columnGap)
              }}
            >
              {sheet.map((label, i) =>
                label ? (
                  <div key={label.id} className="label">
                    {label.lines.map((line, l) => (
                      <div
                        key={l}
                        className={l === 0 ? "label-name" : undefined}
                      >
                        {line}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div key={`empty-${i}`} className="label empty-label" />
                )
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
