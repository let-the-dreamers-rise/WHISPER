import history from "./generated/history.json";

export const STATUS = ["None", "Open", "Proposed", "Disputed", "Resolved", "Refunding"] as const;
export type Status = (typeof STATUS)[number];

export type Market = {
  id: bigint; ticker: string; stock: `0x${string}`; cutoff: number; reportBy: number; settleBy: number;
  status: Status; winner: number; edges: number[]; pools: bigint[]; total: bigint; feeBps: number; extensions: number;
};

export const pct = (bps: number, d = 1) => `${bps > 0 ? "+" : bps < 0 ? "−" : ""}${Math.abs(bps / 100).toFixed(d)}%`;
export const usd = (x: number, d = 2) => `$${x.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
export const usdc = (x: bigint, d = 2) =>
  (Number(x) / 1e6).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

/** Plain-English label for bucket i of a market with these edges (bps). */
export function bucketLabel(edges: number[], i: number) {
  const p = (b: number) => `${Math.abs(b / 100).toFixed(0)}%`;
  if (i === 0) return edges[0] <= 0 ? `Falls more than ${p(edges[0])}` : `Below ${pct(edges[0], 0)}`;
  if (i === edges.length) return edges[i - 1] >= 0 ? `Rises more than ${p(edges[i - 1])}` : `Above ${pct(edges[i - 1], 0)}`;
  const lo = edges[i - 1], hi = edges[i];
  if (hi <= 0) return `Falls ${p(hi)} to ${p(lo)}`;
  if (lo >= 0) return `Rises ${p(lo)} to ${p(hi)}`;
  return `Between ${pct(lo, 0)} and ${pct(hi, 0)}`;
}

/** Bucket a move falls in; an exact edge belongs to the upper bucket (same rule as the contract). */
export const bucketOf = (edges: number[], mv: number) => {
  let b = 0;
  while (b < edges.length && mv >= edges[b]) b++;
  return b;
};

export type Report = { accession: string; reportedAt: string; prevClose: number; open: number; moveBps: number };
export const historyOf = (t: string) =>
  ((history as any).data[t] ?? { reports: [], avgAbsMoveBps: null }) as { reports: Report[]; avgAbsMoveBps: number | null };

/** Share of past reports that landed in each bucket. */
export function historyHitRate(t: string, edges: number[]) {
  const r = historyOf(t).reports;
  const n = new Array(edges.length + 1).fill(0);
  r.forEach((x) => n[bucketOf(edges, x.moveBps)]++);
  return n.map((k) => (r.length ? k / r.length : 0));
}

/** What 1 USDC returns if this bucket wins, at current pools (fee only on the losing side). */
export function multiple(m: Pick<Market, "pools" | "total" | "feeBps">, i: number, add = 0n) {
  const pool = m.pools[i] + add;
  if (pool === 0n) return null;
  const total = m.total + add;
  const losing = total - pool;
  const payout = Number(pool) + (Number(losing) * (10_000 - m.feeBps)) / 10_000;
  return payout / Number(pool);
}

export const fmtTime = (t: number) =>
  new Date(t * 1000).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export function countdown(t: number, now: number) {
  const total = Math.max(0, t - now);
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m ${s}s`;
}

/**
 * Payout multiple used to size a hedge. With money already in the market it is the live multiple;
 * in a thin market (first in pays back only the stake) it falls back to the fair multiple implied by
 * how often past reports landed in that range, after the fee. `fromHistory` says which one was used.
 */
export function hedgeMultiple(m: Pick<Market, "pools" | "total" | "feeBps" | "edges" | "ticker">, i: number, add = 1_000_000n) {
  const live = multiple(m, i, add) ?? 0;
  if (live > 1.05) return { mult: live, fromHistory: false };
  const hit = historyHitRate(m.ticker, m.edges)[i] ?? 0;
  const fair = hit > 0 ? Math.min(12, (1 - m.feeBps / 10_000) / hit) : 0;
  return { mult: fair, fromHistory: true };
}
