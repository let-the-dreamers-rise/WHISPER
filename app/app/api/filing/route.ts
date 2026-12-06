// Has the company filed its earnings 8-K yet? Reads SEC EDGAR for an 8-K with Item 2.02 accepted after `since`.
//   GET /api/filing?t=AVGO&since=1765398600
import { CIK } from "@/lib/config";

export const revalidate = 20;
const UA = "Whisper settler (+https://whisper-markets.vercel.app/how)";

export async function GET(req: Request) {
  const u = new URL(req.url);
  const t = (u.searchParams.get("t") ?? "").toUpperCase();
  const since = Number(u.searchParams.get("since")) || 0;
  const cik = CIK[t];
  if (!cik) return Response.json({ error: "unknown ticker" }, { status: 400 });
  try {
    const r = await fetch(`https://data.sec.gov/submissions/CIK${String(cik).padStart(10, "0")}.json`, { headers: { "User-Agent": UA, Accept: "application/json" }, next: { revalidate: 20 } });
    if (!r.ok) throw new Error(`SEC ${r.status}`);
    const f = (await r.json()).filings.recent;
    for (let i = 0; i < f.form.length; i++) {
      const at = Math.floor(Date.parse(f.acceptanceDateTime[i]) / 1000);
      if (at < since) break; // newest first
      if (f.form[i] === "8-K" && String(f.items[i]).split(",").includes("2.02")) {
        const acc = f.accessionNumber[i];
        return Response.json({
          filed: true, ticker: t, accession: acc, acceptedAt: at,
          url: `https://www.sec.gov/Archives/edgar/data/${cik}/${acc.replace(/-/g, "")}/${f.primaryDocument[i]}`,
        }, { headers: { "Cache-Control": "s-maxage=20" } });
      }
    }
    return Response.json({ filed: false, ticker: t, checkedAt: Math.floor(Date.now() / 1000) }, { headers: { "Cache-Control": "s-maxage=20" } });
  } catch (e: any) {
    return Response.json({ error: e?.message ?? "SEC unavailable" }, { status: 502 });
  }
}
