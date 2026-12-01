// Server-side reads (API routes, share images). No wallet code here.
import { createPublicClient, http, type Address } from "viem";
import { baseSepolia, hardhat } from "viem/chains";
import deployments from "./generated/deployments.json";
import { marketsAbi } from "./generated/abi";
import { STATUS, historyOf, bucketLabel } from "./math";

const CHAIN_ID = Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? 84532);
const dep = (deployments as Record<string, { markets: Address }>)[String(CHAIN_ID)];
const client = createPublicClient({
  chain: CHAIN_ID === 31337 ? hardhat : baseSepolia,
  transport: http(CHAIN_ID === 31337 ? "http://127.0.0.1:8545" : process.env.NEXT_PUBLIC_RPC),
});

export type Whisper = {
  id: number; ticker: string; status: string; cutoff: string; impliedMoveBps: number | null;
  historyAvgMoveBps: number | null; historyReports: number; totalUsdc: number;
  buckets: { label: string; lowBps: number | null; highBps: number | null; crowdOdds: number; historyHitRate: number }[];
  result?: { prevClose: number; open: number; moveBps: number; secAccession: string; evidence: string };
};

export async function readWhispers(only?: number): Promise<Whisper[]> {
  if (!dep) return [];
  const n = Number(await client.readContract({ address: dep.markets, abi: marketsAbi, functionName: "marketCount" }));
  const ids = only ? [only] : Array.from({ length: n }, (_, i) => i + 1);
  return Promise.all(
    ids.map(async (id) => {
      const [m, imp, p] = await Promise.all([
        client.readContract({ address: dep.markets, abi: marketsAbi, functionName: "getMarket", args: [BigInt(id)] }) as Promise<any>,
        client.readContract({ address: dep.markets, abi: marketsAbi, functionName: "impliedMoveBps", args: [BigInt(id)] }) as Promise<bigint>,
        client.readContract({ address: dep.markets, abi: marketsAbi, functionName: "getProposal", args: [BigInt(id)] }) as Promise<any>,
      ]);
      const [ticker, , cutoff, , , status, , edgesRaw, pools, total] = m;
      const edges = (edgesRaw as number[]).map(Number);
      const h = historyOf(ticker);
      const hits = new Array(edges.length + 1).fill(0);
      h.reports.forEach((r) => {
        let b = 0;
        while (b < edges.length && r.moveBps >= edges[b]) b++;
        hits[b]++;
      });
      const posted = p.proposer !== "0x0000000000000000000000000000000000000000";
      const w: Whisper = {
        id, ticker, status: STATUS[Number(status)], cutoff: new Date(Number(cutoff) * 1000).toISOString(),
        impliedMoveBps: total > 0n ? Number(imp) : null,
        historyAvgMoveBps: h.avgAbsMoveBps, historyReports: h.reports.length, totalUsdc: Number(total) / 1e6,
        buckets: (pools as bigint[]).map((pool, i) => ({
          label: bucketLabel(edges, i), lowBps: i === 0 ? null : edges[i - 1], highBps: i === edges.length ? null : edges[i],
          crowdOdds: total > 0n ? Number(pool) / Number(total) : 0, historyHitRate: h.reports.length ? hits[i] / h.reports.length : 0,
        })),
      };
      if (posted) {
        const prev = Number(p.prevClose1e8) / 1e8, open = Number(p.open1e8) / 1e8;
        const acc = Buffer.from(String(p.accession).slice(2), "hex").toString("utf8").replace(/\0/g, "");
        w.result = { prevClose: prev, open, moveBps: Math.trunc(((open - prev) * 10_000) / prev), secAccession: acc, evidence: p.evidenceURI };
      }
      return w;
    }),
  );
}
