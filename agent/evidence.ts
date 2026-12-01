import { dexPrice, findEarningsFiling, nyDate, priceSources, type DailyBar } from "./sources";

export type SourceQuote = { source: string; url: string; prevClose: number; open: number };

export type Evidence = {
  ticker: string;
  filing: { accession: string; acceptedAt: number; acceptedAtISO: string; url: string; items: string };
  prevCloseDate: string;
  openDate: string;
  prevClose: number; // median across agreeing sources
  open: number;
  moveBps: number;
  quotes: SourceQuote[];
  failedSources: string[];
  agreement: "ok" | "single-source" | "disagree";
  dex?: { price: number; url: string; gapToOpenPct: number };
  generatedAt: string;
};

const TOL = 0.0015; // 0.15%: consolidated vs primary-exchange prints can differ slightly

const nyMinutes = (t: number) => {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(t * 1000));
  return (Number(p.find((x) => x.type === "hour")!.value) % 24) * 60 + Number(p.find((x) => x.type === "minute")!.value);
};

/**
 * Sessions either side of the report.
 * After the close (>= 16:00 ET): prev = that day, next = the following session.
 * Before the open (< 9:30 ET): prev = the previous session, next = that day.
 */
export function sessionsAround(bars: DailyBar[], acceptedAt: number) {
  const day = nyDate(acceptedAt);
  const afterClose = nyMinutes(acceptedAt) >= 16 * 60;
  const prev = [...bars].reverse().find((b) => (afterClose ? b.date <= day : b.date < day));
  const next = bars.find((b) => (afterClose ? b.date > day : b.date >= day));
  return { prev, next };
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

export async function buildEvidence(ticker: string, from: number, to: number): Promise<Evidence | null> {
  const filing = await findEarningsFiling(ticker, from, to);
  if (!filing) return null;
  const { ok, failed } = await priceSources(ticker);

  const quotes: SourceQuote[] = [];
  let prevDate = "";
  let openDate = "";
  for (const s of ok) {
    const { prev, next } = sessionsAround(s.bars, filing.acceptedAt);
    if (!prev || !next) continue; // next session not printed yet in this source
    prevDate ||= prev.date;
    openDate ||= next.date;
    if (prev.date !== prevDate || next.date !== openDate) {
      failed.push(`${s.name}: session dates differ (${prev.date}/${next.date})`);
      continue;
    }
    quotes.push({ source: s.name, url: s.url, prevClose: prev.close, open: next.open });
  }
  if (quotes.length === 0) return null;

  const prevClose = median(quotes.map((q) => q.prevClose));
  const open = median(quotes.map((q) => q.open));
  const close = (a: number, b: number) => Math.abs(a - b) / b <= TOL;
  const agreement =
    quotes.length < 2
      ? "single-source"
      : quotes.every((q) => close(q.prevClose, prevClose) && close(q.open, open))
        ? "ok"
        : "disagree";

  const dx = await dexPrice(ticker).catch(() => null);
  return {
    ticker,
    filing: { ...filing, acceptedAtISO: new Date(filing.acceptedAt * 1000).toISOString() },
    prevCloseDate: prevDate,
    openDate,
    prevClose,
    open,
    moveBps: Math.trunc(((open - prevClose) * 10_000) / prevClose),
    quotes,
    failedSources: failed,
    agreement,
    dex: dx ? { price: dx.value, url: dx.url, gapToOpenPct: ((dx.value - open) / open) * 100 } : undefined,
    generatedAt: new Date().toISOString(),
  };
}

// CLI: npx tsx agent/evidence.ts AVGO 2026-09-01 2026-09-30
if (require.main === module) {
  const [ticker, fromISO, toISO] = process.argv.slice(2);
  buildEvidence(ticker, Math.floor(Date.parse(fromISO) / 1000), Math.floor(Date.parse(toISO) / 1000)).then((e) =>
    console.log(JSON.stringify(e, null, 2)),
  );
}
