"use client";
// First ten seconds: the latest real earnings gap plays out as a scene (close -> SEC filing -> open),
// the number lands, and the next report is one tap away.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { COMPANY } from "@/lib/config";
import { countdown, historyOf, pct, type Market } from "@/lib/math";
import baked from "@/lib/generated/last-gap.json";
import { GapScene } from "./GapScene";

const CSS = `
.hero2{position:relative;min-height:min(860px,calc(100svh - 72px));display:grid;grid-template-columns:minmax(400px,1.15fr) 1.45fr minmax(190px,0.5fr);grid-template-areas:'top stage stats' 'bottom stage stats';align-content:center;align-items:center;column-gap:8px;max-width:1240px;margin:0 auto;padding:24px 24px 40px}
.hero2 .copy{position:relative;z-index:2;grid-area:top;align-self:end}
.hero2 .copy2{grid-area:bottom;align-self:start;position:relative;z-index:2}
.hero2 .stage{grid-area:stage}
.hero2 .stats{grid-area:stats}
.hero2 .badge{display:inline-flex;align-items:center;gap:10px;padding:5px 14px 5px 5px;border-radius:999px;background:var(--panel-2);border:1px solid var(--line);font-size:13px;color:var(--muted);text-decoration:none;transition:border-color .2s}
.hero2 .badge:hover{border-color:var(--line-2)}
.hero2 .badge b{background:#fff;color:#07080c;border-radius:999px;padding:3px 10px;font-weight:600;font-size:12px}
.hero2 h1{font-size:clamp(44px,4.4vw,66px);line-height:.94;letter-spacing:-.035em;margin:22px 0 18px;font-weight:600}
.hero2 h1 .dim{color:transparent;-webkit-text-stroke:1.2px rgba(242,243,247,.55)}
.hero2 h1 .w{display:inline-block;opacity:0;transform:translateY(.35em);filter:blur(8px);animation:wordin .9s var(--ease) forwards}
@keyframes wordin{to{opacity:1;transform:none;filter:none}}
.hero2 .lede{font-size:17px;color:var(--muted);max-width:400px;margin:0 0 26px;line-height:1.55}
.hero2 .ctas{display:flex;gap:10px;flex-wrap:wrap}
.hero2 .nextline{margin-top:18px;font-size:13px;color:var(--faint);font-family:var(--mono)}
.hero2 .stage{position:relative;height:min(560px,62vh)}
.gapscene{position:absolute;inset:0;width:100%;height:100%;cursor:pointer}
.hero2 .stats{display:flex;flex-direction:column;gap:30px;z-index:2}
.hero2 .stat .n{font-family:var(--mono);font-size:clamp(30px,3vw,42px);font-weight:700;letter-spacing:-.04em;line-height:1}
.hero2 .stat .l{font-size:13px;color:var(--muted);margin-top:6px;line-height:1.35}
.hero2 .stat.big .n{font-size:clamp(40px,4.2vw,60px)}
.fadein{opacity:0;animation:fade2 1s var(--ease) forwards}
@keyframes fade2{to{opacity:1}}
@media (max-width:1020px){
  .hero2{grid-template-columns:1fr;grid-template-areas:'top' 'stage' 'stats' 'bottom';min-height:auto;padding:12px 16px 24px}
  .hero2 .copy2{margin-top:28px}
  .hero2 .stage{height:340px;margin:8px -16px 0}
  .hero2 .stats{display:grid;grid-template-columns:1fr 1fr;gap:20px 16px}
}
`;

function useCount(target: number, run: boolean, ms = 1100) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!run) return;
    let raf = 0;
    const s = performance.now();
    const tick = (n: number) => {
      const p = Math.min(1, (n - s) / ms);
      setV(target * (1 - Math.pow(1 - p, 4)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, run, ms]);
  return v;
}

const et = (t: number) =>
  new Date(t * 1000).toLocaleString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }).toUpperCase() + " ET";

