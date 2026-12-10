import { readFileSync } from "node:fs";
// Browser journeys against the real site (default) or a local build.
//   node --test e2e/                         # production
//   BASE_URL=http://localhost:3007 node --test e2e/
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";

const { chromium, devices } = createRequire(import.meta.url)("playwright");
const BASE = process.env.BASE_URL ?? "https://whisper-markets.vercel.app";
const TICKERS = ["CRM", "AVGO", "ADBE", "MU", "LULU", "CHWY", "NKE", "PL", "ORCL", "PLAY"];
// The first market still open for calls (journeys must not depend on today's date).
const openMarket = async () => {
  const { data } = await (await fetch(`${BASE}/api/whisper`)).json();
  const now = Date.now() / 1000;
  return data.filter((m) => m.status === "Open" && Date.parse(m.cutoff) / 1000 > now).sort((a, b) => Date.parse(a.cutoff) - Date.parse(b.cutoff))[0];
};
let browser;

before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function open(path, opts = {}) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(BASE + path, { waitUntil: "load" });
  return { page, ctx, errors };
}

test("homepage replays the newest real gap and has no script errors", async () => {
  const last = JSON.parse(readFileSync(new URL("../app/lib/generated/last-gap.json", import.meta.url), "utf8"));
  const { page, ctx, errors } = await open("/", { viewport: { width: 1280, height: 900 } });
  const shown = (Math.abs(last.moveBps) / 100).toFixed(1).replace(".", "\\.");
  await page.waitForFunction((re) => new RegExp(re).test(document.body.innerText), shown, { timeout: 20_000 });
  const text = await page.innerText("body");
  assert.ok(text.includes(last.ticker), last.ticker);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("the homepage lists every open market", async () => {
  const { page, ctx } = await open("/", { viewport: { width: 1280, height: 900 } });
  await page.waitForFunction((n) => document.querySelectorAll('a[href^="/m/"]').length >= n, 6, { timeout: 25_000 });
  const text = await page.innerText("body");
  for (const t of ["AVGO", "ADBE", "MU", "LULU", "CHWY", "NKE"]) assert.ok(text.includes(t), `${t} missing`);
  await ctx.close();
});

test("a market page shows crowd vs history and the ranges to back", async () => {
  const { page, ctx, errors } = await open("/m/2", { viewport: { width: 1280, height: 900 } });
  await page.waitForFunction(() => /HISTORY SAYS/i.test(document.body.innerText), null, { timeout: 25_000 });
  const text = await page.innerText("body");
  assert.match(text, /Broadcom/);
  assert.match(text, /±7\.8%/); // AVGO, last 12 reports
  assert.match(text, /How this settles/i);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("a pre-market reporter (Chewy) says positions close the evening before", async () => {
  const { page, ctx } = await open("/m/6", { viewport: { width: 1280, height: 900 } });
  await page.waitForFunction(() => /Chewy/.test(document.body.innerText), null, { timeout: 25_000 });
  const text = await page.innerText("body");
  if (/Positions close in/.test(text)) assert.match(text, /before the opening bell/);
  assert.doesNotMatch(text, /before the report after the bell/);
  await ctx.close();
});

test("the settled Salesforce market links to evidence that matches the onchain hash", async () => {
  const res = await fetch(`${BASE}/evidence/84532-1.json`);
  assert.equal(res.status, 200);
  const buf = Buffer.from(await res.arrayBuffer());
  assert.equal(createHash("sha256").update(buf).digest("hex"), "b30351c033bda325f7fab2da21df5be8517922ce687c5ff43ed3d1eac3676858");
  const e = JSON.parse(buf.toString());
  assert.equal(e.moveBps, -1036);
});

test("the public feed serves every market with crowd and history", async () => {
  const res = await fetch(`${BASE}/api/whisper`);
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
  const { data } = await res.json();
  assert.deepEqual(data.map((m) => m.ticker).sort(), [...TICKERS].sort());
  for (const m of data) {
    assert.ok(Array.isArray(m.buckets) && m.buckets.length >= 2, m.ticker);
    assert.ok(m.historyAvgMoveBps > 0, m.ticker);
    for (const b of m.buckets) assert.ok(b.historyHitRate >= 0 && b.historyHitRate <= 1);
  }
  const one = await (await fetch(`${BASE}/api/whisper?id=6`)).json();
  assert.equal(one.data[0].ticker, "CHWY");
});

test("the embed renders live cards inside shadow roots on a third-party page", async () => {
  const { page, ctx } = await open("/embed-demo.html", { viewport: { width: 1280, height: 900 } });
  await page.waitForFunction(() => {
    const hosts = [...document.querySelectorAll("div")].filter((d) => d.shadowRoot);
    return hosts.length >= 3 && hosts.every((h) => h.shadowRoot.querySelector("a.btn"));
  }, null, { timeout: 25_000 });
  const cards = await page.evaluate(() => [...document.querySelectorAll("div")].filter((d) => d.shadowRoot).map((h) => h.shadowRoot.textContent));
  assert.ok(cards.some((t) => t.includes("Adobe")));
  assert.ok(cards.every((t) => /Crowd expects/.test(t) && /History says/.test(t)));
  await ctx.close();
});

test("the gas sponsor refuses a call to a contract that isn't Whisper", async () => {
  const pre = await fetch(`${BASE}/api/paymaster`, { method: "OPTIONS" });
  assert.ok(pre.status < 300);
  const op = {
    sender: "0x0000000000000000000000000000000000000001", nonce: "0x0", initCode: "0x",
    // execute(0xdead…, 0, 0x) — target is not on the allowlist
    callData: "0xb61d27f6000000000000000000000000000000000000000000000000000000000000dead000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000600000000000000000000000000000000000000000000000000000000000000000",
    callGasLimit: "0x0", verificationGasLimit: "0x0", preVerificationGas: "0x0", maxFeePerGas: "0x0", maxPriorityFeePerGas: "0x0", paymasterAndData: "0x", signature: "0x",
  };
  const res = await fetch(`${BASE}/api/paymaster`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "pm_getPaymasterStubData", params: [op, "0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789", "0x14a34", {}] }),
  });
  const j = await res.json();
  assert.ok(j.error, "expected a refusal");
  assert.equal(j.result, undefined);
});

test("each market has a share image", async () => {
  const res = await fetch(`${BASE}/m/2/opengraph-image`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") ?? "", /image\/png/);
});

test("phone: home and market pages don't scroll sideways", async () => {
  for (const path of ["/", "/m/2"]) {
    const { page, ctx } = await open(path, { ...devices["iPhone 13"] });
    await page.waitForTimeout(4000);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(over <= 1, `${path} overflows by ${over}px`);
    await ctx.close();
  }
});

test("every app page loads with the nav and no script errors", async () => {
  for (const path of ["/markets", "/hedge", "/portfolio", "/live", "/results", "/leaders", "/calendar", "/developers", "/how"]) {
    const { page, ctx, errors } = await open(path, { viewport: { width: 1360, height: 900 } });
    await page.waitForSelector("h1", { timeout: 20_000 });
    assert.equal(await page.locator('nav[aria-label="Main"] a[aria-current="page"]').count(), 1, `${path} nav`);
    assert.deepEqual(errors, [], path);
    await ctx.close();
  }
});

test("markets: filter tabs and search narrow the list", async () => {
  const { page, ctx } = await open("/markets", { viewport: { width: 1360, height: 900 } });
  await page.waitForFunction(() => document.querySelectorAll(".grid3 > a").length > 0, null, { timeout: 25_000 });
  await page.click('.tabs button:has-text("All")');
  const all = await page.locator(".grid3 > a").count();
  assert.ok(all >= 7);
  await page.click('.tabs button:has-text("Settled")');
  assert.ok((await page.locator(".grid3 > a").count()) < all);
  await page.click('.tabs button:has-text("All")');
  await page.fill(".search", "nike");
  assert.equal(await page.locator(".grid3 > a").count(), 1);
  await ctx.close();
});

test("hedge: typing shares sizes a cover across reports", async () => {
  const { page, ctx } = await open("/hedge", { viewport: { width: 1360, height: 900 } });
  const t = (await openMarket()).ticker;
  await page.waitForSelector(`input[aria-label="${t} shares"]`, { timeout: 25_000 });
  await page.fill(`input[aria-label="${t} shares"]`, "10");
  await page.waitForTimeout(500);
  const stats = await page.innerText(".stats");
  const cost = Number(/COVER COSTS\s+(\d+)/i.exec(stats)?.[1]);
  assert.ok(cost > 0, stats);
  await ctx.close();
});

test("results: the browser re-hashes the evidence and it matches onchain", async () => {
  const { page, ctx } = await open("/results", { viewport: { width: 1360, height: 900 } });
  await page.click("text=Verify the evidence", { timeout: 25_000 });
  await page.waitForSelector("text=/matches the hash committed onchain/", { timeout: 15_000 });
  await ctx.close();
});

test("a market link can open a range with an amount filled in", async () => {
  const { page, ctx } = await open(`/m/${(await openMarket()).id}?b=1&amt=7`, { viewport: { width: 1360, height: 900 } });
  await page.waitForSelector(".sheet input.amt", { timeout: 25_000 });
  assert.equal(await page.inputValue(".sheet input.amt"), "7");
  await ctx.close();
});

test("live: a settled report walks through filing, result and settlement", async () => {
  const { page, ctx, errors } = await open("/live", { viewport: { width: 1360, height: 900 } });
  await page.click('.lpick button:has-text("CRM")', { timeout: 25_000 });
  await page.waitForSelector("text=/Result posted: −10\\.36%/", { timeout: 20_000 });
  assert.ok(await page.locator(".step.done").count() >= 5);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("the filing relay finds Salesforce's earnings 8-K on EDGAR", async () => {
  const j = await (await fetch(`${BASE}/api/filing?t=CRM&since=1796200000`)).json();
  assert.equal(j.filed, true);
  assert.equal(j.accession, "0001108524-26-000258");
});

test("lenders get a safe LTV through each open report", async () => {
  const res = await fetch(`${BASE}/api/risk`);
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
  const { data } = await res.json();
  assert.ok(data.length >= 2);
  for (const r of data) assert.ok(r.maxLtvThroughReport > 0.3 && r.maxLtvThroughReport < 0.95 && r.planForGapBps >= r.historyAvgGapBps, r.ticker);
});

test("the leaderboard is rebuilt from onchain events", async () => {
  const j = await (await fetch(`${BASE}/api/leaders`)).json();
  assert.ok(Array.isArray(j.leaders), JSON.stringify(j));
  assert.equal(typeof j.wallets, "number");
});
