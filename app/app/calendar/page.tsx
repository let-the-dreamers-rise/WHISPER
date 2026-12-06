"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { COMPANY, REAL_STOCKS } from "@/lib/config";
import { useMarkets } from "@/lib/hooks";
import { historyOf, pct } from "@/lib/math";
import calendar from "@/lib/generated/calendar.json";
import { APP_CSS } from "@/lib/ui";
import { PageHead, StatusPill } from "@/components/MarketCard";

const PRE_OPEN = new Set(["CHWY"]);

/** Every report Whisper tracks, grouped by day, with each stock's last four gaps. */
export default function CalendarPage() {
  const { markets } = useMarkets();
  const [now, setNow] = useState(0);
  useEffect(() => setNow(Math.floor(Date.now() / 1000)), []);
  const onchain = new Map(markets.map((m) => [`${m.ticker}@${m.cutoff}`, m]));
  const rows = ((calendar as any).markets as any[]).map((c) => {
    const cutoff = Math.floor(Date.parse(c.cutoff) / 1000);
    return { ...c, cutoff, market: onchain.get(`${c.ticker}@${cutoff}`) };
  });
  const day = (t: number) => new Date(t * 1000).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  const upcoming = rows.filter((r) => r.cutoff > now - 86400 * 2);
  const groups = upcoming.reduce((g: Record<string, typeof rows>, r) => ((g[day(r.cutoff)] ??= []).push(r), g), {});

  return (
    <div className="page">
      <style>{APP_CSS}</style>
      <PageHead kicker="Calendar" title="Earnings coming up">
        Reports Whisper tracks, with when positions close and how each stock has gapped before. Times are in your time zone.
      </PageHead>
      {!now && <div className="card muted small">Loading…</div>}
      {Object.entries(groups).map(([d, list]) => (
        <div key={d} className="sec2" style={{ marginTop: 26 }}>
          <h2 style={{ fontSize: 22 }}>{d}</h2>
          <div className="card" style={{ padding: "14px 10px", overflowX: "auto" }}>
            <table className="tbl">
              <thead><tr><th>Company</th><th>Report</th><th className="hide-sm">Last 4 gaps</th><th className="num">Avg gap</th><th className="num">Market</th></tr></thead>
              <tbody>
                {list.map((r) => {
                  const h = historyOf(r.ticker);
                  return (
                    <tr key={r.ticker + r.cutoff}>
                      <td>
                        <span className="ticker">{r.ticker}</span> {COMPANY[r.ticker] ?? r.ticker}
                        {REAL_STOCKS[r.ticker] && <div className="tiny" style={{ marginTop: 4 }}><a className="muted" href={`https://basescan.org/token/${REAL_STOCKS[r.ticker]}`} target="_blank" rel="noreferrer">{r.ticker}c on Base ↗</a></div>}
                      </td>
                      <td className="small">
                        {PRE_OPEN.has(r.ticker) ? "Before the open" : "After the close"}
                        <div className="tiny muted">positions close {new Date(r.cutoff * 1000).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}{r.confirmed ? "" : " · date unconfirmed"}</div>
                      </td>
                      <td className="hide-sm">{h.reports.slice(0, 4).map((x) => <span key={x.accession} className={`gchip ${x.moveBps >= 0 ? "up" : "down"}`}>{pct(x.moveBps, 1)}</span>)}</td>
                      <td className="num">±{((h.avgAbsMoveBps ?? 0) / 100).toFixed(1)}%</td>
                      <td className="num">
                        {r.market ? <Link href={`/m/${r.market.id}`} style={{ textDecoration: "none" }}><StatusPill m={r.market} now={now} /></Link>
                          : <span className="status">{r.confirmed ? "Opens soon" : "Awaiting date"}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ))}
      <p className="foot" style={{ maxWidth: 720 }}>Gap history comes from every SEC earnings filing since 2021 joined to the official close and next open. New markets are scheduled through a public 24-hour timelock, so a report appears here at least a day before it opens.</p>
    </div>
  );
}
