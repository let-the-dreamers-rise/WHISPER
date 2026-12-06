"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useMarkets, useNow } from "@/lib/hooks";
import { COMPANY, PRE_OPEN } from "@/lib/config";
import { countdown, fmtTime, historyOf, usdc, type Market } from "@/lib/math";
import { GapChart } from "@/components/GapChart";
import { Hero } from "@/components/Hero";
import calendar from "@/lib/generated/calendar.json";

const CSS = `
.sec{max-width:1240px;margin:0 auto;padding:72px 24px 0;position:relative;z-index:1}
.sec .head{display:flex;justify-content:space-between;align-items:end;gap:20px;margin-bottom:26px;flex-wrap:wrap}
.sec h2.title{font-size:clamp(32px,3.6vw,52px);line-height:1;letter-spacing:-.03em;font-weight:600}
.sec .kicker{margin-bottom:12px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:16px}
.grid .card+.card{margin-top:0}
.steps{display:grid;grid-template-columns:repeat(4,1fr);gap:16px;counter-reset:s}
.step{padding:22px}
.step .num{font-family:var(--mono);font-size:12px;color:var(--accent);letter-spacing:.1em}
.step h3{font-family:var(--display);font-weight:600;font-size:22px;letter-spacing:-.01em;margin:40px 0 8px;line-height:1.1}
.step p{margin:0;color:var(--muted);font-size:14px}
.step .ic{position:absolute;top:18px;right:18px;width:36px;height:36px;border-radius:12px;display:grid;place-items:center;background:var(--panel-2);border:1px solid var(--line);font-family:var(--mono);font-size:13px}
@media (max-width:1020px){.steps{grid-template-columns:1fr 1fr}}
@media (max-width:620px){.steps{grid-template-columns:1fr}.grid{grid-template-columns:1fr}.sec{padding:56px 16px 0}}
`;

function StatusPill({ m, now }: { m: Market; now: number }) {
  if (m.status === "Open" && now < m.cutoff) return <span className="status live">Open · {countdown(m.cutoff, now)}</span>;
  if (m.status === "Open") return <span className="status wait">Waiting for report</span>;
  if (m.status === "Proposed") return <span className="status wait">Result posted</span>;
  if (m.status === "Disputed") return <span className="status wait">Disputed</span>;
  if (m.status === "Resolved") return <span className="status done">Settled</span>;
  return <span className="status">Settled · refunded</span>;
}

/** Cards glow where the pointer is; sections rise in as they scroll into view. */
function useFx() {
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const el = (e.target as HTMLElement)?.closest?.(".card") as HTMLElement | null;
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${e.clientX - r.left}px`);
      el.style.setProperty("--my", `${e.clientY - r.top}px`);
    };
    document.addEventListener("pointermove", move);
    const io = new IntersectionObserver((es) => es.forEach((x) => x.isIntersecting && x.target.classList.add("in")), { threshold: 0.12 });
    const watch = () => document.querySelectorAll(".reveal:not(.in)").forEach((el) => io.observe(el));
    watch();
    const mo = new MutationObserver(watch);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => { document.removeEventListener("pointermove", move); io.disconnect(); mo.disconnect(); };
  }, []);
}

const STEPS = [
  { ic: "8-K", h: "The filing sets the clock", p: "The agent finds the company's SEC 8-K (Item 2.02) and its exact acceptance time on EDGAR." },
  { ic: "$", h: "Close and open, from the source", p: "It takes the official close before the filing and the official open after it, from independent sources that must agree." },
  { ic: "⚖", h: "Posted with a bond", p: "The result goes onchain with hashed evidence and a bond. Anyone can re-check it and challenge it during the window." },
  { ic: "↘", h: "Collect in USDC or the stock", p: "Winners take the pool. Collect in USDC, or in the stock token itself at the official open." },
];

export default function Home() {
  const { markets, loading, deployed } = useMarkets();
  const now = useNow();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useFx();
  const live = [...markets].sort((a, b) => Number(a.status !== "Open") - Number(b.status !== "Open") || a.cutoff - b.cutoff);
  const onchain = new Set(markets.map((m) => `${m.ticker}@${m.cutoff}`));
  const soon = (calendar as any).markets.filter(
    (c: any) => !onchain.has(`${c.ticker}@${Math.floor(Date.parse(c.cutoff) / 1000)}`) && Date.parse(c.cutoff) / 1000 > now,
  );

  return (
    <>
      <style>{CSS}</style>
      <Hero markets={markets} now={now} />

      <section className="sec" id="markets">
        <div className="head reveal">
          <div>
            <div className="caps kicker">Markets</div>
            <h2 className="title">Next reports</h2>
          </div>
          <p className="muted small" style={{ maxWidth: 380, margin: 0 }}>Each market closes before the report and settles at the next official open. Pick the range you think the stock lands in.</p>
        </div>
        {!deployed && <div className="card muted small">Markets are being deployed to Base Sepolia.</div>}
        {loading && deployed && <div className="card muted small">Loading markets…</div>}
        <div className="grid">
          {live.map((m) => (
            <Link key={String(m.id)} href={`/m/${m.id}`} className="card reveal" style={{ display: "block", textDecoration: "none" }}>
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
              <div style={{ marginTop: 14 }}><GapChart ticker={m.ticker} impliedBps={m.impliedBps} height={90} /></div>
              <div className="tiny muted" style={{ marginTop: 10 }}>{m.status === "Open" && now < m.cutoff ? `Positions close ${fmtTime(m.cutoff)}, before the report` : `Positions closed ${fmtTime(m.cutoff)}`}</div>
            </Link>
          ))}
          {mounted && soon.map((c: any) => (
            <div key={c.ticker + c.cutoff} className="card reveal" style={{ opacity: 0.75 }}>
              <div className="row between">
                <div className="row"><span className="ticker">{c.ticker}</span><h2>{COMPANY[c.ticker] ?? c.ticker}</h2></div>
                <span className="status">{c.confirmed ? "Opens soon" : "Date unconfirmed"}</span>
              </div>
              <div style={{ marginTop: 14 }}><GapChart ticker={c.ticker} impliedBps={null} height={70} /></div>
              <div className="tiny muted" style={{ marginTop: 10 }}>
                {PRE_OPEN.has(c.ticker) ? "Reports before the open · positions close" : "Expected after the bell"} {fmtTime(Math.floor(Date.parse(c.cutoff) / 1000))} · history ±{((historyOf(c.ticker).avgAbsMoveBps ?? 0) / 100).toFixed(1)}%
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="sec" id="how">
        <div className="head reveal">
          <div>
            <div className="caps kicker">Settlement</div>
            <h2 className="title">No oracle. Evidence.</h2>
          </div>
          <p className="muted small" style={{ maxWidth: 380, margin: 0 }}>Only 14 tokenized stocks have a price feed. Whisper settles any of them from public records anyone can check.</p>
        </div>
        <div className="steps">
          {STEPS.map((s, i) => (
            <div key={s.h} className="card lift step reveal" style={{ transitionDelay: `${i * 0.08}s` }}>
              <div className="num">0{i + 1}</div>
              <div className="ic">{s.ic}</div>
              <h3>{s.h}</h3>
              <p>{s.p}</p>
            </div>
          ))}
        </div>
        <p className="foot" style={{ maxWidth: 720 }}>
          Test USDC on Base Sepolia only. Not available to US persons. Results are posted by a settler with a bond, open to dispute for a set window, and backed by evidence anyone can re-check.
        </p>
      </section>
    </>
  );
}
