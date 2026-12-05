// Deploys WhisperPaymaster on Base Sepolia and funds its EntryPoint deposit.
//   DEPLOYER_KEY=0x.. [FUND=0.01] [MAX_COST=0.002] npx tsx scripts/deploy-paymaster.ts
//   Top up later: FUND=0.01 npx tsx scripts/deploy-paymaster.ts (reuses the recorded paymaster)
import { readFileSync, writeFileSync } from "node:fs";
import { createPublicClient, createWalletClient, formatEther, http, parseEther, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";

const RPC = process.env.RPC ?? "https://sepolia.base.org";
const ENTRYPOINT_V06 = "0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789";
const account = privateKeyToAccount(process.env.DEPLOYER_KEY as Hex);
const PM = JSON.parse(readFileSync("artifacts/contracts/WhisperPaymaster.sol/WhisperPaymaster.json", "utf8"));

async function main() {
  const pub = createPublicClient({ chain: baseSepolia, transport: http(RPC) });
  const wallet = createWalletClient({ account, chain: baseSepolia, transport: http(RPC) });
  const file = `deployments/${baseSepolia.id}.json`;
  const d = JSON.parse(readFileSync(file, "utf8"));
  if (!d.paymaster) {
    const args = [ENTRYPOINT_V06, d.usdc, d.markets, d.desk, parseEther(process.env.MAX_COST ?? "0.002")];
    const hash = await wallet.deployContract({ abi: PM.abi, bytecode: PM.bytecode, args });
    const r = await pub.waitForTransactionReceipt({ hash });
    d.paymaster = r.contractAddress;
    writeFileSync(file, JSON.stringify(d, null, 2));
    console.log(`WhisperPaymaster ${d.paymaster} ${hash}`);
  }
  const value = parseEther(process.env.FUND ?? "0.01");
  if (value > 0n) {
    const hash = await wallet.writeContract({ address: d.paymaster, abi: PM.abi, functionName: "deposit", value });
    await pub.waitForTransactionReceipt({ hash });
    console.log(`deposit +${formatEther(value)} ${hash}`);
  }
  console.log("gas tank", formatEther((await pub.readContract({ address: d.paymaster, abi: PM.abi, functionName: "balance" })) as bigint), "ETH");
}
main().catch((e) => { console.error(e); process.exit(1); });
