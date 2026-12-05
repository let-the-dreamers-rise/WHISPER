// Shared by the paymaster service (app/api/paymaster) and the tests: the same call allowlist
// WhisperPaymaster enforces onchain, checked first so a wallet gets a clear error early.
import { decodeFunctionData, parseAbi, type Address, type Hex } from "viem";

export const ENTRYPOINT_V06 = "0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789" as const;

// Coinbase Smart Wallet entry points.
const walletAbi = parseAbi([
  "function execute(address target, uint256 value, bytes data)",
  "function executeBatch((address target, uint256 value, bytes data)[] calls)",
]);

/** True only if every call in the op goes to one of `allowed` and sends no ETH. */
export function callsAllowed(callData: Hex, allowed: Address[]): boolean {
  const ok = new Set(allowed.map((a) => a.toLowerCase()));
  try {
    const d = decodeFunctionData({ abi: walletAbi, data: callData });
    const calls = d.functionName === "execute"
      ? [{ target: d.args[0], value: d.args[1] }]
      : (d.args[0] as readonly { target: Address; value: bigint }[]);
    return calls.length > 0 && calls.every((c) => ok.has(c.target.toLowerCase()) && c.value === 0n);
  } catch {
    return false;
  }
}
