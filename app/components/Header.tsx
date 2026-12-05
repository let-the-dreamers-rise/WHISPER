"use client";
import Link from "next/link";
import { useState } from "react";
import { useAccount, useConnect, useDisconnect, useReadContract } from "wagmi";
import { deployment, usdcAbi } from "@/lib/config";
import { usdc } from "@/lib/math";
import { useNow } from "@/lib/hooks";
import { Attest } from "./Attest";
import { run } from "@/lib/tx";

export function Header() {
  const { address, isConnected } = useAccount();
  const { connect, connectors, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  const now = useNow(10_000);
  const bal = useReadContract({ address: deployment?.usdc, abi: usdcAbi, functionName: "balanceOf", args: address ? [address] : undefined, query: { enabled: !!address && !!deployment, refetchInterval: 6000 } });
  const last = useReadContract({ address: deployment?.usdc, abi: usdcAbi, functionName: "lastDrip", args: address ? [address] : undefined, query: { enabled: !!address && !!deployment } });
  const [dripping, setDripping] = useState(false);
  const canDrip = last.data !== undefined && now >= Number(last.data) + 12 * 3600;

  return (
    <header className="top">
      <div className="inner">
        <Link href="/" className="logo"><i />whisper</Link>
        <nav className="navlinks">
          <Link href="/#markets">Markets</Link>
          <Link href="/#how">How it settles</Link>
          <a href="/api/whisper" target="_blank" rel="noreferrer">Feed API</a>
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
    </header>
  );
}
