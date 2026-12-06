"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useReadContracts } from "wagmi";
import { COMPANY, deployment } from "@/lib/config";
import { marketsAbi } from "@/lib/generated/abi";
import { useMarkets, useNow } from "@/lib/hooks";
import { bucketLabel, bucketOf, countdown, fmtTime, historyOf, pct } from "@/lib/math";
import { APP_CSS, scanAddr } from "@/lib/ui";
import { PageHead } from "@/components/MarketCard";

const CSS = `
.lpick{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:18px}
.steps{position:relative;display:grid;gap:0}
.step{position:relative;display:grid;grid-template-columns:34px 1fr auto;gap:14px;align-items:start;padding:16px 0}
.step+.step{border-top:1px solid var(--line)}
.dot{width:22px;height:22px;border-radius:50%;border:2px solid var(--line-2);margin-top:2px;display:grid;place-items:center;font-size:11px;transition:all .5s var(--ease)}
.step.done .dot{background:var(--up);border-color:var(--up);color:#04140d}
.step.now .dot{border-color:var(--accent);box-shadow:0 0 0 0 var(--accent);animation:ping 1.6s infinite}
@keyframes ping{0%{box-shadow:0 0 0 0 rgba(124,140,255,.55)}100%{box-shadow:0 0 0 14px rgba(124,140,255,0)}}
.step h3{margin:0;font-size:17px;font-weight:600}
.step p{margin:4px 0 0;color:var(--muted);font-size:14px}
.step .when{font-family:var(--mono);font-size:12px;color:var(--faint);white-space:nowrap}
.step.wait h3{color:var(--muted)}
.flash{animation:flash 1.2s var(--ease)}
@keyframes flash{0%{background:rgba(62,230,168,.25)}100%{background:transparent}}
@media (max-width:620px){.step{grid-template-columns:28px 1fr}.step .when{grid-column:2}}
`;

type Filing = { filed: boolean; accession?: string; acceptedAt?: number; url?: string; checkedAt?: number };

