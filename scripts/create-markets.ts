// Opens the earnings markets listed in agent/markets.json that are not open yet.
//   DEPLOYER_KEY=0x.. RPC=https://sepolia.base.org npx tsx scripts/create-markets.ts [TICKER ...]
// Once WhisperTimelock owns the markets contract, this schedules createMarket on the timelock
// instead (public, 24h ahead), and `... create-markets.ts execute TICKER` runs it once it's ready.
import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, encodeFunctionData, http, keccak256, stringToBytes, zeroHash, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia, hardhat } from "viem/chains";

const RPC = process.env.RPC ?? "http://127.0.0.1:8545";
const account = privateKeyToAccount(process.env.DEPLOYER_KEY as Hex);
const abi = JSON.parse(readFileSync("artifacts/contracts/WhisperMarkets.sol/WhisperMarkets.json", "utf8")).abi;
const cfg = JSON.parse(readFileSync(process.env.MARKETS_FILE ?? "agent/markets.json", "utf8")).markets as {
  ticker: string; cutoff: string; reportBy: string; settleBy: string; edges: number[]; feeBps: number;
}[];
const ts = (s: string) => BigInt(Math.floor(Date.parse(s) / 1000));

async function main() {
  const pub = createPublicClient({ transport: http(RPC) });
  const chainId = await pub.getChainId();
  const chain = chainId === baseSepolia.id ? baseSepolia : { ...hardhat, id: chainId };
  const wallet = createWalletClient({ account, chain, transport: http(RPC) });
  const d = JSON.parse(readFileSync(`deployments/${chainId}.json`, "utf8"));
  const markets = d.markets as Address;
  const execMode = process.argv[2] === "execute";
  const only = process.argv.slice(execMode ? 3 : 2);
  const owner = ((await pub.readContract({ address: markets, abi, functionName: "owner" })) as string).toLowerCase();
  const viaTimelock = !!d.timelock && owner === String(d.timelock).toLowerCase();
  const TL = viaTimelock ? JSON.parse(readFileSync("artifacts/contracts/Governance.sol/WhisperTimelock.json", "utf8")).abi : null;

  const count = (await pub.readContract({ address: markets, abi, functionName: "marketCount" })) as bigint;
  const open = new Set<string>();
  for (let i = 1n; i <= count; i++) {
    const m = (await pub.readContract({ address: markets, abi, functionName: "getMarket", args: [i] })) as any[];
    open.add(`${m[0]}@${m[2]}`);
  }
  const chainNow = (await pub.getBlock()).timestamp; // the contract checks cutoff against block time
  for (const c of cfg) {
    if (only.length && !only.includes(c.ticker)) continue;
    if (open.has(`${c.ticker}@${ts(c.cutoff)}`)) { console.log(`${c.ticker}: already open`); continue; }
    if (ts(c.cutoff) <= chainNow) { console.log(`${c.ticker}: cutoff passed, skipped`); continue; }
    const stock = d.stocks[c.ticker] as Address;
    if (!stock) { console.log(`${c.ticker}: no mirror stock deployed, skipped`); continue; }
    const args = [c.ticker, stock, ts(c.cutoff), ts(c.reportBy), ts(c.settleBy), c.edges, c.feeBps];
    let hash: Hex;
    if (viaTimelock) {
      const data = encodeFunctionData({ abi, functionName: "createMarket", args } as any);
      const salt = keccak256(stringToBytes(`whisper-market-${c.ticker}-${c.cutoff}`));
      const op = [markets, 0n, data, zeroHash, salt] as const;
      if (execMode) {
        hash = await wallet.writeContract({ address: d.timelock, abi: TL, functionName: "execute", args: op } as any);
      } else {
        const delay = (await pub.readContract({ address: d.timelock, abi: TL, functionName: "getMinDelay" })) as bigint;
        if (ts(c.cutoff) <= chainNow + delay) { console.log(`${c.ticker}: cutoff is inside the timelock delay, skipped`); continue; }
        hash = await wallet.writeContract({ address: d.timelock, abi: TL, functionName: "schedule", args: [...op, delay] } as any);
        console.log(`${c.ticker}: scheduled; run with 'execute ${c.ticker}' after ${new Date(Number(chainNow + delay) * 1000).toISOString()}`);
      }
    } else {
      hash = await wallet.writeContract({ address: markets, abi, functionName: "createMarket", args } as any);
    }
    const r = await pub.waitForTransactionReceipt({ hash });
    console.log(`${c.ticker}: ${r.status} ${hash}`);
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
