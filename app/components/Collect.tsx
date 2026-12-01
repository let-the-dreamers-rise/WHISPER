"use client";
import { useState } from "react";
import { useAccount, useReadContract } from "wagmi";
import { deployment } from "@/lib/config";
import { marketsAbi } from "@/lib/generated/abi";
import { usdc, type Market } from "@/lib/math";
import { errMsg, run } from "@/lib/tx";

const erc20 = [
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] },
] as const;

export function Collect({ market: m, claimable, proposal: p, onDone }: { market: Market; claimable: bigint; proposal: any; onDone: () => void }) {
  const { address } = useAccount();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const held = useReadContract({
    address: m.stock, abi: erc20, functionName: "balanceOf", args: address ? [address] : undefined,
    query: { enabled: !!address, refetchInterval: 8000 },
  });
  if (!address || !deployment) return null;

  const open = p ? Number(p.open1e8) / 1e8 : 0;
  const shares = open ? Number(claimable) / 1e6 / open : 0;
  const stockHeld = held.data ? Number(held.data) / 1e8 : 0;

  const go = async (fn: "claim" | "claimInStock") => {
    setBusy(fn);
    setErr(null);
    try {
      await run([{ address: deployment!.markets, abi: marketsAbi, functionName: fn, args: [m.id] }]);
      onDone();
      held.refetch();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(null);
    }
  };

  if (claimable === 0n && stockHeld === 0) return null;
  return (
    <div className="card stack" style={{ marginTop: 16, borderColor: claimable > 0n ? "var(--up)" : undefined }}>
      {claimable > 0n && (
        <>
          <div>
            <div className="caps">{m.status === "Refunding" ? "Your refund" : "You called it"}</div>
            <div className="mono" style={{ fontSize: 28, fontWeight: 700 }}>
              {usdc(claimable)} <span className="muted small">tUSDC</span>
            </div>
          </div>
          <button className="btn primary block" disabled={!!busy} onClick={() => go("claim")}>
            {busy === "claim" ? "Confirm in wallet…" : "Collect in USDC"}
          </button>
          {m.status === "Resolved" && open > 0 && (
            <>
              <button className="btn block" disabled={!!busy} onClick={() => go("claimInStock")}>
                {busy === "claimInStock" ? "Confirm in wallet…" : `Take it as ${shares.toFixed(4)} ${m.ticker} at the open ($${open.toFixed(2)})`}
              </button>
              <div className="tiny muted">
                Turn a winning call into the stock at the price it actually opened at. On testnet this is a mirror token; on Base
                mainnet it routes to Coinbase&apos;s tokenized {m.ticker}.
              </div>
            </>
          )}
        </>
      )}
      {stockHeld > 0 && (
        <div className="small">
          You hold <b className="mono">{stockHeld.toFixed(4)} {m.ticker}w</b> from Whisper payouts.
        </div>
      )}
      {err && <div className="small down">{err}</div>}
    </div>
  );
}
