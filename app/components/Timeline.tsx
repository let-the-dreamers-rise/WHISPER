"use client";
import { useState } from "react";
import { hexToString } from "viem";
import { CIK, deployment } from "@/lib/config";
import { marketsAbi } from "@/lib/generated/abi";
import { bucketLabel, bucketOf, countdown, fmtTime, pct, usdc, type Market } from "@/lib/math";
import { errMsg, run } from "@/lib/tx";

const ZERO = "0x0000000000000000000000000000000000000000";

function Step({ state, title, children }: { state: "ok" | "now" | "todo"; title: string; children?: React.ReactNode }) {
  return (
    <li>
      <span className={`dot ${state === "ok" ? "ok" : state === "now" ? "now" : ""}`}>{state === "ok" ? "✓" : state === "now" ? "•" : ""}</span>
      <div>
        <div style={{ fontWeight: 600 }}>{title}</div>
        {children && <div className="small muted" style={{ marginTop: 2 }}>{children}</div>}
      </div>
    </li>
  );
}

export function Timeline({ market: m, proposal: p, disputeWindow, bond, now, onDone }: {
  market: Market; proposal: any; disputeWindow: number; bond: bigint; now: number; onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const posted = p && p.proposer !== ZERO;
  const closed = now >= m.cutoff;
  const windowEnds = posted ? Number(p.proposedAt) + disputeWindow : 0;
  const acc = posted ? hexToString(p.accession, { size: 32 }).replace(/\0/g, "") : "";
  const mv = posted ? Math.trunc(((Number(p.open1e8) - Number(p.prevClose1e8)) * 10_000) / Number(p.prevClose1e8)) : 0;
  const evidence = posted ? String(p.evidenceURI) : "";
  const evidenceUrl = evidence.split("#")[0];
  const sha = evidence.includes("#sha256=") ? evidence.split("#sha256=")[1] : null;
  const done = m.status === "Resolved" || m.status === "Refunding";

  const act = async (functionName: string) => {
    if (!deployment) return;
    setBusy(true);
    setErr(null);
    try {
      await run([{ address: deployment.markets, abi: marketsAbi, functionName, args: [m.id] }]);
      onDone();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ol className="timeline">
      <Step state={closed ? "ok" : "now"} title={closed ? "Positions closed" : `Positions close in ${countdown(m.cutoff, now)}`}>
        {fmtTime(m.cutoff)}
        {m.extensions > 0 && ` · report date moved ${m.extensions}×, positions stayed open`}
      </Step>
      <Step state={posted ? "ok" : closed ? "now" : "todo"} title="Earnings filed with the SEC">
        {posted ? (
          <>
            8-K Item 2.02 accepted {fmtTime(Number(p.reportAcceptedAt))} ·{" "}
            <a href={`https://www.sec.gov/Archives/edgar/data/${CIK[m.ticker]}/${acc.replaceAll("-", "")}/`} target="_blank" rel="noreferrer">{acc}</a>
          </>
        ) : (
          "The settler watches EDGAR for the 8-K. Only a filing after positions close counts."
        )}
      </Step>
      <Step state={posted ? "ok" : "todo"} title="Official close → next open">
        {posted ? (
          <span className="mono">
            ${(Number(p.prevClose1e8) / 1e8).toFixed(2)} → ${(Number(p.open1e8) / 1e8).toFixed(2)} ={" "}
            <b className={mv >= 0 ? "up" : "down"}>{pct(mv, 2)}</b> · {bucketLabel(m.edges, bucketOf(m.edges, mv))}
          </span>
        ) : (
          "Taken from at least two independent price sources that must agree within 0.15%."
        )}
      </Step>
      <Step
        state={done ? "ok" : posted ? "now" : "todo"}
        title={m.status === "Disputed" ? "Disputed: the arbiter is reviewing" : posted ? (now < windowEnds ? `Open to challenge for ${countdown(windowEnds, now)}` : "Challenge window over") : "Open to challenge"}
      >
        {posted ? (
          <>
            Posted with a {usdc(bond, 0)} tUSDC bond. Anyone who disagrees can match it and post their prices.{" "}
            {evidenceUrl && <a href={evidenceUrl} target="_blank" rel="noreferrer">Evidence</a>}
            {sha && <span className="mono tiny"> · sha256 {sha.slice(0, 10)}…</span>}
            {m.status === "Proposed" && now >= windowEnds && (
              <div style={{ marginTop: 8 }}>
                <button className="btn" disabled={busy} onClick={() => act("finalize")}>{busy ? "…" : "Settle it now"}</button>{" "}
                <span className="tiny">anyone can</span>
              </div>
            )}
          </>
        ) : (
          "Wrong results lose their bond to whoever proves them wrong."
        )}
      </Step>
      <Step
        state={done ? "ok" : "todo"}
        title={m.status === "Resolved" ? `Settled: ${bucketLabel(m.edges, m.winner)}` : m.status === "Refunding" ? "Refunds open" : "Settled"}
      >
        {m.status === "Refunding" ? (
          "Every stake can be collected back in full."
        ) : m.status === "Open" && now >= m.settleBy ? (
          <>
            No result arrived in time.{" "}
            <button className="btn" disabled={busy} onClick={() => act("refundIfNoReport")}>Open refunds</button>
          </>
        ) : m.status === "Resolved" ? (
          "Winners collect above, in USDC or in the stock."
        ) : (
          `If no report arrives by ${fmtTime(m.settleBy)}, everyone is refunded.`
        )}
      </Step>
      {err && (
        <li>
          <span />
          <div className="small down">{err}</div>
        </li>
      )}
    </ol>
  );
}
