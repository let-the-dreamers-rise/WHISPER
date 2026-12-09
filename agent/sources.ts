// Evidence sources for settling an earnings-gap market.
// Every function returns the raw value plus the exact URL it came from (API keys
// stripped), so the evidence posted onchain can be re-checked by anyone.

// SEC fair-access policy asks automated clients to identify themselves with a contact.
// Set SEC_USER_AGENT="<your project> <your email>" when running the settler.
const SEC_UA = process.env.SEC_USER_AGENT ?? "Whisper settler contact@example.org";
const UA = "whisper-settler/0.1 (+https://github.com/let-the-dreamers-rise/whisper)";

export const ISSUERS: Record<string, { cik: number; b20: `0x${string}` }> = {
  AVGO: { cik: 1730168, b20: "0xB200000000000000000000Fc737aeA6196aB5a4c" },
  ORCL: { cik: 1341439, b20: "0xb200000000000000000000347AFbA223D7B6b63C" },
  ADBE: { cik: 796343, b20: "0xB20000000000000000000034533Ed3961f222Cd4" },
  CRM: { cik: 1108524, b20: "0xB2000000000000000000006432a3a7991e718DBB" },
  MRVL: { cik: 1835632, b20: "0xB200000000000000000000eC3c4c7395Cc609813" },
  NVDA: { cik: 1045810, b20: "0xb20000000000000000000078ee7ce2fE4908108C" },
  MU: { cik: 723125, b20: "0xb200000000000000000000Fd2f87532B90095211" },
  NKE: { cik: 320187, b20: "0xB20000000000000000000071F6c75C5892b09Beb" },
  LULU: { cik: 1397187, b20: "0xB200000000000000000000989dc22D3656717734" },
  CHWY: { cik: 1766502, b20: "0xb200000000000000000000A5E12a1842DfcDb118" },
  PL: { cik: 1836833, b20: "0xb200000000000000000000cb6b2f4e33f0471556" },
  PLAY: { cik: 1525769, b20: "0xb20000000000000000000087d144f2c70cd1a5f6" },
};

export type Filing = { accession: string; acceptedAt: number; url: string; items: string };
export type DailyBar = { date: string; open: number; close: number };
export type PriceSource = { name: string; url: string; bars: DailyBar[] };

async function getJson(url: string, ua = UA): Promise<any> {
  let last: unknown;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": ua, Accept: "application/json" } });
      if (r.ok) return await r.json();
      last = new Error(`${r.status} ${redact(url)}`);
      if (r.status === 404 || r.status === 403) break;
    } catch (e) {
      last = e;
    }
    await new Promise((s) => setTimeout(s, 800 * (i + 1)));
  }
  throw last;
}

const redact = (u: string) => u.replace(/(apikey|apiKey|token)=[^&]+/g, "$1=REDACTED");

/** The earnings 8-K (Item 2.02, "Results of Operations") accepted by SEC EDGAR inside [from, to]. */
export async function findEarningsFiling(ticker: string, from: number, to: number): Promise<Filing | null> {
  const { cik } = ISSUERS[ticker];
  const d = await getJson(`https://data.sec.gov/submissions/CIK${String(cik).padStart(10, "0")}.json`, SEC_UA);
  const r = d.filings.recent;
  for (let i = 0; i < r.form.length; i++) {
    if (r.form[i] !== "8-K" || !String(r.items[i]).split(",").includes("2.02")) continue;
    const acceptedAt = Math.floor(Date.parse(r.acceptanceDateTime[i]) / 1000);
    if (acceptedAt < from || acceptedAt > to) continue;
    const acc = r.accessionNumber[i] as string;
    return {
      accession: acc,
      acceptedAt,
      items: r.items[i],
      url: `https://www.sec.gov/Archives/edgar/data/${cik}/${acc.replaceAll("-", "")}/`,
    };
  }
  return null;
}

const nyFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });
/** New York calendar date (YYYY-MM-DD) of a unix timestamp. */
export const nyDate = (t: number) => nyFmt.format(new Date(t * 1000));

