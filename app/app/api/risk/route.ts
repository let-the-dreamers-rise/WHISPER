// Earnings-gap risk for lenders. For every stock with an open Whisper market, the gap to plan for
// before its report and the highest loan-to-value that would not have left bad debt overnight.
//   GET /api/risk
// A loan can't be liquidated while the market is shut, so the whole gap lands at once. With a
// liquidation penalty p and a gap g, a position stays solvent through the open when LTV <= (1 - g)(1 - p).
import { readWhispers } from "@/lib/server";
import { historyOf } from "@/lib/math";

export const revalidate = 60;
const PENALTY = 0.05;

export async function GET() {
  try {
    const now = Date.now();
    const data = (await readWhispers())
      .filter((w) => w.status === "Open" && Date.parse(w.cutoff) > now)
      .map((w) => {
        const moves = historyOf(w.ticker).reports.map((r) => Math.abs(r.moveBps)).sort((a, b) => a - b);
        const p90 = moves.length ? moves[Math.min(moves.length - 1, Math.ceil(moves.length * 0.9) - 1)] : 0;
        const worst = moves.at(-1) ?? 0;
        const plan = Math.max(p90, w.impliedMoveBps ?? 0);
        return {
          ticker: w.ticker, marketId: w.id, reportWindowStarts: w.cutoff,
          crowdExpectedGapBps: w.impliedMoveBps, historyAvgGapBps: w.historyAvgMoveBps, historyP90GapBps: p90, historyWorstGapBps: worst,
          planForGapBps: plan,
          maxLtvThroughReport: Math.floor((1 - plan / 10_000) * (1 - PENALTY) * 1000) / 1000,
          maxLtvWorstCase: Math.floor((1 - worst / 10_000) * (1 - PENALTY) * 1000) / 1000,
        };
      });
    return Response.json(
      { source: "Whisper markets on Base", method: "maxLtv = (1 - gap) x (1 - 5% liquidation penalty); gap = larger of the crowd's expected gap and the stock's 90th-percentile past gap", data },
      { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "s-maxage=60, stale-while-revalidate=120" } },
    );
  } catch (e: any) {
    return Response.json({ error: e?.shortMessage ?? "read failed" }, { status: 502 });
  }
}