export function Hero({ markets, now }: { markets: Market[]; now: number }) {
  const b = baked as any;
  const fallback = historyOf("AVGO").reports.slice().sort((x, y) => x.reportedAt.localeCompare(y.reportedAt)).at(-1)!;
  const g = b
    ? { ticker: b.ticker, prevClose: b.prevClose, open: b.open, moveBps: b.moveBps, filedAt: b.filedAt as number, evidence: b.evidence as string, accession: String(b.filing ?? "") }
    : { ticker: "AVGO", prevClose: fallback.prevClose, open: fallback.open, moveBps: fallback.moveBps, filedAt: Date.parse(fallback.reportedAt) / 1000, evidence: "", accession: fallback.accession };
  const [landed, setLanded] = useState(false);
  const onLand = useCallback(() => setLanded(true), []);
  const gap = useCount(g.moveBps, landed);

  const next = markets.filter((m) => m.status === "Open" && m.cutoff > now).sort((a, b) => a.cutoff - b.cutoff)[0];
  const nextT = next?.ticker ?? "AVGO";
  const nextAvg = historyOf(nextT).avgAbsMoveBps ?? 0;
  const day = new Date(g.filedAt * 1000 + 86400_000).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });
  const words = [["Earnings", "hit"], ["while", "the", "market"], ["sleeps."]];
  let wi = 0;

  return (
    <section className="hero2">
      <style>{CSS}</style>
      <div className="copy">
        <a className="badge" href={g.evidence || "#markets"} target={g.evidence ? "_blank" : undefined} rel="noreferrer">
          <b>Live</b> {COMPANY[g.ticker] ?? g.ticker} settled on Base · evidence ↗
        </a>
        <h1>
          {words.map((line, li) => (
            <span key={li} style={{ display: "block" }}>
              {line.map((w) => (
                <span key={w} className={`w ${li === 2 ? "dim" : ""}`} style={{ animationDelay: `${0.08 * wi++ + 0.1}s` }}>{w}&nbsp;</span>
              ))}
            </span>
          ))}
        </h1>
      </div>
      <div className="copy2">
        <p className="lede fadein" style={{ animationDelay: ".6s" }}>
          Companies report after the bell and the stock reprices overnight. Whisper lets you hedge or call that gap on Base, settled from the SEC filing and the official open. Collect in USDC or in the stock itself.
        </p>
        <div className="ctas fadein" style={{ animationDelay: ".8s" }}>
          <Link className="btn primary" href={next ? `/m/${next.id}#hedge` : "#markets"}>Hedge {COMPANY[nextT] ?? nextT} <span className="arrow">→</span></Link>
          <Link className="btn" href="#how">How it settles</Link>
        </div>
        {next && (
          <div className="nextline fadein" style={{ animationDelay: "1s" }}>
            {nextT} reports next · positions close in {countdown(next.cutoff, now)}
          </div>
        )}
      </div>

      <div className="stage">
        <GapScene prevClose={g.prevClose} open={g.open} moveBps={g.moveBps} filedLabel={et(g.filedAt)} accession={g.accession} onLand={onLand} />
      </div>

      <div className="stats">
        <div className="stat big">
          <div className="n" style={{ color: g.moveBps < 0 ? "var(--down)" : "var(--up)" }}>{landed ? pct(Math.round(gap)) : "0.0%"}</div>
          <div className="l">{COMPANY[g.ticker] ?? g.ticker} overnight, {day}</div>
        </div>
        <div className="stat fadein" style={{ animationDelay: "1.4s" }}>
          <div className="n">±{(nextAvg / 100).toFixed(1)}%</div>
          <div className="l">{COMPANY[nextT] ?? nextT}&apos;s average earnings gap</div>
        </div>
        <div className="stat fadein" style={{ animationDelay: "1.6s" }}>
          <div className="n">400+</div>
          <div className="l">tokenized stocks it can settle</div>
        </div>
        <div className="stat fadein" style={{ animationDelay: "1.8s" }}>
          <div className="n">0</div>
          <div className="l">price feeds needed</div>
        </div>
      </div>
    </section>
  );
}
