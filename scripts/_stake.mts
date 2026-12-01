// Rehearsal traders (throwaway local keys, funded with hardhat_setBalance). `claim` mode collects winnings.
import { createPublicClient, createWalletClient, http, parseAbi, maxUint256, formatUnits } from "viem";
import { privateKeyToAccount } from "viem/accounts"; import { hardhat } from "viem/chains"; import { readFileSync } from "node:fs";
const d = JSON.parse(readFileSync("deployments/31337.json", "utf8"));
const abi = JSON.parse(readFileSync("artifacts/contracts/WhisperMarkets.sol/WhisperMarkets.json", "utf8")).abi;
const erc = parseAbi(["function mintForTests(address,uint256)", "function approve(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)"]);
const pub = createPublicClient({ chain: hardhat, transport: http() });
const traders = [
  { key: "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d", bucket: 1, usdc: 30 }, // -10%..-5%
  { key: "0x5de4111afa1a4b94908f83536e1d4bae1e0ae0c4c1c88b8b5b7f73e2ffd0c3b8", bucket: 2, usdc: 50 }, // -5%..0
  { key: "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6", bucket: 3, usdc: 20 }, // 0..+5%
] as const;
const go = async (w: any, address: string, ab: any, functionName: string, args: unknown[]) => {
  const { request } = await pub.simulateContract({ account: w.account, address, abi: ab, functionName, args } as any);
  return pub.waitForTransactionReceipt({ hash: await w.writeContract(request) });
};
for (const t of traders) {
  const w = createWalletClient({ account: privateKeyToAccount(t.key), chain: hardhat, transport: http() });
  await pub.request({ method: "hardhat_setBalance" as any, params: [w.account.address, "0x8ac7230489e80000"] as any });
  if (process.argv[2] === "claim") {
    const c = (await pub.readContract({ address: d.markets, abi, functionName: "claimable", args: [1n, w.account.address] })) as bigint;
    if (c > 0n) await go(w, d.markets, abi, "claim", [1n]);
    console.log(`  trader bucket ${t.bucket} staked ${t.usdc} -> claimed ${formatUnits(c, 6)} tUSDC`);
    continue;
  }
  await go(w, d.usdc, erc, "mintForTests", [w.account.address, 1000_000000n]);
  await go(w, d.usdc, erc, "approve", [d.markets, maxUint256]);
  await go(w, d.markets, abi, "position", [1n, t.bucket, BigInt(t.usdc) * 1_000000n]);
}
if (process.argv[2] !== "claim")
  console.log("  crowd's implied move:", await pub.readContract({ address: d.markets, abi, functionName: "impliedMoveBps", args: [1n] }), "bps");
