"use client";
import { getAccount, sendCalls, waitForCallsStatus, waitForTransactionReceipt, writeContract } from "@wagmi/core";
import type { Abi, Address } from "viem";
import { wagmiConfig } from "./config";

export type Call = { address: Address; abi: Abi | readonly unknown[]; functionName: string; args?: readonly unknown[] };

/**
 * One tap on a Coinbase Smart Wallet: faucet + approve + action go out as a single batched call
 * (EIP-5792), and Whisper's own paymaster (ERC-7677, /api/paymaster) pays the gas, so a new user
 * needs no ETH at all. Other wallets fall back to one transaction per call.
 */
export async function run(calls: Call[]) {
  const { connector } = getAccount(wagmiConfig);
  if (connector?.id === "coinbaseWalletSDK") {
    try {
      const { id } = await sendCalls(wagmiConfig, {
        calls: calls.map((c) => ({ to: c.address, abi: c.abi as Abi, functionName: c.functionName, args: c.args })) as any,
        capabilities: { paymasterService: { url: `${window.location.origin}/api/paymaster` } },
      });
      const s = await waitForCallsStatus(wagmiConfig, { id });
      if (s.status !== "success") throw new Error("Transaction failed");
      return;
    } catch (e: any) {
      if (!/not supported|unsupported|does not support/i.test(String(e?.message))) throw e;
    }
  }
  for (const c of calls) {
    const hash = await writeContract(wagmiConfig, c as any);
    const r = await waitForTransactionReceipt(wagmiConfig, { hash });
    if (r.status !== "success") throw new Error("Transaction reverted");
  }
}

export const errMsg = (e: any) =>
  (e?.shortMessage ?? e?.message ?? String(e)).replace(/^.*reverted with the following reason:\s*/s, "").split("\n")[0].slice(0, 140);
