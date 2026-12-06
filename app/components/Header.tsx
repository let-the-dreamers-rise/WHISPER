"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useAccount, useConnect, useDisconnect, useReadContract } from "wagmi";
import { deployment, usdcAbi } from "@/lib/config";
import { usdc } from "@/lib/math";
import { useNow } from "@/lib/hooks";
import { Attest } from "./Attest";
import { run } from "@/lib/tx";

const NAV = [["/markets", "Markets"], ["/hedge", "Hedge"], ["/portfolio", "Portfolio"], ["/live", "Live"], ["/results", "Results"], ["/leaders", "Leaders"], ["/calendar", "Calendar"], ["/developers", "Developers"], ["/how", "How it works"]] as const;
const TABS = [["/markets", "Markets", "◎"], ["/hedge", "Hedge", "⛨"], ["/live", "Live", "◉"], ["/portfolio", "Portfolio", "▤"], ["/leaders", "Leaders", "★"]] as const;
const TABS_CSS = `
.navlinks a.on{color:var(--text);background:var(--panel-2)}
@media (max-width:1180px){.navlinks a:nth-child(n+7){display:none}}
@media (max-width:900px){.navlinks a:nth-child(n+4){display:none}}
.tabbar{display:none}
@media (max-width:720px){
  .tabbar{display:grid;grid-template-columns:repeat(5,1fr);position:fixed;left:10px;right:10px;bottom:calc(10px + env(safe-area-inset-bottom));z-index:60;
    background:rgba(13,16,24,.86);backdrop-filter:blur(18px) saturate(1.4);-webkit-backdrop-filter:blur(18px) saturate(1.4);border:1px solid var(--line-2);border-radius:20px;padding:6px}
  .tabbar a{display:flex;flex-direction:column;align-items:center;gap:2px;padding:7px 0;border-radius:14px;font-size:10.5px;font-weight:500;color:var(--muted);text-decoration:none;transition:background .2s,color .2s}
  .tabbar a i{font-style:normal;font-size:16px;line-height:1}
  .tabbar a.on{color:var(--text);background:var(--panel-2)}
  body{padding-bottom:84px}
}
`;

export function Header() {
  const { address, isConnected } = useAccount();
  const { connect, connectors, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  const now = useNow(10_000);
  const bal = useReadContract({ address: deployment?.usdc, abi: usdcAbi, functionName: "balanceOf", args: address ? [address] : undefined, query: { enabled: !!address && !!deployment, refetchInterval: 6000 } });
  const last = useReadContract({ address: deployment?.usdc, abi: usdcAbi, functionName: "lastDrip", args: address ? [address] : undefined, query: { enabled: !!address && !!deployment } });
  const [dripping, setDripping] = useState(false);
  const canDrip = last.data !== undefined && now >= Number(last.data) + 12 * 3600;
  const path = usePathname() ?? "/";
  const on = (href: string) => path === href || (href === "/markets" && path.startsWith("/m/"));

  return (
    <header className="top">
      <div className="inner">
        <Link href="/" className="logo"><i />whisper</Link>
        <nav className="navlinks" aria-label="Main">
          {NAV.map(([href, label]) => <Link key={href} href={href} className={on(href) ? "on" : ""} aria-current={on(href) ? "page" : undefined}>{label}</Link>)}
        </nav>
        <span className="grow" />
        {isConnected && deployment && (
          <>
            <span className="mono small" title="Test USDC (no real value)">{bal.data !== undefined ? usdc(bal.data, 0) : "…"} <span className="muted">tUSDC</span></span>
            {canDrip && (
              <button className="btn" disabled={dripping} title="Claim 100 test USDC, gas paid by Whisper"
                onClick={async () => {
                  setDripping(true);
                  try { await run([{ address: deployment!.usdc, abi: usdcAbi, functionName: "faucet", args: [] }]); bal.refetch(); last.refetch(); } catch {} finally { setDripping(false); }
                }}>
                {dripping ? "…" : "+100"}
              </button>
            )}
          </>
        )}
        {isConnected ? (
          <button className="btn ghost small mono" onClick={() => disconnect()}>{address!.slice(0, 6)}…{address!.slice(-4)}</button>
        ) : (
          <button className="btn primary" disabled={isPending} onClick={() => connect({ connector: connectors[0] })}>
            {isPending ? "Opening…" : "Sign in"}
          </button>
        )}
      </div>
      {isConnected && <Attest />}
      <style>{TABS_CSS}</style>
      <nav className="tabbar" aria-label="App">
        {TABS.map(([href, label, icon]) => (
          <Link key={href} href={href} className={on(href) ? "on" : ""} aria-current={on(href) ? "page" : undefined}><i aria-hidden>{icon}</i>{label}</Link>
        ))}
      </nav>
    </header>
  );
}
