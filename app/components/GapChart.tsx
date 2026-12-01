"use client";
import { historyOf, pct } from "@/lib/math";

/** Every earnings gap this company has had (SEC 8-K timing, official close → next open), with the crowd's whisper overlaid. */
export function GapChart({ ticker, impliedBps, height = 150, result }: { ticker: string; impliedBps: number | null; height?: number; result?: number | null }) {
  const h = historyOf(ticker);
  const reports = [...h.reports].sort((a, b) => a.reportedAt.localeCompare(b.reportedAt));
  if (!reports.length) return null;
  const all = reports.map((r) => r.moveBps).concat(impliedBps ?? 0, result ?? 0);
  const max = Math.max(800, ...all.map(Math.abs)) * 1.1;
  const W = 340, H = height, mid = H / 2;
  const n = reports.length + (result != null ? 1 : 0);
  const step = W / n;
  const y = (bps: number) => mid - (bps / max) * (H / 2 - 6);
  const avg = h.avgAbsMoveBps ?? 0;

  return (
    <figure style={{ margin: 0 }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`${ticker} earnings gaps over five years`}>
        <rect x="0" y={y(avg)} width={W} height={y(-avg) - y(avg)} fill="var(--muted)" opacity="0.07" />
        <line x1="0" x2={W} y1={mid} y2={mid} stroke="var(--line)" />
        {reports.map((r, i) => {
          const top = Math.min(y(r.moveBps), mid);
          return (
            <rect key={r.accession} x={i * step + step * 0.18} width={step * 0.64} y={top} height={Math.max(1, Math.abs(y(r.moveBps) - mid))} rx="1.5"
              fill={r.moveBps >= 0 ? "var(--up)" : "var(--down)"} opacity="0.75">
              <title>{`${r.reportedAt.slice(0, 10)}: ${pct(r.moveBps)} ($${r.prevClose} → $${r.open})`}</title>
            </rect>
          );
        })}
        {result != null && (
          <rect x={reports.length * step + step * 0.1} width={step * 0.8} y={Math.min(y(result), mid)} height={Math.max(2, Math.abs(y(result) - mid))} rx="2" fill="var(--accent)" />
        )}
        {impliedBps != null && impliedBps > 0 && (
          <g stroke="var(--accent)" strokeDasharray="4 3" strokeWidth="1.5">
            <line x1="0" x2={W} y1={y(impliedBps)} y2={y(impliedBps)} />
            <line x1="0" x2={W} y1={y(-impliedBps)} y2={y(-impliedBps)} />
          </g>
        )}
      </svg>
      <figcaption className="row between tiny muted" style={{ marginTop: 6 }}>
        <span>{reports[0].reportedAt.slice(0, 4)}</span>
        <span>
          <span style={{ display: "inline-block", width: 10, height: 2, background: "var(--accent)", verticalAlign: "middle" }} /> crowd ±{(Number(impliedBps ?? 0) / 100).toFixed(1)}%
          {"  ·  "}
          <span style={{ display: "inline-block", width: 10, height: 8, background: "var(--muted)", opacity: 0.3, verticalAlign: "middle" }} /> avg ±{(avg / 100).toFixed(1)}%
        </span>
        <span>{result != null ? "this one" : "last"}</span>
      </figcaption>
    </figure>
  );
}
