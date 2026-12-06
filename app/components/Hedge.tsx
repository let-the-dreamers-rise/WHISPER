"use client";
import { useEffect, useState } from "react";
import { useAccount } from "wagmi";
import { mainnet, REAL_STOCKS } from "@/lib/config";
import { bucketLabel, bucketOf, hedgeMultiple, historyOf, usd, type Market } from "@/lib/math";

const b20 = [
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] },
] as const;

/**
 * Hedge mode: if you hold the real Coinbase tokenized stock on Base mainnet, Whisper sizes a stake
 * that pays back a typical earnings drop. Read-only on mainnet; the stake itself is test USDC.
 */
export function Hedge({ market: m, onPick }: { market: Market; onPick: (bucket: number, amount: number) => void }) {
  const { address } = useAccount();
  const [held, setHeld] = useState<number | null>(null);
  const [manual, setManual] = useState("");
  const [price, setPrice] = useState<number | null>(null);
  const token = REAL_STOCKS[m.ticker];

  useEffect(() => {
    if (!token) return;
    fetch(`https://api.geckoterminal.com/api/v2/networks/base/tokens/${token.toLowerCase()}`)
      .then((r) => r.json())
      .then((d) => { const p = Number(d?.data?.attributes?.price_usd); if (p > 0) setPrice(p); })
      .catch(() => {});
  }, [token]);

  useEffect(() => {
    if (!address || !token) return;
    Promise.all([
      mainnet.readContract({ address: token, abi: b20, functionName: "balanceOf", args: [address] }),
      mainnet.readContract({ address: token, abi: b20, functionName: "decimals" }),
    ]).then(([b, d]) => setHeld(Number(b) / 10 ** Number(d))).catch(() => setHeld(null));
  }, [address, token]);

  const h = historyOf(m.ticker);
  const last = h.reports[0];
  const px = price ?? last?.open ?? 0;
  const shares = manual ? Number(manual) || 0 : held ?? 0;
  const value = shares * px;
  const typical = h.avgAbsMoveBps ?? 0;
  const down = bucketOf(m.edges, -typical);
  const { mult, fromHistory } = hedgeMultiple(m, down);
  const loss = (value * typical) / 10_000;
  const stake = mult > 1 ? loss / (mult - 1) : 0;

  return (
    <div className="card stack" style={{ marginTop: 16 }}>
      <div className="row between">
        <span className="caps">Hedge mode</span>
        <span className="tiny muted">{price ? `${m.ticker}c on Base ${usd(price)}` : ""}</span>
      </div>
      {held && held > 0 && !manual ? (
        <div className="small">
          Your wallet holds <b className="mono">{held.toFixed(4)} {m.ticker}c</b> on Base mainnet ({usd(value, 0)}).
        </div>
      ) : (
        <div className="small muted">Own {m.ticker}? Enter your shares and Whisper sizes a cover for a typical earnings drop.</div>
      )}
      <input className="amt" inputMode="decimal" placeholder={held ? String(held) : "Shares you hold"} value={manual}
        onChange={(e) => setManual(e.target.value.replace(/[^0-9.]/g, ""))} aria-label="Shares held" />
      {shares > 0 && px > 0 && (
        <>
          <div className="small">
            A typical {m.ticker} report moves it {(typical / 100).toFixed(1)}%. On {usd(value, 0)} that is about{" "}
            <b className="down">{usd(loss, 0)}</b> overnight. Backing <b>{bucketLabel(m.edges, down)}</b> with{" "}
            <b className="mono">{stake.toFixed(0)}</b> tUSDC pays roughly that back if it happens{fromHistory ? " (sized at history odds, since few people have staked yet)" : ""}.
          </div>
          <button className="btn block" disabled={stake < 1} onClick={() => onPick(down, Math.max(1, Math.round(stake)))}>
            Cover it with {Math.max(1, Math.round(stake))} tUSDC
          </button>
        </>
      )}
    </div>
  );
}
