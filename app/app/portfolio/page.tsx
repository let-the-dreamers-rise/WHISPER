"use client";
import Link from "next/link";
import { useState } from "react";
import { useAccount, useConnect } from "wagmi";
import { COMPANY, deployment, usdcAbi } from "@/lib/config";
import { marketsAbi } from "@/lib/generated/abi";
import { usePortfolio } from "@/lib/portfolio";
import { useNow } from "@/lib/hooks";
import { bucketLabel, multiple, usdc } from "@/lib/math";
import { errMsg, run } from "@/lib/tx";
import { APP_CSS } from "@/lib/ui";
import { PageHead, StatusPill } from "@/components/MarketCard";

export default function PortfolioPage() {
  const { address } = useAccount();
  const { connect, connectors, isPending } = useConnect();
  const p = usePortfolio(address);
  const now = useNow();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  if (!address) {
    return (
      <div className="page">
        <style>{APP_CSS}</style>
        <PageHead kicker="Portfolio" title="Your calls, in one place" />
        <div className="card empty">
          <h3>Sign in to see your positions</h3>
          <p className="muted small" style={{ maxWidth: 420, margin: "0 auto 18px" }}>
            A Coinbase Smart Wallet takes a passkey, no extension and no ETH. Whisper pays the gas and gives you 100 test USDC to start.
          </p>
          <button className="btn primary" disabled={isPending} onClick={() => connect({ connector: connectors[0] })}>{isPending ? "Opening…" : "Sign in"}</button>
        </div>
      </div>
    );
  }

  const open = p.holdings.filter((h) => h.market.status === "Open" || h.market.status === "Proposed" || h.market.status === "Disputed");
  const done = p.holdings.filter((h) => h.market.status === "Resolved" || h.market.status === "Refunding");
  const atStake = open.reduce((a, h) => a + h.staked, 0n);
  const toCollect = p.holdings.reduce((a, h) => a + h.claimable, 0n);
  const canDrip = p.lastDrip !== undefined && now >= Number(p.lastDrip) + 12 * 3600;
  const nextDrip = p.lastDrip !== undefined ? Number(p.lastDrip) + 12 * 3600 : 0;

  const act = async (key: string, calls: any[], ok: string) => {
    setBusy(key); setMsg(null);
    try { await run(calls); setMsg({ ok: true, t: ok }); p.refetch(); } catch (e) { setMsg({ ok: false, t: errMsg(e) }); } finally { setBusy(null); }
  };
  const collectAll = () =>
    act("all", p.holdings.filter((h) => h.claimable > 0n).map((h) => ({ address: deployment!.markets, abi: marketsAbi, functionName: "claim", args: [h.market.id] })), `Collected ${usdc(toCollect)} tUSDC`);

  return (
    <div className="page">
      <style>{APP_CSS}</style>
      <PageHead kicker="Portfolio" title="Your calls, in one place">
        Every range you backed, what it pays if it lands, and anything you can collect now. Gas is on Whisper.
      </PageHead>

      <div className="stats">
        <div className="card stat"><div className="caps">Wallet</div><div className="v">{p.balance !== undefined ? usdc(p.balance, 0) : "…"}</div><div className="tiny muted">tUSDC</div></div>
        <div className="card stat"><div className="caps">At stake</div><div className="v">{usdc(atStake, 0)}</div><div className="tiny muted">in {open.length} live market{open.length === 1 ? "" : "s"}</div></div>
        <div className="card stat" style={{ borderColor: toCollect > 0n ? "var(--up)" : undefined }}><div className="caps">Ready to collect</div><div className="v up">{usdc(toCollect)}</div><div className="tiny muted">tUSDC</div></div>
        <div className="card stat"><div className="caps">Free test USDC</div>
          {canDrip ? (
            <button className="btn primary block" style={{ marginTop: 8 }} disabled={!!busy}
              onClick={() => act("drip", [{ address: deployment!.usdc, abi: usdcAbi, functionName: "faucet", args: [] }], "100 tUSDC added")}>
              {busy === "drip" ? "Confirm…" : "Claim 100 tUSDC"}
            </button>
          ) : (
            <><div className="v" style={{ fontSize: 18 }}>{p.lastDrip === undefined ? "…" : `in ${Math.max(0, Math.ceil((nextDrip - now) / 3600))}h`}</div><div className="tiny muted">next 100 tUSDC</div></>
          )}
        </div>
      </div>

      {msg && <div className={`card small ${msg.ok ? "up" : "down"}`} style={{ marginBottom: 16 }}>{msg.t}</div>}

      {toCollect > 0n && (
        <div className="card row between wrap" style={{ marginBottom: 18, borderColor: "var(--up)" }}>
          <div><div className="caps">You have winnings or refunds waiting</div><div className="small muted">Collect every market at once, in one signature.</div></div>
          <button className="btn primary" disabled={!!busy} onClick={collectAll}>{busy === "all" ? "Confirm in wallet…" : `Collect ${usdc(toCollect)} tUSDC`}</button>
        </div>
      )}

      {p.loading && <div className="card muted small">Reading your positions from Base…</div>}
      {!p.loading && p.holdings.length === 0 && (
        <div className="card empty">
          <h3>No calls yet</h3>
          <p className="muted small" style={{ maxWidth: 420, margin: "0 auto 18px" }}>Pick a report, choose where you think the stock gaps, and back it. Or let Whisper size a hedge for stock you already hold.</p>
          <div className="row" style={{ justifyContent: "center" }}><Link className="btn primary" href="/markets">Browse markets</Link><Link className="btn" href="/hedge">Hedge my stocks</Link></div>
        </div>
      )}

      {open.length > 0 && <Section title="Live" rows={open} now={now} busy={busy} act={act} />}
      {done.length > 0 && <Section title="Settled" rows={done} now={now} busy={busy} act={act} />}
    </div>
  );
}

