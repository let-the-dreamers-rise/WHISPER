// Opens the earnings markets listed in agent/markets.json that are not open yet.
//   DEPLOYER_KEY=0x.. RPC=https://sepolia.base.org npx tsx scripts/create-markets.ts [TICKER ...]
import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, http, type Address, type Hex } from "viem";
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
  const only = process.argv.slice(2);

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
    const hash = await wallet.writeContract({
      address: markets, abi, functionName: "createMarket",
      args: [c.ticker, stock, ts(c.cutoff), ts(c.reportBy), ts(c.settleBy), c.edges, c.feeBps],
    } as any);
    const r = await pub.waitForTransactionReceipt({ hash });
    console.log(`${c.ticker}: ${r.status} ${hash}`);
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
