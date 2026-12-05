"use client";
import { useState } from "react";
import { useAccount, useConnect, useReadContract } from "wagmi";
import { maxUint256 } from "viem";
import { deployment, usdcAbi } from "@/lib/config";
import { marketsAbi } from "@/lib/generated/abi";
import { bucketLabel, multiple, usdc, type Market } from "@/lib/math";
import { errMsg, run } from "@/lib/tx";

const CHIPS = [5, 10, 25, 50];

export function StakeSheet({ market: m, bucket, preset, onClose, onDone }: {
  market: Market; bucket: number; preset?: number; onClose: () => void; onDone: () => void;
}) {
  const { address } = useAccount();
  const { connect, connectors } = useConnect();
  const [amt, setAmt] = useState(preset ?? 10);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const bal = useReadContract({ address: deployment?.usdc, abi: usdcAbi, functionName: "balanceOf", args: address ? [address] : undefined, query: { enabled: !!address } });
  const drip = useReadContract({ address: deployment?.usdc, abi: usdcAbi, functionName: "lastDrip", args: address ? [address] : undefined, query: { enabled: !!address } });
  const allow = useReadContract({ address: deployment?.usdc, abi: usdcAbi, functionName: "allowance", args: address ? [address, deployment!.markets] : undefined, query: { enabled: !!address } });

  const units = BigInt(Math.round(amt * 1e6));
  const mult = multiple(m, bucket, units);
  // Not enough test USDC? If the 100 tUSDC faucet is ready, it goes into the same one-tap batch.
  const canDrip = drip.data !== undefined && Number(drip.data) + 12 * 3600 <= Date.now() / 1000;
  const needDrip = bal.data !== undefined && bal.data < units;
  const short = needDrip && !(canDrip && bal.data! + 100_000_000n >= units);

  async function go() {
    if (!deployment) return;
    setBusy(true); setMsg(null);
    try {
      const calls = [];
      if (needDrip) calls.push({ address: deployment.usdc, abi: usdcAbi, functionName: "faucet", args: [] });
      if ((allow.data ?? 0n) < units) calls.push({ address: deployment.usdc, abi: usdcAbi, functionName: "approve", args: [deployment.markets, maxUint256] });
      calls.push({ address: deployment.markets, abi: marketsAbi, functionName: "position", args: [m.id, bucket, units] });
      await run(calls as any);
      onDone();
    } catch (e) { setMsg(errMsg(e)); } finally { setBusy(false); }
  }

  return (
    <div className="sheet">
      <div className="inner stack">
        <div className="row between">
          <div>
            <div className="caps">{m.ticker} gaps</div>
            <h2>{bucketLabel(m.edges, bucket)}</h2>
          </div>
          <button className="btn ghost" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="row wrap">
          {CHIPS.map((c) => <button key={c} className={`chip ${amt === c ? "on" : ""}`} onClick={() => setAmt(c)}>{c}</button>)}
          <input className="amt grow" style={{ width: 90, flex: "1 1 90px", fontSize: 15, padding: 8 }} inputMode="decimal" value={amt}
            onChange={(e) => setAmt(Math.max(0, Number(e.target.value.replace(/[^0-9.]/g, "")) || 0))} aria-label="Amount in test USDC" />
        </div>
        <div className="row between small">
          <span className="muted">If it lands here you collect</span>
          <span className="mono" style={{ fontSize: 18, fontWeight: 700 }}>{mult ? (amt * mult).toFixed(2) : "—"} <span className="muted small">tUSDC</span></span>
        </div>
        <div className="tiny muted">Payout moves as others join. Fee {m.feeBps / 100}% comes only out of losing stakes. If nobody picks the right range, everyone is refunded. Gas is on Whisper.</div>
        {msg && <div className="small down">{msg}</div>}
        {!address ? (
          <button className="btn primary block" onClick={() => connect({ connector: connectors[0] })}>Sign in to back it</button>
        ) : (
          <button className="btn primary block" disabled={busy || amt < 0.1 || short} onClick={go}>
            {busy ? "Confirm in wallet…" : short ? `Not enough tUSDC (have ${usdc(bal.data!, 0)})` : needDrip ? `Claim 100 tUSDC and back it with ${amt}` : `Back it with ${amt} tUSDC`}
          </button>
        )}
      </div>
    </div>
  );
}