function Section({ title, rows, now, busy, act }: { title: string; rows: ReturnType<typeof usePortfolio>["holdings"]; now: number; busy: string | null; act: (k: string, c: any[], ok: string) => void }) {
  return (
    <div className="sec2" style={{ marginTop: 28 }}>
      <h2>{title}</h2>
      <div className="card" style={{ padding: "16px 10px", overflowX: "auto" }}>
        <table className="tbl">
          <thead><tr><th>Market</th><th>Your range</th><th className="num">Staked</th><th className="num hide-sm">{title === "Live" ? "Pays if it lands" : "Result"}</th><th></th></tr></thead>
          <tbody>
            {rows.flatMap((h) =>
              h.stakes.map((s, i) => {
                if (s === 0n) return null;
                const m = h.market;
                const won = m.status === "Resolved" && m.winner === i;
                const mult = multiple(m, i);
                const first = h.stakes.findIndex((x) => x > 0n) === i;
                return (
                  <tr key={`${m.id}-${i}`}>
                    <td><Link href={`/m/${m.id}`} style={{ textDecoration: "none" }}><span className="ticker">{m.ticker}</span> <span className="hide-sm">{COMPANY[m.ticker]}</span></Link><div style={{ marginTop: 6 }}><StatusPill m={m} now={now} /></div></td>
                    <td>{bucketLabel(m.edges, i)}</td>
                    <td className="num">{usdc(s)}</td>
                    <td className="num hide-sm">
                      {title === "Live" ? (mult ? `${(Number(s) / 1e6 * mult).toFixed(2)} (×${mult.toFixed(2)})` : "—")
                        : m.status === "Refunding" ? <span className="muted">refunded</span> : won ? <span className="up">won</span> : <span className="muted">missed</span>}
                    </td>
                    <td className="num">
                      {first && h.claimable > 0n && (
                        <button className="btn small" disabled={!!busy}
                          onClick={() => act(`c${m.id}`, [{ address: deployment!.markets, abi: marketsAbi, functionName: "claim", args: [m.id] }], `Collected ${usdc(h.claimable)} tUSDC from ${m.ticker}`)}>
                          {busy === `c${m.id}` ? "…" : `Collect ${usdc(h.claimable)}`}
                        </button>
                      )}
                      {first && h.claimable === 0n && m.status === "Open" && <Link className="btn small ghost" href={`/m/${m.id}`}>Add</Link>}
                    </td>
                  </tr>
                );
              }),
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
