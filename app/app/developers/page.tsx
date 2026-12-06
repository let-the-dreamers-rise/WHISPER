"use client";
import { useEffect, useState } from "react";
import { COMPANY, deployment } from "@/lib/config";
import { useMarkets } from "@/lib/hooks";
import { APP_CSS, scanAddr } from "@/lib/ui";
import { PageHead } from "@/components/MarketCard";

/** For brokers, wallets, news sites and agents: the live feed, an embed builder, gasless staking, contracts. */
export default function DevelopersPage() {
  const { markets } = useMarkets();
  const [origin, setOrigin] = useState("https://whisper-markets.vercel.app");
  const [ticker, setTicker] = useState("AVGO");
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [width, setWidth] = useState(360);
  const [sample, setSample] = useState("Loading the live feed…");
  const [copied, setCopied] = useState<string | null>(null);
  useEffect(() => setOrigin(window.location.origin), []);
  useEffect(() => {
    fetch("/api/whisper?id=2").then((r) => r.json()).then((j) => {
      const m = j.data?.[0];
      if (m) m.buckets = m.buckets.slice(0, 2).concat([{ "…": `${m.buckets.length - 2} more ranges` }]);
      setSample(JSON.stringify({ ...j, data: [m] }, null, 2));
    }).catch(() => setSample("Feed unavailable right now."));
  }, []);
  const tickers = [...new Set(markets.map((m) => m.ticker))];
  const snippet = `<script src="${origin}/embed.js" data-ticker="${ticker}"${theme === "light" ? ' data-theme="light"' : ""}${width !== 360 ? ` data-width="${width}"` : ""}></script>`;
  const preview = `<!doctype html><html><body style="margin:0;padding:16px;background:${theme === "light" ? "#f4f5f8" : "#05060a"}">${snippet}</body></html>`;
  const copy = (k: string, t: string) => { navigator.clipboard?.writeText(t).then(() => { setCopied(k); setTimeout(() => setCopied(null), 1500); }); };
  const contracts = [
    ["WhisperMarkets", deployment?.markets, "markets, pools, propose / dispute / finalize, claims"],
    ["WhisperTimelock", (deployment as any)?.timelock, "24h public timelock: owner and dispute arbiter"],
    ["WhisperPaymaster", (deployment as any)?.paymaster, "ERC-4337 v0.6 paymaster with an onchain allowlist"],
    ["StockDesk", deployment?.desk, "pays winners in the stock at the settled open"],
    ["TestUSDC", deployment?.usdc, "faucet: 100 tUSDC every 12 hours"],
  ] as const;

  return (
    <div className="page">
      <style>{APP_CSS}</style>
      <PageHead kicker="Developers" title="Build on the earnings gap">
        Show the crowd&apos;s expected gap in your app, let your users hedge it without gas, or read every market from your own agent. All free, no key.
      </PageHead>

      <div className="sec2" style={{ marginTop: 8 }}>
        <h2>Embed builder</h2>
        <p className="lead">One script tag puts a live card with a “Hedge the gap” button on any page. It renders in a shadow root, so it can&apos;t break your styles and your styles can&apos;t break it.</p>
        <div className="two">
          <div className="card stack">
            <label className="small">Stock
              <select className="sel" style={{ display: "block", marginTop: 6, width: "100%" }} value={ticker} onChange={(e) => setTicker(e.target.value)}>
                {(tickers.length ? tickers : ["AVGO"]).map((t) => <option key={t} value={t}>{t} · {COMPANY[t] ?? t}</option>)}
              </select>
            </label>
            <div className="row" style={{ gap: 8 }}>
              <div className="tabs">{(["dark", "light"] as const).map((t) => <button key={t} className={theme === t ? "on" : ""} onClick={() => setTheme(t)}>{t}</button>)}</div>
              <label className="small row" style={{ gap: 8 }}>Width <input type="range" min={280} max={560} step={20} value={width} onChange={(e) => setWidth(Number(e.target.value))} /> <span className="mono">{width}px</span></label>
            </div>
            <pre className="code" style={{ whiteSpace: "pre-wrap", wordBreak: "break-all" }}>{snippet}</pre>
            <button className="btn primary" onClick={() => copy("snip", snippet)}>{copied === "snip" ? "Copied ✓" : "Copy snippet"}</button>
          </div>
          <div className="card" style={{ padding: 0, overflow: "hidden" }}>
            <iframe title="Embed preview" srcDoc={preview} style={{ width: "100%", height: 440, border: 0, display: "block" }} />
          </div>
        </div>
      </div>

      <div className="sec2">
        <h2>Live feed</h2>
        <p className="lead">Every market&apos;s crowd-implied move next to the stock&apos;s own history, per range. JSON, CORS open, cached 30 seconds.</p>
        <div className="two">
          <div className="stack">
            <pre className="code">{`GET ${origin}/api/whisper        # every market
GET ${origin}/api/whisper?id=2   # one market`}</pre>
            <pre className="code">{`const r = await fetch("${origin}/api/whisper");
const { data } = await r.json();
for (const m of data)
  console.log(m.ticker, m.impliedMoveBps, m.historyAvgMoveBps);`}</pre>
            <button className="btn" onClick={() => copy("js", `const r = await fetch("${origin}/api/whisper");\nconst { data } = await r.json();`)}>{copied === "js" ? "Copied ✓" : "Copy example"}</button>
          </div>
          <pre className="code" style={{ maxHeight: 420 }}>{sample}</pre>
        </div>
      </div>

      <div className="sec2">
        <h2>Earnings risk for lenders</h2>
        <p className="lead">A tokenized stock can&apos;t be liquidated while its market is shut, so an earnings gap lands on a lender all at once. This feed gives, for every report with an open market, the gap to plan for (the larger of the crowd&apos;s expected gap and the stock&apos;s 90th-percentile past gap) and the highest loan-to-value that would stay solvent through the open.</p>
        <pre className="code">{`GET ${origin}/api/risk
# maxLtvThroughReport = (1 - planForGap) x (1 - 5% liquidation penalty)`}</pre>
      </div>

      <div className="sec2">
        <h2>Gasless staking in your app</h2>
        <p className="lead">Batch faucet, approve and stake with ERC-5792 and point the paymaster capability at Whisper&apos;s ERC-7677 service. It sponsors only calls to Whisper contracts, checked onchain, so there is no key to share.</p>
        <pre className="code">{`await wallet.sendCalls({
  calls: [approve, position],
  capabilities: { paymasterService: { url: "${origin}/api/paymaster" } },
});`}</pre>
      </div>

      <div className="sec2">
        <h2>Contracts</h2>
        <p className="lead">Base Sepolia, all source-verified on Sourcify.</p>
        <div className="card" style={{ padding: "14px 10px", overflowX: "auto" }}>
          <table className="tbl">
            <tbody>
              {contracts.map(([n, a, d]) => (
                <tr key={n}><td><b>{n}</b><div className="tiny muted">{d}</div></td><td className="num"><a className="mono small" href={scanAddr(a)} target="_blank" rel="noreferrer">{a ? `${a.slice(0, 8)}…${a.slice(-6)}` : "—"} ↗</a></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
