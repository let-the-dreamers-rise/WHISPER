"use client";
// First ten seconds: the last real earnings gap plays out (close -> filing -> open), then the next one to hedge.
import Link from "next/link";
import { useEffect, useState } from "react";
import { COMPANY } from "@/lib/config";
import { countdown, historyOf, pct, usd, type Market } from "@/lib/math";
import baked from "@/lib/generated/last-gap.json";

const CSS = `.hero{background:radial-gradient(120% 80% at 100% 0%,color-mix(in srgb,var(--accent) 12%,transparent),transparent 60%),var(--panel);border:1px solid var(--line);border-radius:var(--radius);padding:16px;margin-top:14px}
.hero .gapnum{font-size:56px;font-weight:800;letter-spacing:-0.04em;line-height:1;margin:10px 0 6px;transition:color .3s;cursor:pointer}
.hero .next{margin-top:14px;padding-top:14px;border-top:1px solid var(--line)}`;

type Gap = { ticker: string; prevClose: number; open: number; moveBps: number; filedAt?: number; evidence?: string; onchain: boolean };

const et = (t: number) =>
  new Date(t * 1000).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "2-digit" }) + " ET";

function lastGap(): Gap {
  const b = baked as any;
  if (b) return { ticker: b.ticker, prevClose: b.prevClose, open: b.open, moveBps: b.moveBps, filedAt: b.filedAt, evidence: b.evidence, onchain: true };
  const h = historyOf("AVGO").reports.slice().sort((a, b) => a.reportedAt.localeCompare(b.reportedAt)).at(-1)!;
  return { ticker: "AVGO", prevClose: h.prevClose, open: h.open, moveBps: h.moveBps, filedAt: Date.parse(h.reportedAt) / 1000, onchain: false };
}

export function Hero({ markets, now }: { markets: Market[]; now: number }) {
  const g = lastGap();
  const filedAt = g.filedAt;
  const [t, setT] = useState(0); // 0..1 animation progress
  const play = () => {
    let raf = 0;
    const start = performance.now();
    const tick = (n: number) => {
      const p = Math.min(1, (n - start) / 6000);
      setT(p);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  };
  useEffect(play, []);

  // Price walks from the close, holds while the report lands, then drops to the open.
  const phase = t < 0.2 ? 0 : t < 0.5 ? 1 : 2;
  const e = phase < 2 ? 0 : 1 - Math.pow(1 - Math.min(1, (t - 0.5) / 0.3), 3);
  const price = g.prevClose + (g.open - g.prevClose) * e;
  const mv = Math.round(g.moveBps * e);
  const down = g.moveBps < 0;
  const col = down ? "var(--down)" : "var(--up)";

  const next = markets.filter((m) => m.status === "Open" && m.cutoff > now).sort((a, b) => a.cutoff - b.cutoff)[0];
  const nextAvg = next ? historyOf(next.ticker).avgAbsMoveBps : null;

  // Chart: close (left), overnight gap (dashed), open (right).
  const W = 320, H = 92, y = (p: number) => {
    const lo = Math.min(g.prevClose, g.open), hi = Math.max(g.prevClose, g.open), pad = (hi - lo) * 0.25 || 1;
    return H - 8 - ((p - (lo - pad)) / (hi - lo + 2 * pad)) * (H - 16);
  };
  const xOpen = 40 + (W - 80) * (phase < 2 ? 0 : e);

  return (
    <section className="hero">
      <style>{CSS}</style>
      <div className="caps">{g.onchain ? "Latest report, settled on Base" : "Last report"}</div>
      <div className="row between" style={{ marginTop: 6 }}>
        <div className="row"><span className="ticker">{g.ticker}</span><h2>{COMPANY[g.ticker] ?? g.ticker}</h2></div>
        <div className="mono small muted">{usd(price)}</div>
      </div>
      <div className="gapnum mono" onClick={() => t >= 1 && play()} title="Replay" style={{ color: phase < 2 ? "var(--text)" : col }}>{phase < 2 ? "0.0%" : pct(mv)}</div>
      <div className="small muted" style={{ minHeight: 20 }}>
        {phase === 0 && "4:00 PM ET. The market closes."}
        {phase === 1 && `${filedAt ? et(filedAt) : "After the bell"}. Earnings hit the SEC, after the close.`}
        {phase === 2 && `9:30 AM ET. It opens ${down ? "down" : "up"} ${pct(Math.abs(g.moveBps)).replace("+", "")} from the close.`}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} style={{ display: "block", marginTop: 8 }} aria-hidden>
        <line x1={8} x2={40} y1={y(g.prevClose)} y2={y(g.prevClose)} stroke="var(--muted)" strokeWidth={2} />
        <circle cx={40} cy={y(g.prevClose)} r={4} fill="var(--text)" />
        <rect x={52} width={W - 104} y={6} height={H - 12} rx={8} fill="var(--panel-2)" opacity={phase >= 1 ? 1 : 0.3} />
        <text x={W / 2} y={18} textAnchor="middle" fontSize={9} fill="var(--faint)" fontFamily="var(--mono)">MARKET CLOSED</text>
        {phase === 2 && (
          <>
            <line x1={40} x2={xOpen} y1={y(g.prevClose)} y2={y(price)} stroke={col} strokeWidth={2} strokeDasharray="4 4" />
            <circle cx={xOpen} cy={y(price)} r={5} fill={col} />
          </>
        )}
      </svg>
      {g.onchain && g.evidence && (
        <a className="tiny muted" href={g.evidence} target="_blank" rel="noreferrer">
          Settled onchain from the SEC 8-K and the official open · evidence ↗
        </a>
      )}

      {next && (
        <div className="next">
          <div className="small">
            <b>{COMPANY[next.ticker] ?? next.ticker} is next.</b> It reports after the bell, positions close in{" "}
            <span className="mono">{countdown(next.cutoff, now)}</span>.
            {nextAvg ? <> Its average overnight gap is <b className="mono">±{(nextAvg / 100).toFixed(1)}%</b>.</> : null}
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <Link className="btn primary grow" style={{ textAlign: "center", textDecoration: "none" }} href={`/m/${next.id}#hedge`}>Hedge {next.ticker}c</Link>
            <Link className="btn grow" style={{ textAlign: "center", textDecoration: "none" }} href={`/m/${next.id}`}>Call the gap</Link>
          </div>
        </div>
      )}
    </section>
  );
}
