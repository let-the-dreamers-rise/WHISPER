"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { maxUint256 } from "viem";
import { useAccount, useConnect, useReadContract } from "wagmi";
import { COMPANY, deployment, mainnet, REAL_STOCKS, usdcAbi } from "@/lib/config";
import { marketsAbi } from "@/lib/generated/abi";
import { useMarkets, useNow } from "@/lib/hooks";
import { bucketLabel, bucketOf, countdown, hedgeMultiple, historyOf, usd, usdc } from "@/lib/math";
import { errMsg, run } from "@/lib/tx";
import { APP_CSS } from "@/lib/ui";
import { PageHead } from "@/components/MarketCard";

const b20 = [
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] },
] as const;

/**
 * Hedge every report at once. Reads the real Coinbase tokenized stocks the wallet holds on Base mainnet
 * (or shares typed in by hand, for stock held at a broker), prices them, and sizes a cover per report
 * that pays back a typical earnings drop. All covers go out in one gasless signature.
 */
export default function HedgePage() {
  const { address } = useAccount();
  const { connect, connectors, isPending } = useConnect();
  const { markets, loading } = useMarkets();
  const now = useNow();
  const live = markets.filter((m) => m.status === "Open" && now < m.cutoff);
  const tickers = [...new Set(live.map((m) => m.ticker))];
  const [held, setHeld] = useState<Record<string, number>>({});
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [price, setPrice] = useState<Record<string, number>>({});
  const [on, setOn] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const key = tickers.join(",");

  useEffect(() => {
    tickers.forEach((t) => {
      const tok = REAL_STOCKS[t];
      if (!tok || price[t]) return;
      fetch(`https://api.geckoterminal.com/api/v2/networks/base/tokens/${tok.toLowerCase()}`)
        .then((r) => r.json())
        .then((d) => { const p = Number(d?.data?.attributes?.price_usd); if (p > 0) setPrice((x) => ({ ...x, [t]: p })); })
        .catch(() => {});
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    if (!address) return;
    tickers.forEach((t) => {
      const tok = REAL_STOCKS[t];
      if (!tok) return;
      mainnet.readContract({ address: tok, abi: b20, functionName: "balanceOf", args: [address] })
        .then((b) => setHeld((x) => ({ ...x, [t]: Number(b) / 1e8 })))
        .catch(() => {});
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address, key]);

  const rows = useMemo(() => live.map((m) => {
    const h = historyOf(m.ticker);
    const px = price[m.ticker] ?? h.reports[0]?.open ?? 0;
    const shares = typed[m.ticker] !== undefined && typed[m.ticker] !== "" ? Number(typed[m.ticker]) || 0 : held[m.ticker] ?? 0;
    const value = shares * px;
    const typical = h.avgAbsMoveBps ?? 0;
    const down = bucketOf(m.edges, -typical);
    const { mult, fromHistory } = hedgeMultiple(m, down);
    const loss = (value * typical) / 10_000;
    const stake = mult > 1 && loss > 0 ? Math.max(1, Math.round(loss / (mult - 1))) : 0;
    return { m, px, shares, value, typical, down, mult, fromHistory, loss, stake, fromWallet: typed[m.ticker] === undefined && (held[m.ticker] ?? 0) > 0, live: !!price[m.ticker] };
  }), [live, price, typed, held]);

  const chosen = rows.filter((r) => r.stake > 0 && on[r.m.ticker + r.m.id] !== false);
  const total = chosen.reduce((a, r) => a + r.stake, 0);
  const exposure = rows.reduce((a, r) => a + r.value, 0);
  const risk = rows.reduce((a, r) => a + r.loss, 0);

  const bal = useReadContract({ address: deployment?.usdc, abi: usdcAbi, functionName: "balanceOf", args: address ? [address] : undefined, query: { enabled: !!address } });
  const allow = useReadContract({ address: deployment?.usdc, abi: usdcAbi, functionName: "allowance", args: address ? [address, deployment!.markets] : undefined, query: { enabled: !!address } });
  const drip = useReadContract({ address: deployment?.usdc, abi: usdcAbi, functionName: "lastDrip", args: address ? [address] : undefined, query: { enabled: !!address } });
  const units = BigInt(Math.round(total * 1e6));
  const canDrip = drip.data !== undefined && Number(drip.data) + 12 * 3600 <= now;
  const have = (bal.data ?? 0n) + (canDrip && (bal.data ?? 0n) < units ? 100_000_000n : 0n);

  async function coverAll() {
    if (!deployment || !chosen.length) return;
    setBusy(true); setMsg(null);
    try {
      const calls: any[] = [];
      if ((bal.data ?? 0n) < units && canDrip) calls.push({ address: deployment.usdc, abi: usdcAbi, functionName: "faucet", args: [] });
      if ((allow.data ?? 0n) < units) calls.push({ address: deployment.usdc, abi: usdcAbi, functionName: "approve", args: [deployment.markets, maxUint256] });
      for (const r of chosen) calls.push({ address: deployment.markets, abi: marketsAbi, functionName: "position", args: [r.m.id, r.down, BigInt(r.stake) * 1_000_000n] });
      await run(calls);
      setMsg({ ok: true, t: `Covered ${chosen.length} report${chosen.length === 1 ? "" : "s"} with ${total} tUSDC.` });
      bal.refetch(); allow.refetch(); drip.refetch();
    } catch (e) { setMsg({ ok: false, t: errMsg(e) }); } finally { setBusy(false); }
  }

  return (
    <div className="page">
      <style>{APP_CSS}</style>
      <PageHead kicker="Hedge" title="Cover your stocks through earnings">
        Whisper reads the Coinbase tokenized stocks in your wallet on Base, or the shares you type in, and sizes a cover for each report that pays back a typical drop.
      </PageHead>

      <div className="stats">
        <div className="card stat"><div className="caps">Exposed to a report</div><div className="v">{usd(exposure, 0)}</div><div className="tiny muted">{rows.filter((r) => r.value > 0).length} stock{rows.filter((r) => r.value > 0).length === 1 ? "" : "s"}</div></div>
        <div className="card stat"><div className="caps">Typical overnight hit</div><div className="v down">{usd(risk, 0)}</div><div className="tiny muted">avg gap × your position</div></div>
        <div className="card stat"><div className="caps">Cover costs</div><div className="v accent">{total}</div><div className="tiny muted">tUSDC, all reports</div></div>
        <div className="card stat"><div className="caps">Wallet</div><div className="v">{address ? (bal.data !== undefined ? usdc(bal.data, 0) : "…") : "—"}</div><div className="tiny muted">{address ? "tUSDC" : "not signed in"}</div></div>
      </div>

      {!address && (
        <div className="card row between wrap" style={{ marginBottom: 16 }}>
          <div className="small muted" style={{ maxWidth: 560 }}>Sign in and Whisper finds the tokenized stocks you hold on Base mainnet. You can also type shares you hold anywhere else.</div>
          <button className="btn primary" disabled={isPending} onClick={() => connect({ connector: connectors[0] })}>{isPending ? "Opening…" : "Sign in"}</button>
        </div>
      )}

      {loading && <div className="card muted small">Loading reports…</div>}
      {!loading && rows.length === 0 && <div className="card empty"><h3>No report is open right now</h3><p className="muted small">See the <Link href="/calendar">calendar</Link> for what opens next.</p></div>}

      {rows.length > 0 && (
        <div className="card" style={{ padding: "16px 10px", overflowX: "auto" }}>
          <table className="tbl">
            <thead><tr><th></th><th>Report</th><th>Shares</th><th className="num hide-sm">Value</th><th className="hide-sm">Cover</th><th className="num">Stake</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const k = r.m.ticker + r.m.id;
                return (
                  <tr key={k}>
                    <td><input type="checkbox" aria-label={`Cover ${r.m.ticker}`} disabled={!r.stake} checked={r.stake > 0 && on[k] !== false} onChange={(e) => setOn((x) => ({ ...x, [k]: e.target.checked }))} /></td>
                    <td>
                      <Link href={`/m/${r.m.id}`} style={{ textDecoration: "none" }}><span className="ticker">{r.m.ticker}</span> <span className="hide-sm">{COMPANY[r.m.ticker]}</span></Link>
                      <div className="tiny muted" style={{ marginTop: 4 }}>closes in {countdown(r.m.cutoff, now)} · typical gap ±{(r.typical / 100).toFixed(1)}%</div>
                    </td>
                    <td>
                      <input className="search" style={{ minWidth: 0, width: 110, padding: "7px 12px" }} inputMode="decimal" aria-label={`${r.m.ticker} shares`}
                        placeholder={r.fromWallet ? r.shares.toFixed(4) : "0"} value={typed[r.m.ticker] ?? ""}
                        onChange={(e) => setTyped((x) => ({ ...x, [r.m.ticker]: e.target.value.replace(/[^0-9.]/g, "") }))} />
                      {r.fromWallet && <div className="tiny up" style={{ marginTop: 4 }}>found in your wallet</div>}
                    </td>
                    <td className="num hide-sm">{r.value ? usd(r.value, 0) : "—"}<div className="tiny muted">{r.px ? `${usd(r.px)}${r.live ? " on Base" : " last open"}` : ""}</div></td>
                    <td className="hide-sm small">{r.stake ? <>{bucketLabel(r.m.edges, r.down)}<div className="tiny muted">{r.fromHistory ? "at history odds" : "pays"} ×{r.mult.toFixed(2)} → about {usd(r.stake * r.mult, 0)}</div></> : <span className="muted">enter shares</span>}</td>
                    <td className="num">{r.stake ? <b>{r.stake}</b> : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {msg && <div className={`card small ${msg.ok ? "up" : "down"}`} style={{ marginTop: 16 }}>{msg.t} {msg.ok && <Link href="/portfolio">See portfolio →</Link>}</div>}

      {rows.length > 0 && (
        <div className="card row between wrap" style={{ marginTop: 16 }}>
          <div className="small muted" style={{ maxWidth: 560 }}>
            {total > 0
              ? <>One signature covers {chosen.length} report{chosen.length === 1 ? "" : "s"}. Gas is on Whisper.{address && have < units ? " You need more test USDC than your wallet has; the faucet refills every 12 hours." : ""}</>
              : "Enter the shares you hold to size a cover."}
          </div>
          {address
            ? <button className="btn primary" disabled={busy || total === 0 || have < units} onClick={coverAll}>{busy ? "Confirm in wallet…" : `Cover ${chosen.length || ""} with ${total} tUSDC`}</button>
            : <button className="btn primary" disabled={isPending} onClick={() => connect({ connector: connectors[0] })}>Sign in to cover</button>}
        </div>
      )}

      <p className="foot" style={{ maxWidth: 720 }}>
        Sizing: typical gap = the stock&apos;s average absolute move over its last 12 reports. The cover backs the range a typical drop lands in, sized so the payout roughly equals that drop at today&apos;s odds. Where few people have staked yet, it uses the odds implied by how often past reports landed there; the real payout depends on the final pool. Test USDC on Base Sepolia only; holdings are read from Base mainnet and never moved. Not available to US persons.
      </p>
    </div>
  );
}
