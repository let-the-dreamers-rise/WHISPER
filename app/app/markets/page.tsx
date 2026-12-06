"use client";
import { useMemo, useState } from "react";
import { useMarkets, useNow } from "@/lib/hooks";
import { COMPANY } from "@/lib/config";
import { historyOf } from "@/lib/math";
import { APP_CSS } from "@/lib/ui";
import { MarketCard, PageHead } from "@/components/MarketCard";

const FILTERS = [
  { k: "open", l: "Open" },
  { k: "waiting", l: "Awaiting result" },
  { k: "settled", l: "Settled" },
  { k: "all", l: "All" },
] as const;
const SORTS = [
  { k: "closing", l: "Closing soonest" },
  { k: "backed", l: "Most backed" },
  { k: "edge", l: "Crowd vs history gap" },
  { k: "jumpy", l: "Jumpiest stock" },
] as const;

export default function MarketsPage() {
  const { markets, loading } = useMarkets();
  const now = useNow();
  const [f, setF] = useState<(typeof FILTERS)[number]["k"]>("open");
  const [s, setS] = useState<(typeof SORTS)[number]["k"]>("closing");
  const [q, setQ] = useState("");

  const counts = useMemo(() => {
    const c = { open: 0, waiting: 0, settled: 0, all: markets.length };
    for (const m of markets) c[bucket(m, now)]++;
    return c;
  }, [markets, now]);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return markets
      .filter((m) => f === "all" || bucket(m, now) === f)
      .filter((m) => !needle || m.ticker.toLowerCase().includes(needle) || (COMPANY[m.ticker] ?? "").toLowerCase().includes(needle))
      .sort((a, b) => {
        const ha = historyOf(a.ticker).avgAbsMoveBps ?? 0, hb = historyOf(b.ticker).avgAbsMoveBps ?? 0;
        if (s === "backed") return Number(b.total - a.total);
        if (s === "edge") return Math.abs((b.impliedBps ?? hb) - hb) - Math.abs((a.impliedBps ?? ha) - ha);
        if (s === "jumpy") return hb - ha;
        return a.cutoff - b.cutoff;
      });
  }, [markets, f, s, q, now]);

  return (
    <div className="page">
      <style>{APP_CSS}</style>
      <PageHead kicker="Markets" title="Every earnings gap on Whisper">
        One market per report. Back the range you think the stock gaps into between the official close and the next open.
      </PageHead>
      <div className="tools">
        <div className="tabs" role="tablist">
          {FILTERS.map((x) => (
            <button key={x.k} role="tab" aria-selected={f === x.k} className={f === x.k ? "on" : ""} onClick={() => setF(x.k)}>
              {x.l} <span className="muted">{counts[x.k]}</span>
            </button>
          ))}
        </div>
        <div className="row" style={{ gap: 8, flex: "1 1 auto", justifyContent: "flex-end" }}>
          <input className="search" placeholder="Search a stock" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search markets" />
          <select className="sel" value={s} onChange={(e) => setS(e.target.value as any)} aria-label="Sort">
            {SORTS.map((x) => <option key={x.k} value={x.k}>{x.l}</option>)}
          </select>
        </div>
      </div>
      {loading && <div className="card muted small">Loading markets from Base…</div>}
      {!loading && list.length === 0 && (
        <div className="card empty">
          <h3>{q ? `Nothing matches “${q}”` : "Nothing here right now"}</h3>
          <p className="muted small">See the <a href="/calendar">earnings calendar</a> for reports that open soon.</p>
        </div>
      )}
      <div className="grid3">{list.map((m) => <MarketCard key={String(m.id)} m={m} now={now} />)}</div>
    </div>
  );
}

function bucket(m: { status: string; cutoff: number }, now: number): "open" | "waiting" | "settled" {
  if (m.status === "Open" && now < m.cutoff) return "open";
  if (m.status === "Resolved" || m.status === "Refunding") return "settled";
  return "waiting";
}
