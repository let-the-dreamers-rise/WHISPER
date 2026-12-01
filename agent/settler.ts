// Whisper settler: posts results with evidence, checks other people's results,
// and finalizes markets once the dispute window passes.
//   DEPLOYER_KEY=0x.. RPC=https://sepolia.base.org npx tsx agent/settler.ts once
//   ... npx tsx agent/settler.ts watch        (every 5 minutes)
// Evidence JSON is written to app/public/evidence/ and its sha256 goes onchain
// with the URL, so anyone can fetch it, hash it and re-run the checks.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import {
  createPublicClient, createWalletClient, http, maxUint256, parseAbi, stringToHex, type Address, type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia, hardhat } from "viem/chains";
import { Attribution } from "ox/erc8021";
import { buildEvidence, type Evidence } from "./evidence";

const RPC = process.env.RPC ?? "http://127.0.0.1:8545";
const account = privateKeyToAccount(process.env.DEPLOYER_KEY as Hex);
const EVIDENCE_BASE = process.env.EVIDENCE_BASE ?? "https://whisper-markets.vercel.app/evidence/";
const ALLOW_SINGLE = process.env.ALLOW_SINGLE_SOURCE === "1";
// Base Builder Code (ERC-8021): every settler transaction is attributed onchain.
const dataSuffix = process.env.BUILDER_CODE ? Attribution.toDataSuffix({ codes: [process.env.BUILDER_CODE] }) : undefined;

const abi = JSON.parse(readFileSync("artifacts/contracts/WhisperMarkets.sol/WhisperMarkets.json", "utf8")).abi;
const erc20 = parseAbi([
  "function approve(address,uint256) returns (bool)", "function allowance(address,address) view returns (uint256)",
  "function balanceOf(address) view returns (uint256)", "function faucet()",
]);
const STATUS = ["None", "Open", "Proposed", "Disputed", "Resolved", "Refunding"] as const;
const to1e8 = (x: number) => BigInt(Math.round(x * 1e8));

async function setup() {
  const pub = createPublicClient({ transport: http(RPC) });
  const chainId = await pub.getChainId();
  const chain = chainId === baseSepolia.id ? baseSepolia : { ...hardhat, id: chainId };
  const wallet = createWalletClient({ account, chain, transport: http(RPC) });
  const d = JSON.parse(readFileSync(`deployments/${chainId}.json`, "utf8"));
  return { pub, wallet, chainId, markets: d.markets as Address, usdc: d.usdc as Address };
}
type Ctx = Awaited<ReturnType<typeof setup>>;

async function tx(c: Ctx, address: Address, a: any, functionName: string, args: unknown[]) {
  const { request } = await c.pub.simulateContract({ account, address, abi: a, functionName, args, dataSuffix } as any);
  const hash = await c.wallet.writeContract(request as any);
  const r = await c.pub.waitForTransactionReceipt({ hash });
  console.log(`  ${functionName}(${args.slice(0, 1).join()}) ${r.status} ${hash}`);
  return hash;
}

async function ensureBond(c: Ctx) {
  const bond = (await c.pub.readContract({ address: c.markets, abi, functionName: "bond" })) as bigint;
  const bal = await c.pub.readContract({ address: c.usdc, abi: erc20, functionName: "balanceOf", args: [account.address] });
  if (bal < bond) await tx(c, c.usdc, erc20, "faucet", []);
  const allow = await c.pub.readContract({ address: c.usdc, abi: erc20, functionName: "allowance", args: [account.address, c.markets] });
  if (allow < bond) await tx(c, c.usdc, erc20, "approve", [c.markets, maxUint256]);
}

function saveEvidence(c: Ctx, id: bigint, e: Evidence) {
  const body = JSON.stringify(e, null, 2);
  const sha = createHash("sha256").update(body).digest("hex");
  const name = `${c.chainId}-${id}.json`;
  mkdirSync("app/public/evidence", { recursive: true });
  writeFileSync(`app/public/evidence/${name}`, body);
  return `${EVIDENCE_BASE}${name}#sha256=${sha}`;
}

