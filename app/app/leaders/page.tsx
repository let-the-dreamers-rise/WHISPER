"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAccount } from "wagmi";
import { APP_CSS, scanAddr } from "@/lib/ui";
import { PageHead } from "@/components/MarketCard";

type Leader = { wallet: string; staked: number; calls: number; markets: number; collected: number };
type Board = { leaders: Leader[]; wallets: number; staked: number; positions: number };

/** Everyone calling earnings gaps on Whisper, rebuilt from the contract's Positioned and Claimed events. */
export default function LeadersPage() {
  const { address } = useAccount();
  const [b, setB] = useState<Board | null>(null);
  const [err, setErr] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const load = () => fetch("/api/leaders").then((r) => r.json()).then((j) => (j.leaders ? setB(j) : setErr(true))).catch(() => setErr(true));
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, []);
  const me = address?.toLowerCase();
  const invite = typeof window !== "undefined" ? `${window.location.origin}/markets` : "https://whisper-markets.vercel.app/markets";
  const tweet = `I'm calling earnings gaps on @base with Whisper. Pick how far a stock jumps overnight; it settles from the SEC filing and the official open. Free test USDC, no gas: ${invite}`;

  return (
    <div className="page">
      <style>{APP_CSS}</style>
      <PageHead kicker="Leaderboard" title="Who calls the gap">
        Every wallet that has backed a range, read straight from the contract&apos;s events. Updated every minute.
      </PageHead>
      <div className="stats">
        <div className="card stat"><div className="caps">Callers</div><div className="v">{b ? b.wallets : "…"}</div><div className="tiny muted">wallets</div></div>
        <div className="card stat"><div className="caps">Calls</div><div className="v">{b ? b.positions : "…"}</div><div className="tiny muted">positions</div></div>
        <div className="card stat"><div className="caps">Backing</div><div className="v">{b ? Math.round(b.staked).toLocaleString() : "…"}</div><div className="tiny muted">tUSDC</div></div>
        <div className="card stat"><div className="caps">Bring a friend</div>
          <div className="row" style={{ gap: 6, marginTop: 8 }}>
            <a className="btn primary small" target="_blank" rel="noreferrer" href={`https://x.com/intent/post?text=${encodeURIComponent(tweet)}`}>Post</a>
            <a className="btn small" target="_blank" rel="noreferrer" href={`https://warpcast.com/~/compose?text=${encodeURIComponent(tweet)}`}>Cast</a>
            <button className="btn small ghost" onClick={() => navigator.clipboard?.writeText(invite).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}>{copied ? "✓" : "Link"}</button>
          </div>
        </div>
      </div>
      {err && <div className="card small down">Couldn&apos;t read the leaderboard right now.</div>}
      {b && b.leaders.length === 0 && (
        <div className="card empty"><h3>Be the first caller</h3><p className="muted small" style={{ maxWidth: 420, margin: "0 auto 18px" }}>Sign in with a passkey, take 100 free test USDC and back a range. Whisper pays the gas.</p><Link className="btn primary" href="/markets">Make a call</Link></div>
      )}
      {b && b.leaders.length > 0 && (
        <div className="card" style={{ padding: "16px 10px", overflowX: "auto" }}>
          <table className="tbl">
            <thead><tr><th>#</th><th>Wallet</th><th className="num">Calls</th><th className="num hide-sm">Markets</th><th className="num">Staked</th><th className="num hide-sm">Collected</th></tr></thead>
            <tbody>
              {b.leaders.slice(0, 100).map((l, i) => (
                <tr key={l.wallet} style={l.wallet.toLowerCase() === me ? { background: "var(--panel-2)" } : undefined}>
                  <td className="mono">{i + 1}</td>
                  <td><a className="mono small" href={scanAddr(l.wallet)} target="_blank" rel="noreferrer">{l.wallet.slice(0, 6)}…{l.wallet.slice(-4)}</a>{l.wallet.toLowerCase() === me && <span className="pill ok" style={{ marginLeft: 8 }}>you</span>}</td>
                  <td className="num">{l.calls}</td>
                  <td className="num hide-sm">{l.markets}</td>
                  <td className="num">{l.staked.toFixed(0)}</td>
                  <td className="num hide-sm">{l.collected ? l.collected.toFixed(2) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="foot" style={{ maxWidth: 720 }}>Test USDC on Base Sepolia, no real value. The deployer&apos;s own test positions are left out. Not available to US persons.</p>
    </div>
  );
}
