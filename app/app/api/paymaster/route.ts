// Whisper's ERC-7677 paymaster service. Coinbase Smart Wallet asks it to sponsor gas; it answers
// with WhisperPaymaster, which checks onchain that every call goes to Whisper's own contracts.
// No secret key and no third-party paymaster: the rule lives in the contract, not on this server.
import type { Address } from "viem";
import { deployment } from "@/lib/config";
import { callsAllowed, ENTRYPOINT_V06 } from "@/lib/paymaster-core";

export const dynamic = "force-dynamic";
const CHAIN_ID = 84532;
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type" };

const reply = (id: unknown, body: object) => Response.json({ jsonrpc: "2.0", id, ...body }, { headers: CORS });
const fail = (id: unknown, message: string, code = -32602) => reply(id, { error: { code, message } });

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function POST(req: Request) {
  let rpc: any;
  try { rpc = await req.json(); } catch { return fail(null, "bad json", -32700); }
  const { id, method, params } = rpc ?? {};
  const pm = (deployment as any)?.paymaster as Address | undefined;
  if (!pm) return fail(id, "sponsorship is off", -32000);
  if (method !== "pm_getPaymasterStubData" && method !== "pm_getPaymasterData") return fail(id, "method not found", -32601);

  const [op, entryPoint, chainId] = (params ?? []) as [{ callData?: `0x${string}` }, string, string];
  if (String(entryPoint).toLowerCase() !== ENTRYPOINT_V06.toLowerCase()) return fail(id, "only EntryPoint v0.6");
  if (Number(chainId) !== CHAIN_ID) return fail(id, "only Base Sepolia");
  const d = deployment!;
  if (!op?.callData || !callsAllowed(op.callData, [d.usdc, d.markets, d.desk])) return fail(id, "Whisper only sponsors calls to its own contracts");

  // The contract needs nothing beyond its address, so the stub is already final.
  const result = { paymasterAndData: pm, sponsor: { name: "Whisper" }, isFinal: true };
  return reply(id, { result: method === "pm_getPaymasterStubData" ? result : { paymasterAndData: pm } });
}