/** Evidence is good enough to stake a bond on: sources agree, and the DEX price is not wildly off. */
function trustworthy(e: Evidence) {
  if (e.agreement === "disagree") return "price sources disagree";
  if (e.agreement === "single-source" && !ALLOW_SINGLE) return "only one price source answered";
  if (e.dex && Math.abs(e.dex.gapToOpenPct) > 15) return `DEX price ${e.dex.gapToOpenPct.toFixed(1)}% from the official open`;
  return null;
}

async function step(c: Ctx) {
  const count = (await c.pub.readContract({ address: c.markets, abi, functionName: "marketCount" })) as bigint;
  const window = (await c.pub.readContract({ address: c.markets, abi, functionName: "disputeWindow" })) as bigint;
  // chain time, not wall time: the contract judges deadlines by block.timestamp
  const t = Number((await c.pub.getBlock()).timestamp);
  const now = () => t;
  for (let id = 1n; id <= count; id++) {
    const [ticker, , cutoff, reportBy, settleBy, st] = (await c.pub.readContract({
      address: c.markets, abi, functionName: "getMarket", args: [id],
    })) as [string, Address, bigint, bigint, bigint, number];
    const status = STATUS[st];
    const tag = `#${id} ${ticker} ${status}`;

    if (status === "Open" && now() >= Number(cutoff)) {
      if (now() >= Number(settleBy)) { console.log(`${tag}: no result in time, opening refunds`); await tx(c, c.markets, abi, "refundIfNoReport", [id]); continue; }
      const e = await buildEvidence(ticker, Number(cutoff), Number(reportBy));
      if (!e) { console.log(`${tag}: no 8-K Item 2.02 yet or next open not printed`); continue; }
      const why = trustworthy(e);
      if (why) { console.log(`${tag}: holding back, ${why}`); continue; }
      const uri = saveEvidence(c, id, e);
      console.log(`${tag}: ${e.filing.accession} ${e.prevClose} -> ${e.open} = ${e.moveBps} bps (${e.agreement})`);
      await ensureBond(c);
      await tx(c, c.markets, abi, "propose", [
        id, stringToHex(e.filing.accession, { size: 32 }), BigInt(e.filing.acceptedAt), to1e8(e.prevClose), to1e8(e.open), uri,
      ]);
    } else if (status === "Proposed") {
      const p = (await c.pub.readContract({ address: c.markets, abi, functionName: "getProposal", args: [id] })) as any;
      if (now() >= Number(p.proposedAt + window)) { console.log(`${tag}: window passed, finalizing`); await tx(c, c.markets, abi, "finalize", [id]); continue; }
      if (p.proposer.toLowerCase() === account.address.toLowerCase()) continue;
      // Someone else posted. Re-check them against our own evidence.
      const e = await buildEvidence(ticker, Number(cutoff), Number(reportBy));
      if (!e || trustworthy(e)) continue;
      const theirs = Number(p.prevClose1e8) / 1e8, theirOpen = Number(p.open1e8) / 1e8;
      const off = (a: number, b: number) => Math.abs(a - b) / b > 0.0015;
      if (off(theirs, e.prevClose) || off(theirOpen, e.open)) {
        console.log(`${tag}: proposal ${theirs}/${theirOpen} does not match evidence ${e.prevClose}/${e.open}, disputing`);
        saveEvidence(c, id, e);
        await ensureBond(c);
        await tx(c, c.markets, abi, "dispute", [id, to1e8(e.prevClose), to1e8(e.open)]);
      }
    }
  }
}

async function main() {
  const c = await setup();
  console.log(`settler ${account.address} on ${c.chainId}${dataSuffix ? " with builder code" : ""}`);
  if (process.argv[2] === "watch") {
    for (;;) {
      await step(c).catch((e) => console.error("step failed:", e.shortMessage ?? e.message));
      await new Promise((r) => setTimeout(r, Number(process.env.EVERY ?? 300) * 1000));
    }
  } else await step(c);
}
main().catch((e) => { console.error(e); process.exit(1); });
