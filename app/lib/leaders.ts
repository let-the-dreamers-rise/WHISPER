// Server-side: every wallet that has positioned on Whisper, rebuilt from the contract's own events.
import { createPublicClient, http, parseAbiItem, type Address } from "viem";
import { baseSepolia } from "viem/chains";
import deployments from "./generated/deployments.json";

const dep = (deployments as Record<string, { markets: Address; deployedAt: string }>)["84532"];
// The public Base RPC caps eth_getLogs at 200 blocks; PublicNode allows 50,000, so a week of history is ~6 calls.
const client = createPublicClient({ chain: baseSepolia, transport: http(process.env.LOGS_RPC ?? "https://base-sepolia-rpc.publicnode.com") });
const POSITIONED = parseAbiItem("event Positioned(uint256 indexed id, address indexed user, uint8 bucket, uint256 amount, uint256 bucketPool, uint256 total)");
const CLAIMED = parseAbiItem("event Claimed(uint256 indexed id, address indexed user, uint256 usdcOut, uint256 stockOut)");
const STEP = 45_000n;

export type Leader = { wallet: Address; staked: number; calls: number; markets: number; collected: number; first: number };

async function logs<T>(event: any): Promise<T[]> {
  const latest = await client.getBlockNumber();
  const ago = BigInt(Math.ceil((Date.now() - Date.parse(dep.deployedAt)) / 2000)) + 3_000n; // Base blocks are 2s
  const out: T[] = [];
  const ranges: [bigint, bigint][] = [];
  for (let from = latest > ago ? latest - ago : 0n; from <= latest; from += STEP + 1n) ranges.push([from, from + STEP > latest ? latest : from + STEP]);
  for (let i = 0; i < ranges.length; i += 6) {
    const got = await Promise.all(ranges.slice(i, i + 6).map(([fromBlock, toBlock]) => client.getLogs({ address: dep.markets, event, fromBlock, toBlock })));
    got.forEach((g) => out.push(...(g as T[])));
  }
  return out;
}

/** Everyone who has backed a range, ranked by tUSDC staked. Seed/test wallets of the deployer are left out. */
export async function readLeaders(): Promise<{ leaders: Leader[]; wallets: number; staked: number; positions: number }> {
  const [pos, claims] = await Promise.all([logs<any>(POSITIONED), logs<any>(CLAIMED)]);
  const by = new Map<string, Leader & { ids: Set<string> }>();
  const deployer = String((deployments as any)["84532"].deployer).toLowerCase();
  for (const l of pos) {
    const w = String(l.args.user).toLowerCase();
    if (w === deployer) continue;
    const r = by.get(w) ?? { wallet: l.args.user, staked: 0, calls: 0, markets: 0, collected: 0, first: Number(l.blockNumber), ids: new Set<string>() };
    r.staked += Number(l.args.amount) / 1e6;
    r.calls++;
    r.ids.add(String(l.args.id));
    r.markets = r.ids.size;
    by.set(w, r);
  }
  for (const l of claims) {
    const r = by.get(String(l.args.user).toLowerCase());
    if (r) r.collected += Number(l.args.usdcOut) / 1e6;
  }
  const leaders = [...by.values()].map(({ ids, ...r }) => r).sort((a, b) => b.staked - a.staked || a.first - b.first);
  return { leaders, wallets: leaders.length, staked: leaders.reduce((a, r) => a + r.staked, 0), positions: leaders.reduce((a, r) => a + r.calls, 0) };
}
