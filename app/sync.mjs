// Copies contract ABI, deployments, market calendar and earnings history into the app.
// Run from the repo root after deploying: node app/sync.mjs
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
const root = new URL("..", import.meta.url).pathname;
const out = new URL("./lib/generated/", import.meta.url).pathname;
const abi = JSON.parse(readFileSync(`${root}artifacts/contracts/WhisperMarkets.sol/WhisperMarkets.json`, "utf8")).abi;
// Only what the app calls, plus custom errors so reverts read clearly.
const USED = new Set(["marketCount", "getMarket", "impliedMoveBps", "getProposal", "disputeWindow", "bond", "positionsOf", "claimable", "position", "claim", "claimInStock", "finalize", "refundIfNoReport"]);
const strip = (o) => Array.isArray(o) ? o.map(strip) : o && typeof o === "object" ? Object.fromEntries(Object.entries(o).filter(([k]) => k !== "internalType").map(([k, v]) => [k, strip(v)])) : o;
const slim = strip(abi.filter((x) => (x.type === "function" && USED.has(x.name)) || x.type === "error"));
writeFileSync(`${out}abi.ts`, `export const marketsAbi = ${JSON.stringify(slim)} as const;\n`);
const deployments = {};
for (const f of readdirSync(`${root}deployments`)) if (f.endsWith(".json") && (process.env.LOCAL || f !== "31337.json")) deployments[f.replace(".json", "")] = JSON.parse(readFileSync(`${root}deployments/${f}`, "utf8"));
writeFileSync(`${out}deployments.json`, JSON.stringify(deployments, null, 1));
writeFileSync(`${out}history.json`, JSON.stringify(JSON.parse(readFileSync(`${root}agent/history.json`, "utf8"))));
writeFileSync(`${out}calendar.json`, readFileSync(`${root}agent/markets.json`));
console.log("synced", Object.keys(deployments));
// The newest posted result, baked in so the homepage hero plays instantly without waiting on an RPC.
const evDir = `${root}app/public/evidence`;
const ev = existsSync(evDir) ? readdirSync(evDir).filter((f) => f.endsWith(".json") && !f.startsWith("31337")) : [];
const newest = ev.map((f) => ({ f, e: JSON.parse(readFileSync(`${evDir}/${f}`, "utf8")) })).sort((a, b) => b.e.filing.acceptedAt - a.e.filing.acceptedAt)[0];
writeFileSync(`${out}last-gap.json`, JSON.stringify(newest ? {
  marketId: Number(newest.f.replace(".json", "").split("-")[1]), ticker: newest.e.ticker, prevClose: newest.e.prevClose, open: newest.e.open,
  moveBps: newest.e.moveBps, filedAt: newest.e.filing.acceptedAt, evidence: `/evidence/${newest.f}`, filing: newest.e.filing.url,
} : null));
