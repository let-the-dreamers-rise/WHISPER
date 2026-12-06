"use client";
import Link from "next/link";
import { COMPANY } from "@/lib/config";
import { countdown, fmtTime, historyOf, usdc, type Market } from "@/lib/math";
import { GapChart } from "./GapChart";

export function StatusPill({ m, now }: { m: Market; now: number }) {
  if (m.status === "Open" && now < m.cutoff) return <span className="status live">Open · {countdown(m.cutoff, now)}</span>;
  if (m.status === "Open") return <span className="status wait">Waiting for report</span>;
  if (m.status === "Proposed") return <span className="status wait">Result posted</span>;
  if (m.status === "Disputed") return <span className="status wait">Disputed</span>;
  if (m.status === "Resolved") return <span className="status done">Settled</span>;
  return <span className="status">Settled · refunded</span>;
}

export function MarketCard({ m, now }: { m: Market & { impliedBps: number | null }; now: number }) {
  const h = historyOf(m.ticker);
  const open = m.status === "Open" && now < m.cutoff;
  return (
    <Link href={`/m/${m.id}`} className="card" style={{ display: "block", textDecoration: "none" }}>
      <div className="row between">
        <div className="row"><span className="ticker">{m.ticker}</span><h2>{COMPANY[m.ticker] ?? m.ticker}</h2></div>
        <StatusPill m={m} now={now} />
      </div>
      <div className="whisper">
        <div>
          <div className="caps">{open ? "Crowd whispers" : "Crowd said"}</div>
          <div className="big accent">{m.impliedBps ? `±${(m.impliedBps / 100).toFixed(1)}%` : "—"}</div>
          <div className="tiny muted">{usdc(m.total, 0)} tUSDC in</div>
        </div>
        <div>
          <div className="caps">History says</div>
          <div className="big">±{((h.avgAbsMoveBps ?? 0) / 100).toFixed(1)}%</div>
          <div className="tiny muted">avg of {h.reports.length} reports</div>
        </div>
      </div>
      <div style={{ marginTop: 14 }}><GapChart ticker={m.ticker} impliedBps={m.impliedBps} height={90} /></div>
      <div className="tiny muted" style={{ marginTop: 10 }}>{open ? `Positions close ${fmtTime(m.cutoff)}` : `Positions closed ${fmtTime(m.cutoff)}`}</div>
    </Link>
  );
}

export function PageHead({ kicker, title, children }: { kicker: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="phead">
      <div>
        <div className="caps">{kicker}</div>
        <h1>{title}</h1>
      </div>
      {children && <p>{children}</p>}
    </div>
  );
}