/** One report, followed live: positions close, the 8-K lands on EDGAR, the open prints, the result goes onchain, the dispute window runs out. */
export default function LivePage() {
  const { markets, loading } = useMarkets();
  const now = useNow();
  const ordered = useMemo(() => {
    const rank = (m: any) => (m.status === "Proposed" || m.status === "Disputed" ? 0 : m.status === "Open" && now >= m.cutoff ? 1 : m.status === "Open" ? 2 : 3);
    return [...markets].sort((a, b) => rank(a) - rank(b) || (rank(a) === 3 ? b.cutoff - a.cutoff : a.cutoff - b.cutoff));
  }, [markets, now]);
  const [sel, setSel] = useState<string | null>(null);
  const m = ordered.find((x) => String(x.id) === sel) ?? ordered[0];
  const prop = useReadContracts({
    contracts: m ? [
      { address: deployment!.markets, abi: marketsAbi, functionName: "getProposal", args: [m.id] },
      { address: deployment!.markets, abi: marketsAbi, functionName: "disputeWindow" },
    ] as any[] : [],
    query: { enabled: !!m, refetchInterval: 6000 },
  });
  const p = prop.data?.[0]?.result as any;
  const win = Number((prop.data?.[1]?.result as bigint) ?? 7200n);
  const [filing, setFiling] = useState<Filing | null>(null);
  const [flash, setFlash] = useState(false);

  useEffect(() => {
    if (!m) return;
    setFiling(null);
    if (now < m.cutoff - 3600 * 6) return;
    let stop = false;
    const tick = () => fetch(`/api/filing?t=${m.ticker}&since=${m.cutoff - 3600 * 18}`).then((r) => r.json()).then((f) => {
      if (stop) return;
      setFiling((old) => { if (f.filed && !old?.filed) setFlash(true); return f; });
    }).catch(() => {});
    tick();
    const t = setInterval(tick, 20_000);
    return () => { stop = true; clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m?.id, m && now >= m.cutoff - 3600 * 6]);
  useEffect(() => { if (flash) { const t = setTimeout(() => setFlash(false), 1300); return () => clearTimeout(t); } }, [flash]);

  if (!m) return <div className="page"><style>{APP_CSS}</style><div className="card muted small">{loading ? "Loading from Base…" : "No markets yet."}</div></div>;

  const posted = p && p.proposer !== "0x0000000000000000000000000000000000000000";
  const prev = posted ? Number(p.prevClose1e8) / 1e8 : 0, open = posted ? Number(p.open1e8) / 1e8 : 0;
  const mv = posted ? Math.trunc(((open - prev) * 10_000) / prev) : null;
  const filedAt = posted ? Number(p.reportAcceptedAt) : filing?.acceptedAt;
  const ends = posted ? Number(p.proposedAt) + win : 0;
  const settled = m.status === "Resolved" || m.status === "Refunding";
  const h = historyOf(m.ticker);
  const nextOpen = m.reportBy;

  const steps: { k: string; t: string; d: React.ReactNode; when?: string; state: "done" | "now" | "wait" }[] = [
    { k: "close", t: "Positions close", d: "Nobody can position once the report could be out.", when: fmtTime(m.cutoff), state: now >= m.cutoff ? "done" : "now" },
    { k: "filing", t: filedAt ? "The 8-K is on SEC EDGAR" : "Waiting for the 8-K", state: filedAt ? "done" : now >= m.cutoff ? "now" : "wait",
      d: filedAt ? <>Accepted by the SEC at {new Date(filedAt * 1000).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", second: "2-digit" })}. {(filing?.url) && <a href={filing.url} target="_blank" rel="noreferrer">Read it ↗</a>}</>
        : now >= m.cutoff ? <>Checking EDGAR every 20 seconds{filing?.checkedAt ? `, last at ${new Date(filing.checkedAt * 1000).toLocaleTimeString()}` : ""}.</> : "This page checks EDGAR on its own once the report window opens.",
      when: filedAt ? fmtTime(filedAt) : undefined },
    { k: "open", t: "The official open prints", d: `The gap is the next regular-session open against ${m.ticker}'s last close before the filing.`, when: fmtTime(nextOpen), state: posted || now >= nextOpen ? "done" : filedAt ? "now" : "wait" },
    { k: "posted", t: posted ? `Result posted: ${pct(mv!, 2)}` : "Result goes onchain", state: posted ? "done" : now >= nextOpen ? "now" : "wait",
      d: posted ? <>${prev.toFixed(2)} → ${open.toFixed(2)}. Winning range: <b>{bucketLabel(m.edges, bucketOf(m.edges, mv!))}</b>. Posted with a bond by <a href={scanAddr(p.proposer)} target="_blank" rel="noreferrer" className="mono">{p.proposer.slice(0, 8)}…</a></> : "With the SEC accession, both prices, and the sha256 of the evidence file.",
      when: posted ? fmtTime(Number(p.proposedAt)) : undefined },
    { k: "dispute", t: settled ? "No one disputed it" : posted ? `Dispute window: ${countdown(ends, now)} left` : "Two hours to dispute", state: settled ? "done" : posted ? "now" : "wait",
      d: m.status === "Disputed" ? "Someone disputed with their own prices. The 24h public timelock rules." : "Anyone can challenge with their own prices and the same bond.", when: posted ? fmtTime(ends) : undefined },
    { k: "paid", t: m.status === "Refunding" ? "Settled: everyone refunded" : settled ? "Settled: winners collect" : "Winners collect", state: settled ? "done" : "wait",
      d: settled ? <><Link href="/results">Verify the evidence</Link> or <Link href="/portfolio">collect</Link>.</> : "In USDC, or in the stock at the price it opened at." },
  ];

  return (
    <div className="page">
      <style>{APP_CSS + CSS}</style>
      <PageHead kicker="Live" title="Watch it settle">
        One report, from the SEC filing to the result onchain. This page updates on its own: leave it open on report night.
      </PageHead>
      <div className="lpick tabs">
        {ordered.slice(0, 8).map((x) => (
          <button key={String(x.id)} className={x.id === m.id ? "on" : ""} onClick={() => setSel(String(x.id))}>{x.ticker}</button>
        ))}
      </div>
      <div className="two">
        <div className="card">
          <div className="row between wrap">
            <div className="row"><span className="ticker">{m.ticker}</span><h2 style={{ margin: 0 }}>{COMPANY[m.ticker] ?? m.ticker}</h2></div>
            <Link href={`/m/${m.id}`} className="small">Market →</Link>
          </div>
          <div className={`steps ${flash ? "flash" : ""}`} style={{ marginTop: 10 }}>
            {steps.map((s, i) => (
              <div key={s.k} className={`step ${s.state}`} aria-current={s.state === "now" ? "step" : undefined}>
                <div className="dot">{s.state === "done" ? "✓" : i + 1}</div>
                <div><h3>{s.t}</h3><p>{s.d}</p></div>
                {s.when && <div className="when">{s.when}</div>}
              </div>
            ))}
          </div>
        </div>
        <div className="stack">
          <div className="card">
            <div className="whisper" style={{ marginTop: 0 }}>
              <div><div className="caps">{posted ? "Actual gap" : "Crowd whispers"}</div><div className={`big ${posted ? (mv! >= 0 ? "up" : "down") : "accent"}`}>{posted ? pct(mv!, 2) : m.impliedBps ? `±${(m.impliedBps / 100).toFixed(1)}%` : "—"}</div></div>
              <div><div className="caps">History says</div><div className="big">±{((h.avgAbsMoveBps ?? 0) / 100).toFixed(1)}%</div></div>
            </div>
            <div className="row wrap" style={{ gap: 6, marginTop: 14 }}>
              {h.reports.slice(0, 8).map((r) => <span key={r.accession} className={`gchip ${r.moveBps >= 0 ? "up" : "down"}`}>{pct(r.moveBps, 1)}</span>)}
            </div>
            <div className="tiny muted" style={{ marginTop: 8 }}>{m.ticker}&apos;s last {Math.min(8, h.reports.length)} overnight gaps, newest first</div>
          </div>
          <div className="card small muted">
            Nothing here comes from Whisper&apos;s own servers except a relay to SEC EDGAR. The steps above are read from the contract on Base every 6 seconds and from EDGAR every 20.
            {settled && <> The evidence file can be re-hashed on the <Link href="/results">Results</Link> page.</>}
          </div>
        </div>
      </div>
    </div>
  );
}
