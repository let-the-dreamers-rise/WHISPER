"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useMarkets, useNow } from "@/lib/hooks";
import { COMPANY } from "@/lib/config";
import { countdown, fmtTime, historyOf, usdc, type Market } from "@/lib/math";
import { GapChart } from "@/components/GapChart";
import { Hero } from "@/components/Hero";
import calendar from "@/lib/generated/calendar.json";

function StatusPill({ m, now }: { m: Market; now: number }) {
  if (m.status === "Open" && now < m.cutoff) return <span className="status live">Open · {countdown(m.cutoff, now)}</span>;
  if (m.status === "Open") return <span className="status wait">Waiting for report</span>;
  if (m.status === "Proposed") return <span className="status wait">Result posted</span>;
  if (m.status === "Disputed") return <span className="status wait">Disputed</span>;
  if (m.status === "Resolved") return <span className="status done">Settled</span>;
  return <span className="status">Refunds</span>;
}

export default function Home() {
  const { markets, loading, deployed } = useMarkets();
  const now = useNow();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const live = [...markets].sort((a, b) => Number(a.status !== "Open") - Number(b.status !== "Open") || a.cutoff - b.cutoff);
  const onchain = new Set(markets.map((m) => `${m.ticker}@${m.cutoff}`));
  const soon = (calendar as any).markets.filter(
    (c: any) => !onchain.has(`${c.ticker}@${Math.floor(Date.parse(c.cutoff) / 1000)}`) && Date.parse(c.cutoff) / 1000 > now,
  );

  return (
    <>
      <h1>Earnings hit while the market sleeps.</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        Hedge or call the overnight gap on Base, settled from the SEC filing and the official open. Collect in USDC or in the stock itself.
      </p>
      <Hero markets={markets} now={now} />
      <div className="caps" style={{ marginTop: 22 }}>All markets</div>

      {!deployed && <div className="card muted small">Markets are being deployed to Base Sepolia.</div>}
      {loading && deployed && <div className="card muted small">Loading markets…</div>}

      <div className="stack" style={{ marginTop: 16 }}>
        {live.map((m) => (
          <Link key={String(m.id)} href={`/m/${m.id}`} className="card" style={{ display: "block", textDecoration: "none" }}>
            <div className="row between">
              <div className="row"><span className="ticker">{m.ticker}</span><h2>{COMPANY[m.ticker] ?? m.ticker}</h2></div>
              <StatusPill m={m} now={now} />
            </div>
            <div className="whisper">
              <div>
                <div className="caps">{m.status === "Open" ? "Crowd whispers" : "Crowd said"}</div>
                <div className="big accent">{m.impliedBps ? `±${(m.impliedBps / 100).toFixed(1)}%` : "—"}</div>
                <div className="tiny muted">{usdc(m.total, 0)} tUSDC in</div>
              </div>
              <div>
                <div className="caps">History says</div>
                <div className="big">±{((historyOf(m.ticker).avgAbsMoveBps ?? 0) / 100).toFixed(1)}%</div>
                <div className="tiny muted">avg of {historyOf(m.ticker).reports.length} reports</div>
              </div>
            </div>
            <div style={{ marginTop: 12 }}><GapChart ticker={m.ticker} impliedBps={m.impliedBps} height={90} /></div>
            <div className="tiny muted" style={{ marginTop: 8 }}>{m.status === "Open" && now < m.cutoff ? `Positions close ${fmtTime(m.cutoff)}, before the report after the bell` : `Positions closed ${fmtTime(m.cutoff)}`}</div>
          </Link>
        ))}
        {mounted && soon.map((c: any) => (
          <div key={c.ticker + c.cutoff} className="card" style={{ opacity: 0.7 }}>
            <div className="row between">
              <div className="row"><span className="ticker">{c.ticker}</span><h2>{COMPANY[c.ticker] ?? c.ticker}</h2></div>
              <span className="status">{c.confirmed ? "Opens soon" : "Date unconfirmed"}</span>
            </div>
            <div className="tiny muted" style={{ marginTop: 8 }}>
              Report expected after the bell {fmtTime(Math.floor(Date.parse(c.cutoff) / 1000))} · history ±{((historyOf(c.ticker).avgAbsMoveBps ?? 0) / 100).toFixed(1)}%
            </div>
          </div>
        ))}
      </div>

      <div className="foot">
        Test USDC on Base Sepolia only. Not available to US persons. Results are posted by a settler with a bond, open to
        dispute for a set window, and backed by evidence anyone can re-check: the SEC EDGAR filing time and the official
        close and open from independent price sources.
      </div>
    </>
  );
}
