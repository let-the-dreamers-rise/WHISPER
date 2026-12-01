// Local demo: a crowd of throwaway traders backs every open market, roughly following each
// company's own history of earnings gaps. Local chain only.
import { createPublicClient, createWalletClient, http, parseAbi, maxUint256, keccak256, toHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { hardhat } from "viem/chains";
import { readFileSync } from "node:fs";
const d = JSON.parse(readFileSync("deployments/31337.json", "utf8"));
const abi = JSON.parse(readFileSync("artifacts/contracts/WhisperMarkets.sol/WhisperMarkets.json", "utf8")).abi;
const hist = JSON.parse(readFileSync("agent/history.json", "utf8")).data;
const erc = parseAbi(["function mintForTests(address,uint256)", "function approve(address,uint256) returns (bool)"]);
const pub = createPublicClient({ chain: hardhat, transport: http() });
const go = async (w: any, address: string, ab: any, functionName: string, args: unknown[]) => {
  const { request } = await pub.simulateContract({ account: w.account, address, abi: ab, functionName, args } as any);
  return pub.waitForTransactionReceipt({ hash: await w.writeContract(request) });
};
const count = (await pub.readContract({ address: d.markets, abi, functionName: "marketCount" })) as bigint;
const now = (await pub.getBlock()).timestamp;
for (let id = 1n; id <= count; id++) {
  const m = (await pub.readContract({ address: d.markets, abi, functionName: "getMarket", args: [id] })) as any[];
  if (Number(m[5]) !== 1 || m[2] <= now) continue;
  const edges = (m[7] as number[]).map(Number);
  const moves = hist[m[0]].reports.map((r: any) => r.moveBps);
  for (let i = 0; i < 9; i++) {
    const key = keccak256(toHex(`whisper-demo-${m[0]}-${i}`));
    const w = createWalletClient({ account: privateKeyToAccount(key), chain: hardhat, transport: http() });
    await pub.request({ method: "hardhat_setBalance" as any, params: [w.account.address, "0x8ac7230489e80000"] as any });
    await go(w, d.usdc, erc, "mintForTests", [w.account.address, 1000_000000n]);
    await go(w, d.usdc, erc, "approve", [d.markets, maxUint256]);
    const mv = moves[(i * 7) % moves.length];
    let b = 0; while (b < edges.length && mv >= edges[b]) b++;
    await go(w, d.markets, abi, "position", [id, b, BigInt(5 + ((i * 13) % 40)) * 1_000000n]);
  }
  console.log(`seeded #${id} ${m[0]}`, await pub.readContract({ address: d.markets, abi, functionName: "impliedMoveBps", args: [id] }), "bps implied");
}