/** Yahoo Finance chart API, daily bars (no key). */
async function yahoo(ticker: string): Promise<PriceSource> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${ticker}?interval=1d&range=6mo`;
  const res = (await getJson(url)).chart.result[0];
  const q = res.indicators.quote[0];
  const bars: DailyBar[] = res.timestamp
    .map((t: number, i: number) => ({ date: nyDate(t), open: q.open[i], close: q.close[i] }))
    .filter((b: DailyBar) => b.open != null && b.close != null);
  return { name: "Yahoo Finance", url, bars };
}

/** Nasdaq's own historical quotes (no key): the listing venue's official open and close. */
async function nasdaq(ticker: string): Promise<PriceSource> {
  const from = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
  const url = `https://api.nasdaq.com/api/quote/${ticker}/historical?assetclass=stocks&fromdate=${from}&limit=120`;
  // Nasdaq drops connections for user agents that contain a URL, so use the short name.
  const rows = (await getJson(url, "whisper-settler/0.1"))?.data?.tradesTable?.rows;
  if (!Array.isArray(rows)) throw new Error("nasdaq: no rows");
  const num = (x: string) => Number(String(x).replace(/[$,]/g, ""));
  const bars: DailyBar[] = rows
    .map((r: any) => {
      const [m, d, y] = String(r.date).split("/");
      return { date: `${y}-${m}-${d}`, open: num(r.open), close: num(r.close) };
    })
    .filter((b: DailyBar) => b.open > 0 && b.close > 0)
    .sort((a: DailyBar, b: DailyBar) => a.date.localeCompare(b.date));
  return { name: "Nasdaq", url, bars };
}

/** Alpha Vantage TIME_SERIES_DAILY (free key: ALPHAVANTAGE_KEY). */
async function alphaVantage(ticker: string): Promise<PriceSource> {
  const key = process.env.ALPHAVANTAGE_KEY;
  if (!key) throw new Error("no ALPHAVANTAGE_KEY");
  const url = `https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&symbol=${ticker}&apikey=${key}`;
  const s = (await getJson(url))["Time Series (Daily)"];
  if (!s) throw new Error("alphavantage: no series");
  const bars = Object.entries(s)
    .map(([date, v]: [string, any]) => ({ date, open: Number(v["1. open"]), close: Number(v["4. close"]) }))
    .sort((a, b) => a.date.localeCompare(b.date));
  return { name: "Alpha Vantage", url: redact(url), bars };
}

/** Twelve Data time_series 1day (free key: TWELVEDATA_KEY). */
async function twelveData(ticker: string): Promise<PriceSource> {
  const key = process.env.TWELVEDATA_KEY;
  if (!key) throw new Error("no TWELVEDATA_KEY");
  const url = `https://api.twelvedata.com/time_series?symbol=${ticker}&interval=1day&outputsize=60&apikey=${key}`;
  const d = await getJson(url);
  if (!d.values) throw new Error(`twelvedata: ${d.message ?? "no values"}`);
  const bars = d.values
    .map((v: any) => ({ date: v.datetime, open: Number(v.open), close: Number(v.close) }))
    .sort((a: DailyBar, b: DailyBar) => a.date.localeCompare(b.date));
  return { name: "Twelve Data", url: redact(url), bars };
}

/** All configured price sources that answered. Evidence needs at least two that agree. */
export async function priceSources(ticker: string): Promise<{ ok: PriceSource[]; failed: string[] }> {
  const names = ["Yahoo Finance", "Nasdaq", "Alpha Vantage", "Twelve Data"];
  const settled = await Promise.allSettled([yahoo(ticker), nasdaq(ticker), alphaVantage(ticker), twelveData(ticker)]);
  const ok: PriceSource[] = [];
  const failed: string[] = [];
  settled.forEach((r, i) => {
    if (r.status === "fulfilled") ok.push(r.value);
    else failed.push(`${names[i]}: ${(r.reason as Error)?.message ?? r.reason}`);
  });
  return { ok, failed };
}

/** Live DEX price of the Coinbase tokenized stock on Base mainnet (sanity bound only). */
export async function dexPrice(ticker: string): Promise<{ value: number; url: string } | null> {
  const url = `https://api.geckoterminal.com/api/v2/networks/base/tokens/${ISSUERS[ticker].b20.toLowerCase()}`;
  const d = await getJson(url);
  const p = Number(d?.data?.attributes?.price_usd);
  return Number.isFinite(p) && p > 0 ? { value: p, url } : null;
}
