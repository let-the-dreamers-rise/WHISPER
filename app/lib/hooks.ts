"use client";
import { useEffect, useState } from "react";
import { useReadContract, useReadContracts } from "wagmi";
import { marketsAbi } from "./generated/abi";
import { deployment } from "./config";
import { STATUS, type Market } from "./math";

const addr = deployment?.markets;

export function useNow(every = 1000) {
  const [now, set] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const t = setInterval(() => set(Math.floor(Date.now() / 1000)), every);
    return () => clearInterval(t);
  }, [every]);
  return now;
}

function toMarket(id: bigint, r: readonly unknown[]): Market {
  const [ticker, stock, cutoff, reportBy, settleBy, status, winner, edges, pools, total, feeBps, extensions] = r as any;
  return {
    id, ticker, stock, cutoff: Number(cutoff), reportBy: Number(reportBy), settleBy: Number(settleBy),
    status: STATUS[Number(status)], winner: Number(winner), edges: (edges as number[]).map(Number),
    pools: [...pools], total, feeBps: Number(feeBps), extensions: Number(extensions),
  };
}

export function useMarkets() {
  const count = useReadContract({ address: addr, abi: marketsAbi, functionName: "marketCount", query: { enabled: !!addr, refetchInterval: 8000 } });
  const n = Number(count.data ?? 0n);
  const ids = Array.from({ length: n }, (_, i) => BigInt(i + 1));
  const res = useReadContracts({
    contracts: ids.flatMap((id) => [
      { address: addr!, abi: marketsAbi, functionName: "getMarket", args: [id] } as const,
      { address: addr!, abi: marketsAbi, functionName: "impliedMoveBps", args: [id] } as const,
    ]),
    query: { enabled: !!addr && n > 0, refetchInterval: 8000 },
  });
  const markets = ids
    .map((id, i) => {
      const m = res.data?.[i * 2]?.result as readonly unknown[] | undefined;
      const imp = res.data?.[i * 2 + 1]?.result as bigint | undefined;
      return m ? { ...toMarket(id, m), impliedBps: imp === undefined ? null : Number(imp) } : null;
    })
    .filter(Boolean) as (Market & { impliedBps: number | null })[];
  return { markets, loading: count.isLoading || res.isLoading, deployed: !!addr };
}

export function useMarket(id: bigint, user?: `0x${string}`) {
  const res = useReadContracts({
    contracts: [
      { address: addr!, abi: marketsAbi, functionName: "getMarket", args: [id] },
      { address: addr!, abi: marketsAbi, functionName: "impliedMoveBps", args: [id] },
      { address: addr!, abi: marketsAbi, functionName: "getProposal", args: [id] },
      { address: addr!, abi: marketsAbi, functionName: "disputeWindow" },
      { address: addr!, abi: marketsAbi, functionName: "bond" },
      ...(user
        ? ([
            { address: addr!, abi: marketsAbi, functionName: "positionsOf", args: [id, user] },
            { address: addr!, abi: marketsAbi, functionName: "claimable", args: [id, user] },
          ] as const)
        : []),
    ] as any[],
    query: { enabled: !!addr, refetchInterval: 5000 },
  });
  const d = res.data;
  const raw = d?.[0]?.result as readonly unknown[] | undefined;
  return {
    market: raw && (raw as any)[0] ? toMarket(id, raw) : null,
    impliedBps: d?.[1]?.result === undefined ? null : Number(d[1].result as bigint),
    proposal: d?.[2]?.result as any,
    disputeWindow: Number((d?.[3]?.result as bigint) ?? 0n),
    bond: (d?.[4]?.result as bigint) ?? 0n,
    mine: (d?.[5]?.result as bigint[] | undefined) ?? [],
    claimable: (d?.[6]?.result as bigint | undefined) ?? 0n,
    refetch: res.refetch,
    loading: res.isLoading,
  };
}
