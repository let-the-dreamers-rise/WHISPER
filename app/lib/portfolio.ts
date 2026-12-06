"use client";
import { useReadContract, useReadContracts } from "wagmi";
import { marketsAbi } from "./generated/abi";
import { deployment, usdcAbi } from "./config";
import { useMarkets } from "./hooks";
import type { Market } from "./math";

export type Holding = { market: Market & { impliedBps: number | null }; stakes: bigint[]; claimable: bigint; staked: bigint };

/** Everything one wallet has on Whisper: stakes per range in every market, what it can collect now, its tUSDC. */
export function usePortfolio(user?: `0x${string}`) {
  const { markets, loading } = useMarkets();
  const addr = deployment?.markets;
  const res = useReadContracts({
    contracts: user
      ? markets.flatMap((m) => [
          { address: addr!, abi: marketsAbi, functionName: "positionsOf", args: [m.id, user] } as const,
          { address: addr!, abi: marketsAbi, functionName: "claimable", args: [m.id, user] } as const,
        ])
      : [],
    query: { enabled: !!user && !!addr && markets.length > 0, refetchInterval: 8000 },
  });
  const bal = useReadContract({ address: deployment?.usdc, abi: usdcAbi, functionName: "balanceOf", args: user ? [user] : undefined, query: { enabled: !!user && !!deployment, refetchInterval: 8000 } });
  const last = useReadContract({ address: deployment?.usdc, abi: usdcAbi, functionName: "lastDrip", args: user ? [user] : undefined, query: { enabled: !!user && !!deployment } });

  const holdings: Holding[] = markets
    .map((m, i) => {
      const stakes = (res.data?.[i * 2]?.result as bigint[] | undefined) ?? [];
      const claimable = (res.data?.[i * 2 + 1]?.result as bigint | undefined) ?? 0n;
      return { market: m, stakes, claimable, staked: stakes.reduce((a, b) => a + b, 0n) };
    })
    .filter((h) => h.staked > 0n || h.claimable > 0n);

  return {
    holdings,
    markets,
    balance: bal.data as bigint | undefined,
    lastDrip: last.data as bigint | undefined,
    loading: loading || res.isLoading,
    refetch: () => { res.refetch(); bal.refetch(); last.refetch(); },
  };
}
