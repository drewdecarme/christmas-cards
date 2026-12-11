/**
 * A stand-in for the Smarty US Street API, for end-to-end tests only. The app
 * calls it exactly as it calls Smarty (the e2e environment's SMARTY_URL points
 * here), so tests are predictable and never use real lookups.
 *
 *   node fake-smarty.ts   # listens on port 5198 (FAKE_SMARTY_PORT)
 *
 * What the street line decides:
 * - contains "nowhere"      → no match
 * - contains "smarty down"  → HTTP 500, as if Smarty were down
 * - contains "apartments"   → needs a unit; a unit of "999" is not found
 * - contains "vacant"       → match, but USPS marks it vacant
 * - anything else           → match, upper-cased with a ZIP+4 of 0001
 */
import { createServer } from "node:http";

const port = Number(process.env.FAKE_SMARTY_PORT ?? 5198);

function candidates(q: URLSearchParams) {
  const street = (q.get("street") ?? "").trim();
  const unit = (q.get("secondary") ?? "").trim();
  const s = street.toLowerCase();
  if (s.includes("nowhere")) return [];

  const dpv = s.includes("apartments")
    ? !unit
      ? "D"
      : unit.includes("999")
        ? "S"
        : "Y"
    : "Y";
  return [
    {
      delivery_line_1: street.toUpperCase(),
      delivery_line_2: unit ? unit.toUpperCase() : undefined,
      components: {
        city_name: (q.get("city") ?? "").trim().toUpperCase(),
        state_abbreviation: (q.get("state") ?? "").trim().toUpperCase(),
        zipcode: (q.get("zipcode") ?? "").trim().slice(0, 5),
        plus4_code: "0001"
      },
      analysis: {
        dpv_match_code: dpv,
        dpv_vacant: s.includes("vacant") ? "Y" : "N",
        dpv_no_stat: "N"
      }
    }
  ];
}

createServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${port}`);
  if (url.pathname === "/health") {
    res.writeHead(200).end("ok");
    return;
  }
  if (url.pathname !== "/street-address") {
    res.writeHead(404).end();
    return;
  }
  if (!url.searchParams.get("auth-id") || !url.searchParams.get("auth-token")) {
    res.writeHead(401).end();
    return;
  }
  if (
    (url.searchParams.get("street") ?? "").toLowerCase().includes("smarty down")
  ) {
    res.writeHead(500).end();
    return;
  }
  res
    .writeHead(200, { "Content-Type": "application/json" })
    .end(JSON.stringify(candidates(url.searchParams)));
}).listen(port, () => {
  console.log(`Fake Smarty listening on http://localhost:${port}`);
});
