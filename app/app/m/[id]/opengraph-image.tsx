// Share card for X: the crowd's whisper against the company's history, or the settled result.
import { ImageResponse } from "next/og";
import { readWhispers } from "@/lib/server";
import { historyOf } from "@/lib/math";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Whisper market";

const NAMES: Record<string, string> = { AVGO: "Broadcom", ORCL: "Oracle", ADBE: "Adobe", CRM: "Salesforce", MRVL: "Marvell", NVDA: "Nvidia" };
const pct = (b: number) => `${b > 0 ? "+" : b < 0 ? "−" : ""}${Math.abs(b / 100).toFixed(1)}%`;

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [w] = await readWhispers(Number(id)).catch(() => []);
  const ticker = w?.ticker ?? "—";
  const h = historyOf(ticker);
  const recent = [...h.reports].sort((a, b) => a.reportedAt.localeCompare(b.reportedAt)).slice(-16);
  const max = Math.max(800, ...recent.map((r) => Math.abs(r.moveBps)));
  const result = w?.result?.moveBps;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#0a0b0d", color: "#eef0f3", padding: 64, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 30, fontWeight: 800 }}>
          <div style={{ width: 18, height: 18, borderRadius: 9, background: "#b9a6ff" }} />
          <div style={{ display: "flex" }}>whisper</div>
          <div style={{ marginLeft: "auto", fontSize: 24, color: "#8b929d", fontWeight: 500 }}>earnings gap markets on Base</div>
        </div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 20, marginTop: 40 }}>
          <div style={{ fontSize: 34, padding: "6px 16px", border: "2px solid #262a31", borderRadius: 12 }}>{ticker}</div>
          <div style={{ fontSize: 64, fontWeight: 800 }}>{NAMES[ticker] ?? ticker}</div>
        </div>
        <div style={{ display: "flex", gap: 28, marginTop: 36 }}>
          <div style={{ display: "flex", flexDirection: "column", background: "#191c21", borderRadius: 24, padding: "24px 32px", width: 340 }}>
            <div style={{ fontSize: 22, color: "#8b929d" }}>{result != null ? "ACTUAL GAP" : "CROWD WHISPERS"}</div>
            <div style={{ fontSize: 76, fontWeight: 800, color: result != null ? (result >= 0 ? "#2fd39b" : "#ff6b6b") : "#b9a6ff" }}>
              {result != null ? pct(result) : w?.impliedMoveBps ? `±${(w.impliedMoveBps / 100).toFixed(1)}%` : "—"}
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", background: "#191c21", borderRadius: 24, padding: "24px 32px", width: 340 }}>
            <div style={{ fontSize: 22, color: "#8b929d" }}>HISTORY SAYS</div>
            <div style={{ fontSize: 76, fontWeight: 800 }}>{`±${((h.avgAbsMoveBps ?? 0) / 100).toFixed(1)}%`}</div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, height: 180, flex: 1 }}>
            {recent.map((r) => (
              <div key={r.accession} style={{ display: "flex", flexDirection: "column", justifyContent: r.moveBps >= 0 ? "flex-end" : "flex-start", height: 180, width: 14 }}>
                <div style={{ height: (Math.abs(r.moveBps) / max) * 88, background: r.moveBps >= 0 ? "#2fd39b" : "#ff6b6b", borderRadius: 3, marginTop: r.moveBps >= 0 ? 0 : 90, marginBottom: r.moveBps >= 0 ? 90 : 0 }} />
              </div>
            ))}
          </div>
        </div>
        <div style={{ marginTop: "auto", fontSize: 24, color: "#8b929d" }}>
          Settled from the SEC 8-K and the official open · collect in USDC or the stock · test USDC, not for US persons
        </div>
      </div>
    ),
    size,
  );
}
