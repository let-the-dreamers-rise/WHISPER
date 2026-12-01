"use client";
import { useEffect, useState } from "react";
import { useDisconnect } from "wagmi";

const KEY = "whisper.attest.v1";
/** Whisper is test-USDC only and closed to US persons, like Coinbase's tokenized stocks themselves. */
export function Attest() {
  const [show, setShow] = useState(false);
  const { disconnect } = useDisconnect();
  useEffect(() => {
    try { setShow(localStorage.getItem(KEY) !== "yes"); } catch { setShow(true); }
  }, []);
  if (!show) return null;
  return (
    <div className="scrim">
      <div className="modal stack">
        <h2>Before you play</h2>
        <p className="muted small">
          Whisper runs on Base Sepolia with test USDC. Nothing here has real value and nothing can be cashed out.
          Coinbase tokenized stocks are not offered to US persons, so neither is Whisper.
        </p>
        <p className="small">I confirm I am not a US person, I am not in a restricted region, and I understand this uses test funds only.</p>
        <button className="btn primary block" onClick={() => { try { localStorage.setItem(KEY, "yes"); } catch {} setShow(false); }}>I confirm</button>
        <button className="btn ghost block" onClick={() => disconnect()}>Leave</button>
      </div>
    </div>
  );
}
