"use client";
import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useAccount } from "wagmi";
import { COMPANY } from "@/lib/config";
import { useMarket, useNow } from "@/lib/hooks";
import { bucketLabel, countdown, fmtTime, historyHitRate, historyOf, multiple, pct, usdc } from "@/lib/math";
import { GapChart } from "@/components/GapChart";
import { StakeSheet } from "@/components/StakeSheet";
import { Timeline } from "@/components/Timeline";
import { Collect } from "@/components/Collect";
import { Hedge } from "@/components/Hedge";

/** Companies that report before the opening bell (positions close the evening before). */
const PRE_OPEN = new Set(["CHWY"]);

const MCSS = `
.mshell{max-width:1180px}
.mtitle{font-size:clamp(30px,4vw,56px);letter-spacing:-.03em}
.mgrid{display:block}
@media (min-width:1020px){
  .mgrid{display:grid;grid-template-columns:1.25fr 1fr;gap:28px;align-items:start}
  .mright{position:sticky;top:96px}
}
`;

export default function MarketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const mid = BigInt(id);
  const { address } = useAccount();
  const q = useMarket(mid, address);
  const now = useNow();
  const [pick, setPick] = useState<number | null>(null);
  const [preset, setPreset] = useState<number | undefined>();
  const m = q.market;
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const b = sp.get("b"), amt = Number(sp.get("amt"));
    if (b !== null && !Number.isNaN(Number(b))) { setPick(Number(b)); if (amt > 0) setPreset(amt); }
  }, []);

  if (!m) return <div className="shell"><div className="card muted small" style={{ marginTop: 20 }}>{q.loading ? "Loading…" : "Market not found."}</div></div>;

  const open = m.status === "Open" && now < m.cutoff;
  const hit = historyHitRate(m.ticker, m.edges);
  const h = historyOf(m.ticker);
  const p = q.proposal;
  const posted = p && p.proposer !== "0x0000000000000000000000000000000000000000";
  const resultBps = posted ? Math.trunc(((Number(p.open1e8) - Number(p.prevClose1e8)) * 10_000) / Number(p.prevClose1e8)) : null;

  return (
    <div className="shell mshell">
      <style>{MCSS}</style>
      <div className="row between" style={{ marginTop: 18 }}>
        <Link href="/" className="small muted" style={{ textDecoration: "none" }}>← Markets</Link>
        <span className="tiny muted">#{id} · fee {m.feeBps / 100}% of losing side only</span>
      </div>
      <div className="row" style={{ marginTop: 10 }}>
        <span className="ticker">{m.ticker}</span>
        <h1 className="mtitle" style={{ margin: 0 }}>{COMPANY[m.ticker] ?? m.ticker}</h1>
      </div>
      <p className="muted small" style={{ margin: "6px 0 0" }}>
        {open ? <>Positions close in <b className="mono" style={{ color: "var(--text)" }}>{countdown(m.cutoff, now)}</b> ({fmtTime(m.cutoff)}), {PRE_OPEN.has(m.ticker) ? "the evening before a report that lands before the opening bell" : "before the report after the bell"}. </> : <>Positions closed {fmtTime(m.cutoff)}. </>}
        The gap runs from the official close before the report to the official open after it.
      </p>

      <div className="mgrid">
      <div className="mleft">
      <div className="card" style={{ marginTop: 14 }}>
        <div className="whisper" style={{ marginTop: 0 }}>
          <div>
            <div className="caps">{resultBps != null ? "Actual gap" : "Crowd whispers"}</div>
            <div className={`big ${resultBps != null ? (resultBps >= 0 ? "up" : "down") : "accent"}`}>
              {resultBps != null ? pct(resultBps, 2) : q.impliedBps ? `±${(q.impliedBps / 100).toFixed(1)}%` : "—"}
            </div>
            <div className="tiny muted">{resultBps != null ? `crowd said ±${((q.impliedBps ?? 0) / 100).toFixed(1)}%` : `${usdc(m.total, 0)} tUSDC backing`}</div>
          </div>
          <div>
            <div className="caps">History says</div>
            <div className="big">±{((h.avgAbsMoveBps ?? 0) / 100).toFixed(1)}%</div>
            <div className="tiny muted">avg of last {h.reports.length} reports</div>
          </div>
        </div>
        <div style={{ marginTop: 14 }}><GapChart ticker={m.ticker} impliedBps={q.impliedBps} result={resultBps} /></div>
      </div>

      <div className="card mtl" style={{ marginTop: 16 }}>
        <div className="caps" style={{ marginBottom: 12 }}>How this settles</div>
        <Timeline market={m} proposal={p} disputeWindow={q.disputeWindow} bond={q.bond} now={now} onDone={() => q.refetch()} />
      </div>
      </div>
      <div className="mright">
      <div className="row between" style={{ margin: "22px 2px 8px" }}>
        <span className="caps">Where it lands</span>
        <span className="tiny muted">crowd odds · past hit rate · pays</span>
      </div>
      {m.pools.map((pool, i) => {
        const share = m.total > 0n ? Number(pool) / Number(m.total) : 0;
        const mult = multiple(m, i);
        const won = m.status === "Resolved" && m.winner === i;
        const mine = q.mine[i] ?? 0n;
        return (
          <button key={i} className={`bucket ${pick === i ? "sel" : ""} ${won ? "win" : ""}`} disabled={!open}
            onClick={() => { setPick(i); setPreset(undefined); }}>
            <span className="fill" style={{ width: `${share * 100}%` }} />
            <span style={{ fontWeight: 600 }}>{bucketLabel(m.edges, i)} {won && <span className="up">✓</span>}</span>
            <span className="mono">{open ? (mult ? `×${mult.toFixed(2)}` : "first in") : won && mult ? `paid ×${mult.toFixed(2)}` : ""}</span>
            <span className="tiny muted mono">
              {(share * 100).toFixed(0)}% crowd · {(hit[i] * 100).toFixed(0)}% history
              {mine > 0n && <span className="accent"> · you {usdc(mine, 0)}</span>}
            </span>
            <span className="tiny muted mono">{usdc(pool, 0)}</span>
          </button>
        );
      })}

      {open && <div id="hedge"><Hedge market={m} onPick={(b, amt) => { setPick(b); setPreset(amt); }} /></div>}

      <Collect market={m} claimable={q.claimable} proposal={p} onDone={() => q.refetch()} />
      </div>
      </div>

      {open && pick !== null && (
        <StakeSheet market={m} bucket={pick} preset={preset} onClose={() => setPick(null)} onDone={() => { setPick(null); q.refetch(); }} />
      )}
    </div>
  );
}
