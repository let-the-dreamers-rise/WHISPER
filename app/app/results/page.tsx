"use client";
import Link from "next/link";
import { useState } from "react";
import { useReadContracts } from "wagmi";
import { CIK, COMPANY, deployment } from "@/lib/config";
import { marketsAbi } from "@/lib/generated/abi";
import { useMarkets, useNow } from "@/lib/hooks";
import { bucketLabel, bucketOf, fmtTime, historyOf, pct, usdc } from "@/lib/math";
import { APP_CSS } from "@/lib/ui";
import { PageHead, StatusPill } from "@/components/MarketCard";

type Check = { state: "idle" | "busy" | "ok" | "bad"; note?: string; filing?: string; sources?: string };

/** Every posted result, with the evidence behind it and a one-click check that it's the file committed onchain. */
export default function ResultsPage() {
  const { markets, loading } = useMarkets();
  const now = useNow();
  const posted = markets.filter((m) => m.status !== "Open").sort((a, b) => b.cutoff - a.cutoff);
  const props = useReadContracts({
    contracts: posted.map((m) => ({ address: deployment!.markets, abi: marketsAbi, functionName: "getProposal", args: [m.id] }) as const),
    query: { enabled: posted.length > 0 && !!deployment },
  });
  const [checks, setChecks] = useState<Record<string, Check>>({});

  async function verify(id: string, uri: string) {
    setChecks((c) => ({ ...c, [id]: { state: "busy" } }));
    try {
      const [url, frag] = uri.split("#");
      const want = /sha256=([0-9a-f]{64})/.exec(frag ?? "")?.[1];
      const buf = await (await fetch(url, { cache: "no-store" })).arrayBuffer();
      const got = [...new Uint8Array(await crypto.subtle.digest("SHA-256", buf))].map((b) => b.toString(16).padStart(2, "0")).join("");
      const e = JSON.parse(new TextDecoder().decode(buf));
      const sources = (e.quotes ?? []).map((q: any) => q.source).join(" + ") + (e.agreement === "single-source" ? " (single source)" : "");
      setChecks((c) => ({ ...c, [id]: want && got === want
        ? { state: "ok", note: `sha256 ${got.slice(0, 10)}… matches the hash committed onchain`, filing: e.filing?.url, sources }
        : { state: "bad", note: want ? `hash ${got.slice(0, 10)}… does not match ${want.slice(0, 10)}…` : "no hash in the onchain URI", filing: e.filing?.url, sources } }));
    } catch (err: any) {
      setChecks((c) => ({ ...c, [id]: { state: "bad", note: `could not fetch the evidence: ${err?.message ?? err}` } }));
    }
  }

  return (
    <div className="page">
      <style>{APP_CSS}</style>
      <PageHead kicker="Results" title="Every gap, settled in public">
        Each result is posted from the SEC filing and the official close and open, with a bond and a dispute window. Check any of them yourself.
      </PageHead>
      {loading && <div className="card muted small">Loading results from Base…</div>}
      {!loading && posted.length === 0 && <div className="card empty"><h3>No results yet</h3><p className="muted small">The first one posts after the next report.</p></div>}

      <div className="stack">
        {posted.map((m, i) => {
          const p = props.data?.[i]?.result as any;
          const has = p && p.proposer !== "0x0000000000000000000000000000000000000000";
          const prev = has ? Number(p.prevClose1e8) / 1e8 : 0, open = has ? Number(p.open1e8) / 1e8 : 0;
          const mv = has ? Math.trunc(((open - prev) * 10_000) / prev) : null;
          const h = historyOf(m.ticker);
          const acc = has ? hexToText(p.accession) : "";
          const c = checks[String(m.id)] ?? { state: "idle" };
          const winBucket = mv != null ? bucketOf(m.edges, mv) : null;
          return (
            <div key={String(m.id)} className="card">
              <div className="row between wrap">
                <div className="row"><span className="ticker">{m.ticker}</span><h2 style={{ margin: 0 }}>{COMPANY[m.ticker] ?? m.ticker}</h2></div>
                <StatusPill m={m} now={now} />
              </div>
              {has ? (
                <>
                  <div className="whisper">
                    <div><div className="caps">Actual gap</div><div className={`big ${mv! >= 0 ? "up" : "down"}`}>{pct(mv!, 2)}</div><div className="tiny muted mono">${prev.toFixed(2)} → ${open.toFixed(2)}</div></div>
                    <div><div className="caps">History said</div><div className="big">±{((h.avgAbsMoveBps ?? 0) / 100).toFixed(1)}%</div><div className="tiny muted">avg of {h.reports.length} reports</div></div>
                  </div>
                  <div className="row wrap small" style={{ marginTop: 14, gap: 8 }}>
                    <span className="pill">Winning range: {bucketLabel(m.edges, winBucket!)}</span>
                    <span className="pill">{usdc(m.total, 0)} tUSDC in the pool</span>
                    {m.status === "Refunding" && <span className="pill">Nobody backed it: every stake refunded</span>}
                    <span className="pill">Filed {fmtTime(Number(p.reportAcceptedAt))}</span>
                  </div>
                  <div className="row wrap" style={{ marginTop: 16, gap: 8 }}>
                    <button className="btn" disabled={c.state === "busy"} onClick={() => verify(String(m.id), p.evidenceURI)}>{c.state === "busy" ? "Checking…" : "Verify the evidence"}</button>
                    <a className="btn ghost" href={p.evidenceURI.split("#")[0]} target="_blank" rel="noreferrer">Evidence file ↗</a>
                    <a className="btn ghost" href={`https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&filenum=&State=&type=8-K&dateb=&owner=include&count=40&CIK=${CIK[m.ticker] ?? m.ticker}`} target="_blank" rel="noreferrer">SEC filings ↗</a>
                    <Link className="btn ghost" href={`/m/${m.id}`}>Market →</Link>
                  </div>
                  {c.state !== "idle" && c.state !== "busy" && (
                    <div className={`small ${c.state === "ok" ? "up" : "down"}`} style={{ marginTop: 12 }}>
                      {c.state === "ok" ? "✓ " : "✕ "}{c.note}
                      {c.sources && <div className="muted tiny" style={{ marginTop: 4 }}>Prices from {c.sources} · SEC accession {acc}{c.filing && <> · <a href={c.filing} target="_blank" rel="noreferrer">open the 8-K ↗</a></>}</div>}
                    </div>
                  )}
                </>
              ) : (
                <div className="small muted" style={{ marginTop: 12 }}>Positions closed {fmtTime(m.cutoff)}. The result posts after the official open following the report.</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const hexToText = (h: string) => {
  try { return decodeURIComponent(h.slice(2).replace(/(00)+$/, "").replace(/../g, "%$&")); } catch { return ""; }
};
