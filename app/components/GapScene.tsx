"use client";
// The overnight gap as a scene: the day's price line runs into the close, dissolves into the night
// (glyphs from the SEC filing drift down), and re-forms at the next open. Canvas 2D, DPR-aware, ~7s, then idles.
import { useEffect, useRef } from "react";

type Props = { prevClose: number; open: number; moveBps: number; filedLabel: string; accession: string; onLand?: () => void };

const GLYPHS = "0123456789.-+=%$*";
const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

export function GapScene({ prevClose, open, moveBps, filedLabel, accession, onLand }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const landed = useRef(false);
  const startAt = useRef(0);

  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext("2d")!;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let W = 0, H = 0, raf = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => {
      const r = cv.getBoundingClientRect();
      W = r.width; H = r.height;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(cv);

    const down = moveBps < 0;
    const gapCol = down ? [255, 95, 95] : [62, 230, 168];
    // Deterministic day-1 and day-2 wiggles so the line looks like a real tape.
    const noise = (i: number, seed: number) => Math.sin(i * 1.7 + seed) * 0.6 + Math.sin(i * 0.53 + seed * 2) * 0.9 + Math.sin(i * 3.1 + seed) * 0.25;
    const chars = (accession.replace(/\D/g, "") + GLYPHS).split("");
    const N = W < 600 ? 420 : 900;
    const parts = Array.from({ length: N }, (_, i) => ({
      k: Math.random(), // position along the night path, 0..1
      spread: (Math.random() - 0.5) * 2,
      speed: 0.6 + Math.random() * 0.8,
      ch: chars[i % chars.length],
      born: Math.random(),
      size: 8 + Math.random() * 5,
    }));

    const geo = () => {
      const xc = W * (W < 600 ? 0.3 : 0.28), xo = W * (W < 600 ? 0.8 : 0.74);
      const span = clamp(Math.abs(moveBps) / 1500, 0.16, 0.42) * H;
      const yc = down ? H * 0.3 : H * 0.7, yo = down ? yc + span : yc - span;
      return { xc, xo, yc, yo, x0: W * 0.02, x2: W * 0.98 };
    };

    const draw = (now: number) => {
      if (!startAt.current) startAt.current = now;
      const t = reduce ? 99 : (now - startAt.current) / 1000;
      const { xc, xo, yc, yo, x0, x2 } = geo();
      ctx.clearRect(0, 0, W, H);

      // Night band
      const nb = ease((t - 1.2) / 1.2);
      const g = ctx.createLinearGradient(xc, 0, xo, 0);
      g.addColorStop(0, "rgba(20,24,60,0)");
      g.addColorStop(0.15, `rgba(30,26,80,${0.35 * nb})`);
      g.addColorStop(0.85, `rgba(30,26,80,${0.35 * nb})`);
      g.addColorStop(1, "rgba(20,24,60,0)");
      ctx.fillStyle = g;
      ctx.fillRect(xc, 0, xo - xc, H);
      ctx.font = "600 10px 'JetBrains Mono', monospace";
      ctx.fillStyle = `rgba(154,160,174,${0.6 * nb})`;
      ctx.textAlign = "center";
      ctx.fillText("MARKET CLOSED", (xc + xo) / 2, 22);

      // Hairline grid
      ctx.strokeStyle = "rgba(255,255,255,0.045)";
      ctx.lineWidth = 1;
      for (let gx = 0; gx <= 6; gx++) { const x = Math.round((W / 6) * gx) + 0.5; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }

      // Day 1 line, drawn left to right into the close.
      const p1 = ease(t / 1.5);
      const steps = 60;
      ctx.beginPath();
      for (let i = 0; i <= steps * p1; i++) {
        const x = x0 + ((xc - x0) * i) / steps;
        const y = yc + noise(i, 1) * 7 * (1 - i / steps) - (1 - i / steps) * (down ? -14 : 14);
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.strokeStyle = "rgba(242,243,247,0.9)";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Close dot + label
      if (t > 1.4) {
        const a = ease((t - 1.4) / 0.4);
        ctx.fillStyle = `rgba(242,243,247,${a})`;
        ctx.beginPath(); ctx.arc(xc, yc, 4.5, 0, 7); ctx.fill();
        ctx.textAlign = "right";
        ctx.font = "600 11px 'JetBrains Mono', monospace";
        ctx.fillStyle = `rgba(242,243,247,${0.85 * a})`;
        ctx.fillText(`CLOSE $${prevClose.toFixed(2)}`, xc + 4, yc - 16);
        ctx.fillStyle = `rgba(154,160,174,${0.8 * a})`;
        ctx.fillText("4:00 PM ET", xc + 4, yc - 32);
      }

      // Filing pulse
      if (t > 2.2) {
        const xf = xc + (xo - xc) * 0.14, a = ease((t - 2.2) / 0.5);
        const ring = ((t - 2.2) % 1.6) / 1.6;
        ctx.strokeStyle = `rgba(194,178,255,${(1 - ring) * 0.7 * a})`;
        ctx.beginPath(); ctx.arc(xf, yc, 6 + ring * 26, 0, 7); ctx.stroke();
        ctx.fillStyle = `rgba(194,178,255,${a})`;
        ctx.beginPath(); ctx.arc(xf, yc, 3.5, 0, 7); ctx.fill();
        ctx.textAlign = "left";
        ctx.font = "600 11px 'JetBrains Mono', monospace";
        ctx.fillText("SEC 8-K FILED", xf + 14, yc - 16);
        ctx.fillStyle = `rgba(154,160,174,${0.8 * a})`;
        ctx.fillText(filedLabel, xf + 14, yc - 32);
      }

      // Night particles: glyphs flowing from the close to the open, narrowing as they converge.
      const flow = clamp((t - 2.4) / 2.6, 0, 1);
      if (t > 2.4) {
        ctx.textAlign = "center";
        for (const p of parts) {
          if (p.born > flow * 1.25) continue;
          const k = (p.k + (t * 0.05 * p.speed)) % 1;
          const bx = xc + (xo - xc) * k;
          const by = yc + (yo - yc) * (k * k * (3 - 2 * k));
          const w = Math.sin(k * Math.PI) * H * 0.16 * (1 - 0.5 * ease((t - 5) / 2));
          const y = by + p.spread * w;
          const settle = t > 5.2 ? 0.35 + 0.65 * (1 - ease((t - 5.2) / 2)) : 1;
          const alpha = Math.sin(k * Math.PI) * 0.75 * settle;
          const mix = k;
          const r = Math.round(194 + (gapCol[0] - 194) * mix), gg = Math.round(178 + (gapCol[1] - 178) * mix), b = Math.round(255 + (gapCol[2] - 255) * mix);
          ctx.fillStyle = `rgba(${r},${gg},${b},${alpha})`;
          ctx.font = `500 ${p.size}px 'JetBrains Mono', monospace`;
          ctx.fillText(p.ch, bx, y);
        }
      }

      // Open: dot, bracket, glow
      if (t > 5.0) {
        const a = ease((t - 5.0) / 0.6);
        if (!landed.current) { landed.current = true; onLand?.(); }
        const glow = ctx.createRadialGradient(xo, yo, 0, xo, yo, 140);
        glow.addColorStop(0, `rgba(${gapCol.join(",")},${0.28 * a})`);
        glow.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = glow;
        ctx.fillRect(xo - 160, yo - 160, 320, 320);
        // Bracket between close level and open level
        const bx = xo + 26;
        ctx.strokeStyle = `rgba(${gapCol.join(",")},${0.9 * a})`;
        ctx.setLineDash([4, 5]);
        ctx.beginPath(); ctx.moveTo(xc, yc); ctx.lineTo(bx + 8, yc); ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath(); ctx.moveTo(bx, yc); ctx.lineTo(bx, yc + (yo - yc) * a); ctx.stroke();
        ctx.fillStyle = `rgba(${gapCol.join(",")},${a})`;
        ctx.beginPath(); ctx.arc(xo, yo, 5.5, 0, 7); ctx.fill();
        const ring = ((t - 5.0) % 2) / 2;
        ctx.strokeStyle = `rgba(${gapCol.join(",")},${(1 - ring) * 0.6})`;
        ctx.beginPath(); ctx.arc(xo, yo, 6 + ring * 30, 0, 7); ctx.stroke();
        ctx.textAlign = "right";
        ctx.font = "600 11px 'JetBrains Mono', monospace";
        ctx.fillStyle = `rgba(242,243,247,${0.9 * a})`;
        ctx.fillText(`OPEN $${open.toFixed(2)}`, xo - 12, yo + (down ? 24 : -14));
        ctx.fillStyle = `rgba(154,160,174,${0.8 * a})`;
        ctx.fillText("9:30 AM ET", xo - 12, yo + (down ? 40 : -30));
      }

      // Day 2 line
      if (t > 5.6) {
        const p2 = ease((t - 5.6) / 1.4);
        ctx.beginPath();
        for (let i = 0; i <= steps * p2; i++) {
          const x = xo + ((x2 - xo) * i) / steps;
          const y = yo + noise(i, 4) * 6 * (i / steps);
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.strokeStyle = `rgba(${gapCol.join(",")},0.9)`;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    const replay = () => { startAt.current = 0; landed.current = false; };
    cv.addEventListener("click", replay);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); cv.removeEventListener("click", replay); };
  }, [prevClose, open, moveBps, filedLabel, accession, onLand]);

  return <canvas ref={ref} className="gapscene" aria-label={`Price closed at $${prevClose.toFixed(2)} and opened at $${open.toFixed(2)} after the earnings filing`} />;
}
