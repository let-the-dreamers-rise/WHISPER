// Hands WhisperMarkets to a public timelock: the timelock becomes the arbiter now, and the owner
// once the queued acceptOwnership() executes after the delay (anyone may execute it).
//   DEPLOYER_KEY=0x.. RPC=https://sepolia.base.org npx tsx scripts/govern.ts          # deploy + queue
//   DEPLOYER_KEY=0x.. RPC=https://sepolia.base.org npx tsx scripts/govern.ts execute  # after the delay
import { readFileSync, writeFileSync } from "node:fs";
import { createPublicClient, createWalletClient, encodeFunctionData, http, keccak256, stringToBytes, zeroHash, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";

const RPC = process.env.RPC ?? "https://sepolia.base.org";
const DELAY = BigInt(process.env.DELAY ?? 86400);
const account = privateKeyToAccount(process.env.DEPLOYER_KEY as Hex);
const art = (p: string) => JSON.parse(readFileSync(`artifacts/contracts/${p}`, "utf8"));
const TL = art("Governance.sol/WhisperTimelock.json");
const WM = art("WhisperMarkets.sol/WhisperMarkets.json");
const SALT = keccak256(stringToBytes("whisper-accept-ownership-v1"));

async function main() {
  const pub = createPublicClient({ chain: baseSepolia, transport: http(RPC) });
  const wallet = createWalletClient({ account, chain: baseSepolia, transport: http(RPC) });
  const file = `deployments/${baseSepolia.id}.json`;
  const d = JSON.parse(readFileSync(file, "utf8"));
  const markets = d.markets as Address;
  const send = async (req: any) => {
    const hash = await wallet.writeContract(req);
    const r = await pub.waitForTransactionReceipt({ hash });
    if (r.status !== "success") throw new Error(`reverted ${hash}`);
    console.log(`  ${req.functionName} ${hash}`);
    return hash;
  };
  const accept = encodeFunctionData({ abi: WM.abi, functionName: "acceptOwnership" });

  if (process.argv[2] === "execute") {
    await send({ address: d.timelock, abi: TL.abi, functionName: "execute", args: [markets, 0n, accept, zeroHash, SALT] });
    console.log("owner now", await pub.readContract({ address: markets, abi: WM.abi, functionName: "owner" }));
    return;
  }

  if (!d.timelock) {
    const hash = await wallet.deployContract({ abi: TL.abi, bytecode: TL.bytecode, args: [DELAY, [account.address], ["0x0000000000000000000000000000000000000000"]] } as any);
    const r = await pub.waitForTransactionReceipt({ hash });
    d.timelock = r.contractAddress;
    d.timelockDelay = Number(DELAY);
    writeFileSync(file, JSON.stringify(d, null, 2));
    console.log(`WhisperTimelock ${d.timelock} (delay ${DELAY}s) ${hash}`);
  }
  await send({ address: markets, abi: WM.abi, functionName: "setArbiter", args: [d.timelock] });
  await send({ address: markets, abi: WM.abi, functionName: "transferOwnership", args: [d.timelock] });
  await send({ address: d.timelock, abi: TL.abi, functionName: "schedule", args: [markets, 0n, accept, zeroHash, SALT, DELAY] });
  const at = Number((await pub.getBlock()).timestamp) + Number(DELAY);
  console.log(`acceptOwnership executable after ${new Date(at * 1000).toISOString()}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
