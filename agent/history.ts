// Builds the earnings-gap history shown next to each market:
// every earnings 8-K in the last ~5 years (SEC EDGAR) matched to the official
// close before it and the open after it (Yahoo daily bars).
import { writeFileSync } from "node:fs";
import { ISSUERS, nyDate } from "./sources";
import { sessionsAround } from "./evidence";

const SEC_UA = process.env.SEC_USER_AGENT ?? "Whisper settler contact@example.org";
const UA = "whisper-settler/0.1 (+https://github.com/let-the-dreamers-rise/whisper)";

async function j(url: string, ua: string) {
  const r = await fetch(url, { headers: { "User-Agent": ua, Accept: "application/json" } });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
}

export async function history(ticker: string) {
  const { cik } = ISSUERS[ticker];
  const sub = await j(`https://data.sec.gov/submissions/CIK${String(cik).padStart(10, "0")}.json`, SEC_UA);
  const r = sub.filings.recent;
  const filings: { accession: string; acceptedAt: number }[] = [];
  for (let i = 0; i < r.form.length; i++) {
    if (r.form[i] === "8-K" && String(r.items[i]).split(",").includes("2.02")) {
      filings.push({ accession: r.accessionNumber[i], acceptedAt: Math.floor(Date.parse(r.acceptanceDateTime[i]) / 1000) });
    }
  }
  const chart = (await j(`https://query1.finance.yahoo.com/v8/finance/chart/${ticker}?interval=1d&range=5y`, UA)).chart
    .result[0];
  const q = chart.indicators.quote[0];
  const bars = chart.timestamp
    .map((t: number, i: number) => ({ date: nyDate(t), open: q.open[i], close: q.close[i] }))
    .filter((b: any) => b.open != null && b.close != null);

  const rows = filings
    .map((f) => {
      const { prev, next } = sessionsAround(bars, f.acceptedAt);
      if (!prev || !next) return null;
      return {
        accession: f.accession,
        reportedAt: new Date(f.acceptedAt * 1000).toISOString(),
        prevClose: +prev.close.toFixed(2),
        open: +next.open.toFixed(2),
        moveBps: Math.trunc(((next.open - prev.close) * 10_000) / prev.close),
      };
    })
    .filter(Boolean) as { moveBps: number }[];
  const abs = rows.map((x) => Math.abs(x.moveBps));
  return {
    ticker,
    reports: rows,
    avgAbsMoveBps: abs.length ? Math.round(abs.reduce((a, b) => a + b, 0) / abs.length) : null,
    source: { filings: `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${cik}&type=8-K`, prices: "Yahoo Finance daily bars" },
  };
}

if (require.main === module) {
  (async () => {
    const out: Record<string, unknown> = {};
    for (const t of process.argv.slice(2)) {
      out[t] = await history(t);
      const h = out[t] as any;
      console.error(t, h.reports.length, "reports, avg |gap|", h.avgAbsMoveBps, "bps");
    }
    writeFileSync(process.env.OUT ?? "history.json", JSON.stringify({ generatedAt: new Date().toISOString(), data: out }, null, 1));
  })();
}
