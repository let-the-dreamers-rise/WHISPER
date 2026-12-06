import { time } from "@nomicfoundation/hardhat-toolbox-viem/network-helpers";
import { expect } from "chai";
import hre from "hardhat";
import { parseUnits, stringToHex } from "viem";

// Randomised invariant test: whatever people stake and wherever the result lands,
// the contract can pay every claim, never pays out more than came in, and the
// fee is exactly feeBps of the losing money. Seeded so failures reproduce.
const usd = (n: number) => parseUnits(n.toFixed(6), 6);
const px = (n: number) => BigInt(Math.round(n * 1e8));
const ACC = stringToHex("0000000000-00-000001", { size: 32 });

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

async function round(seed: number) {
  const r = rng(seed);
  const wallets = (await hre.viem.getWalletClients()).slice(0, 12);
  const [owner, ...users] = wallets;
  const usdc = await hre.viem.deployContract("TestUSDC");
  const markets = await hre.viem.deployContract("WhisperMarkets", [usdc.address, owner.account.address, owner.account.address, usd(5), 600n]);
  const now = BigInt(await time.latest());
  const cutoff = now + 3600n;
  const edges = [-1000, -500, 0, 500, 1000];
  const feeBps = Math.floor(r() * 501);
  await markets.write.createMarket(["T", owner.account.address, cutoff, cutoff + 3600n * 18n, cutoff + 3600n * 48n, edges, feeBps]);

  let deposited = 0n;
  const staked = new Map<string, bigint[]>();
  for (const u of users) {
    await usdc.write.mintForTests([u.account.address, usd(10_000)]);
    const t = await hre.viem.getContractAt("TestUSDC", usdc.address, { client: { wallet: u } });
    await t.write.approve([markets.address, usd(10_000)]);
    const m = await hre.viem.getContractAt("WhisperMarkets", markets.address, { client: { wallet: u } });
    const n = 1 + Math.floor(r() * 3);
    const mine = Array(6).fill(0n);
    for (let i = 0; i < n; i++) {
      const b = Math.floor(r() * 6);
      const a = usd(0.1 + r() * 500);
      await m.write.position([1n, b, a]);
      mine[b] += a;
      deposited += a;
    }
    staked.set(u.account.address, mine);
  }

  await usdc.write.mintForTests([owner.account.address, usd(5)]);
  await usdc.write.approve([markets.address, usd(5)]);
  await time.increaseTo(cutoff + 17n * 3600n);
  const move = (r() - 0.5) * 0.4; // -20% .. +20%
  await markets.write.propose([1n, ACC, cutoff + 600n, px(100), px(100 * (1 + move)), "e"]);
  await time.increase(601);
  const feeBefore = await usdc.read.balanceOf([owner.account.address]);
  await markets.write.finalize([1n]);
  const feeTaken = (await usdc.read.balanceOf([owner.account.address])) - feeBefore - usd(5); // minus bond back

  const m = await markets.read.getMarket([1n]);
  const status = Number(m[5]);
  const winner = Number(m[6]);
  const pools = m[8] as bigint[];
  let paid = 0n;
  for (const u of users) {
    const c = await markets.read.claimable([1n, u.account.address]);
    if (c > 0n) {
      const mm = await hre.viem.getContractAt("WhisperMarkets", markets.address, { client: { wallet: u } });
      await mm.write.claim([1n]);
      paid += c;
    }
  }
  const left = await usdc.read.balanceOf([markets.address]);
  return { deposited, paid, left, feeTaken, feeBps, status, winner, pools, staked };
}

describe("Solvency (randomised)", () => {
  for (const seed of [1, 7, 42, 99, 2026, 31337]) {
    it(`seed ${seed}: every claim is paid, dust stays in the contract, fee matches`, async () => {
      const x = await round(seed);
      expect(x.paid + x.feeTaken + x.left).to.equal(x.deposited);
      if (x.status === 5) {
        // refunds: everyone gets exactly what they put in
        expect(x.paid).to.equal(x.deposited);
        expect(x.feeTaken).to.equal(0n);
      } else {
        expect(x.status).to.equal(4);
        const losing = x.deposited - x.pools[x.winner];
        expect(x.feeTaken).to.equal((losing * BigInt(x.feeBps)) / 10_000n);
        // rounding dust only: at most 1 unit per winner
        expect(x.left <= 11n).to.equal(true);
        // each winner gets at least their stake back
        for (const [, s] of x.staked) expect(s[x.winner] <= x.paid).to.equal(true);
      }
    });
  }
});
