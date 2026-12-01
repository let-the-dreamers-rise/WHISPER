// Copies contract ABI, deployments, market calendar and earnings history into the app.
// Run from the repo root after deploying: node app/sync.mjs
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
const root = new URL("..", import.meta.url).pathname;
const out = new URL("./lib/generated/", import.meta.url).pathname;
const abi = JSON.parse(readFileSync(`${root}artifacts/contracts/WhisperMarkets.sol/WhisperMarkets.json`, "utf8")).abi;
writeFileSync(`${out}abi.ts`, `export const marketsAbi = ${JSON.stringify(abi)} as const;\n`);
const deployments = {};
for (const f of readdirSync(`${root}deployments`)) if (f.endsWith(".json")) deployments[f.replace(".json", "")] = JSON.parse(readFileSync(`${root}deployments/${f}`, "utf8"));
writeFileSync(`${out}deployments.json`, JSON.stringify(deployments, null, 1));
writeFileSync(`${out}history.json`, readFileSync(`${root}agent/history.json`));
writeFileSync(`${out}calendar.json`, readFileSync(`${root}agent/markets.json`));
console.log("synced", Object.keys(deployments));
