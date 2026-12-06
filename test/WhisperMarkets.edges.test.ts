import { loadFixture, time } from "@nomicfoundation/hardhat-toolbox-viem/network-helpers";
import { expect } from "chai";
import hre from "hardhat";
import { parseUnits, stringToHex } from "viem";

const usd = (n: number | string) => parseUnits(String(n), 6);
const px = (n: number | string) => parseUnits(String(n), 8);
const EDGES = [-800, -400, 0, 400, 800];
const ACC = stringToHex("0001108524-26-000258", { size: 32 });

async function deploy() {
  const wallets = await hre.viem.getWalletClients();
  const [owner, alice, bob, carol, proposer, disputer, arbiter, feeSink, stranger] = wallets;
  const usdc = await hre.viem.deployContract("TestUSDC");
  const markets = await hre.viem.deployContract("WhisperMarkets", [
    usdc.address, arbiter.account.address, feeSink.account.address, usd(5), 3600n,
  ]);
  const desk = await hre.viem.deployContract("StockDesk", [usdc.address, markets.address]);
  const crm = await hre.viem.deployContract("MirrorStock", ["Salesforce (mirror)", "CRMc", desk.address, px(1000)]);
  await markets.write.setStockRouter([desk.address]);
  for (const w of wallets.slice(1)) {
    await usdc.write.mintForTests([w.account.address, usd(1000)]);
    const u = await hre.viem.getContractAt("TestUSDC", usdc.address, { client: { wallet: w } });
    await u.write.approve([markets.address, usd(1_000_000)]);
  }
  const now = BigInt(await time.latest());
  const cutoff = now + 3600n, reportBy = cutoff + 18n * 3600n, settleBy = cutoff + 48n * 3600n;
  await markets.write.createMarket(["CRM", crm.address, cutoff, reportBy, settleBy, EDGES, 200]);
  const as = (w: typeof alice) => hre.viem.getContractAt("WhisperMarkets", markets.address, { client: { wallet: w } });
  return { owner, alice, bob, carol, proposer, disputer, arbiter, feeSink, stranger, usdc, markets, desk, crm, cutoff, reportBy, settleBy, as };
}

/** Replays the real Salesforce report of Dec 2 2026: 8-K accepted 4:06 PM ET, close 192.37, open 172.44. */
async function crmReplay() {
  const f = await deploy();
  await (await f.as(f.alice)).write.position([1n, 0, usd(40)]); // falls > 8%
  await (await f.as(f.bob)).write.position([1n, 1, usd(25)]); // falls 4-8%
  await (await f.as(f.carol)).write.position([1n, 3, usd(35)]); // rises 0-4%
  await time.increaseTo(f.cutoff + 17n * 3600n);
  await (await f.as(f.proposer)).write.propose([1n, ACC, f.cutoff + 360n, px("192.37"), px("172.44"), "https://whisper-markets.vercel.app/evidence/84532-1.json"]);
  return f;
}

describe("WhisperMarkets edge cases", () => {
  describe("admin and parameters", () => {
    it("rejects a dispute window shorter than 5 minutes", async () => {
      const { markets } = await loadFixture(deploy);
      await expect(markets.write.setBond([usd(5), 299n])).to.be.rejectedWith("BadParams");
      await markets.write.setBond([usd(10), 300n]);
      expect(await markets.read.bond()).to.equal(usd(10));
      expect(await markets.read.disputeWindow()).to.equal(300n);
    });

    it("rejects more than 15 edges, a fee above 5%, and dates out of order", async () => {
      const { markets, crm } = await loadFixture(deploy);
      const now = BigInt(await time.latest());
      const many = Array.from({ length: 16 }, (_, i) => i * 100);
      await expect(markets.write.createMarket(["X", crm.address, now + 10n, now + 20n, now + 30n, many, 100])).to.be.rejectedWith("BadParams");
      await expect(markets.write.createMarket(["X", crm.address, now + 10n, now + 20n, now + 30n, [0], 501])).to.be.rejectedWith("BadParams");
      await expect(markets.write.createMarket(["X", crm.address, now + 20n, now + 10n, now + 30n, [0], 100])).to.be.rejectedWith("BadParams");
      await expect(markets.write.createMarket(["X", crm.address, now - 1n, now + 10n, now + 30n, [0], 100])).to.be.rejectedWith("BadParams");
      await expect(markets.write.createMarket(["X", crm.address, now + 10n, now + 20n, now + 30n, [], 100])).to.be.rejectedWith("BadParams");
    });

    it("only the owner can change arbiter, fee sink, router or bond", async () => {
      const f = await loadFixture(deploy);
      const s = await f.as(f.stranger);
      await expect(s.write.setArbiter([f.stranger.account.address])).to.be.rejected;
      await expect(s.write.setFeeSink([f.stranger.account.address])).to.be.rejected;
      await expect(s.write.setStockRouter([f.stranger.account.address])).to.be.rejected;
      await expect(s.write.setBond([0n, 3600n])).to.be.rejected;
    });

    it("a single-edge market has two buckets and a ±2% implied move", async () => {
      const f = await loadFixture(deploy);
      const now = BigInt(await time.latest());
      await f.markets.write.createMarket(["CHWY", f.crm.address, now + 100n, now + 200n, now + 300n, [0], 0]);
      await (await f.as(f.alice)).write.position([2n, 0, usd(10)]);
      await (await f.as(f.bob)).write.position([2n, 1, usd(10)]);
      expect((await f.markets.read.getMarket([2n]))[8].length).to.equal(2);
      expect(await f.markets.read.impliedMoveBps([2n])).to.equal(200n);
    });

    it("implied move is 0 with no money in, and tail buckets use the neighbour's width", async () => {
      const f = await loadFixture(deploy);
      expect(await f.markets.read.impliedMoveBps([1n])).to.equal(0n);
      await (await f.as(f.alice)).write.position([1n, 0, usd(10)]); // tail: -800 - 200 = 1000
      expect(await f.markets.read.impliedMoveBps([1n])).to.equal(1000n);
      await (await f.as(f.bob)).write.position([1n, 5, usd(10)]); // tail: 800 + 200 = 1000
      expect(await f.markets.read.impliedMoveBps([1n])).to.equal(1000n);
    });
  });

  describe("positions", () => {
    it("adds up repeat stakes in the same bucket and across buckets", async () => {
      const f = await loadFixture(deploy);
      const a = await f.as(f.alice);
      await a.write.position([1n, 2, usd(1)]);
      await a.write.position([1n, 2, usd(2)]);
      await a.write.position([1n, 4, usd("0.10")]); // MIN_STAKE exactly
      const s = await f.markets.read.positionsOf([1n, f.alice.account.address]);
      expect(s[2]).to.equal(usd(3));
      expect(s[4]).to.equal(usd("0.10"));
      expect((await f.markets.read.getMarket([1n]))[9]).to.equal(usd("3.10"));
    });

    it("refuses positions on a market that does not exist or is already proposed", async () => {
      const f = await loadFixture(crmReplay);
      await expect((await f.as(f.alice)).write.position([9n, 0, usd(1)])).to.be.rejectedWith("WrongStatus");
      await expect((await f.as(f.alice)).write.position([1n, 0, usd(1)])).to.be.rejectedWith("WrongStatus");
    });

    it("refuses a stake the wallet has not approved", async () => {
      const f = await loadFixture(deploy);
      const u = await hre.viem.getContractAt("TestUSDC", f.usdc.address, { client: { wallet: f.alice } });
      await u.write.approve([f.markets.address, 0n]);
      await expect((await f.as(f.alice)).write.position([1n, 0, usd(1)])).to.be.rejected;
    });
  });

  describe("Salesforce replay (real report, Dec 2 2026)", () => {
    it("computes -10.36% and puts it in the 'falls more than 8%' bucket", async () => {
      const f = await loadFixture(crmReplay);
      expect(await f.markets.read.moveBps([px("192.37"), px("172.44")])).to.equal(-1036n);
      const p = await f.markets.read.getProposal([1n]);
      expect(p.accession).to.equal(ACC);
      expect(p.evidenceURI).to.contain("84532-1.json");
      await time.increase(3600);
      await f.markets.write.finalize([1n]);
      const m = await f.markets.read.getMarket([1n]);
      expect(m[5]).to.equal(4);
      expect(m[6]).to.equal(0);
      // losing 60, fee 1.2 -> alice alone takes 98.8
      expect(await f.markets.read.claimable([1n, f.alice.account.address])).to.equal(usd("98.8"));
    });

    it("pays out in CRMc at the official open of $172.44", async () => {
      const f = await loadFixture(crmReplay);
      await time.increase(3600);
      await f.markets.write.finalize([1n]);
      await (await f.as(f.alice)).write.claimInStock([1n]);
      // 98.8 / 172.44 = 0.57295291 CRMc
      expect(await f.crm.read.balanceOf([f.alice.account.address])).to.equal(57295291n);
      await expect((await f.as(f.alice)).write.claim([1n])).to.be.rejectedWith("NothingToClaim");
    });

    it("a second proposal on the same market is refused", async () => {
      const f = await loadFixture(crmReplay);
      await expect(
        (await f.as(f.disputer)).write.propose([1n, ACC, f.cutoff + 360n, px("192.37"), px("180"), "x"]),
      ).to.be.rejectedWith("WrongStatus");
    });

    it("refuses zero prices or an empty accession", async () => {
      const f = await loadFixture(deploy);
      await time.increaseTo(f.cutoff + 17n * 3600n);
      const p = await f.as(f.proposer);
      await expect(p.write.propose([1n, ACC, f.cutoff + 360n, 0n, px(1), "e"])).to.be.rejectedWith("BadParams");
      await expect(p.write.propose([1n, ACC, f.cutoff + 360n, px(1), 0n, "e"])).to.be.rejectedWith("BadParams");
      await expect(p.write.propose([1n, `0x${"0".repeat(64)}`, f.cutoff + 360n, px(1), px(1), "e"])).to.be.rejectedWith("BadParams");
    });

    it("refuses a filing time in the future and a proposal after settleBy", async () => {
      const f = await loadFixture(deploy);
      await time.increaseTo(f.cutoff + 600n);
      const p = await f.as(f.proposer);
      await expect(p.write.propose([1n, ACC, f.cutoff + 7200n, px(1), px(1), "e"])).to.be.rejectedWith("BadParams");
      await time.increaseTo(f.settleBy);
      await expect(p.write.propose([1n, ACC, f.cutoff + 360n, px(1), px(1), "e"])).to.be.rejectedWith("TooLate");
    });

    it("refunds can't be opened once a result is posted", async () => {
      const f = await loadFixture(crmReplay);
      await time.increaseTo(f.settleBy);
      await expect(f.markets.write.refundIfNoReport([1n])).to.be.rejectedWith("WrongStatus");
    });
  });

  describe("disputes", () => {
    it("a dispute needs nonzero prices and takes the same bond as the proposal", async () => {
      const f = await loadFixture(crmReplay);
      const d = await f.as(f.disputer);
      await expect(d.write.dispute([1n, 0n, px(1)])).to.be.rejectedWith("BadParams");
      const before = await f.usdc.read.balanceOf([f.disputer.account.address]);
      await d.write.dispute([1n, px("192.37"), px("175")]);
      expect(await f.usdc.read.balanceOf([f.disputer.account.address])).to.equal(before - usd(5));
      await expect((await f.as(f.carol)).write.dispute([1n, px(1), px(1)])).to.be.rejectedWith("WrongStatus");
    });

    it("the bond is locked at proposal time, even if the owner raises it mid-dispute", async () => {
      const f = await loadFixture(crmReplay);
      await f.markets.write.setBond([usd(50), 3600n]);
      const before = await f.usdc.read.balanceOf([f.disputer.account.address]);
      await (await f.as(f.disputer)).write.dispute([1n, px("192.37"), px("175")]);
      expect(await f.usdc.read.balanceOf([f.disputer.account.address])).to.equal(before - usd(5));
    });

    it("arbiter can only rule on a disputed market", async () => {
      const f = await loadFixture(crmReplay);
      await expect((await f.as(f.arbiter)).write.rule([1n, true, false])).to.be.rejectedWith("WrongStatus");
    });

    it("a disputer's corrected price can move the result into a bucket nobody backed, which refunds", async () => {
      const f = await loadFixture(crmReplay);
      await (await f.as(f.disputer)).write.dispute([1n, px("192.37"), px("210")]); // +9.2%: bucket 5, empty
      await (await f.as(f.arbiter)).write.rule([1n, false, false]);
      expect((await f.markets.read.getMarket([1n]))[5]).to.equal(5);
      expect(await f.markets.read.claimable([1n, f.bob.account.address])).to.equal(usd(25));
    });
  });

  describe("claims", () => {
    it("nothing is claimable while a market is open or proposed", async () => {
      const f = await loadFixture(crmReplay);
      expect(await f.markets.read.claimable([1n, f.alice.account.address])).to.equal(0n);
      await expect((await f.as(f.alice)).write.claim([1n])).to.be.rejectedWith("NothingToClaim");
      await expect((await f.as(f.alice)).write.claimInStock([1n])).to.be.rejectedWith("WrongStatus");
    });

    it("a loser can't take the stock payout either", async () => {
      const f = await loadFixture(crmReplay);
      await time.increase(3600);
      await f.markets.write.finalize([1n]);
      await expect((await f.as(f.carol)).write.claimInStock([1n])).to.be.rejectedWith("NothingToClaim");
    });

    it("only the markets contract can buy from the stock desk", async () => {
      const f = await loadFixture(deploy);
      const d = await hre.viem.getContractAt("StockDesk", f.desk.address, { client: { wallet: f.stranger } });
      await expect(d.write.buyStock([f.crm.address, usd(1), px(100), f.stranger.account.address])).to.be.rejectedWith("only markets");
    });

    it("a refund returns stakes from every bucket a user backed", async () => {
      const f = await loadFixture(deploy);
      const a = await f.as(f.alice);
      await a.write.position([1n, 0, usd(3)]);
      await a.write.position([1n, 5, usd(4)]);
      await time.increaseTo(f.settleBy);
      await f.markets.write.refundIfNoReport([1n]);
      expect(await f.markets.read.claimable([1n, f.alice.account.address])).to.equal(usd(7));
    });

    it("fee is zero when every dollar is on the winning range", async () => {
      const f = await loadFixture(deploy);
      await (await f.as(f.alice)).write.position([1n, 0, usd(10)]);
      await (await f.as(f.bob)).write.position([1n, 0, usd(30)]);
      await time.increaseTo(f.cutoff + 17n * 3600n);
      await (await f.as(f.proposer)).write.propose([1n, ACC, f.cutoff + 360n, px(100), px(80), "e"]);
      await time.increase(3600);
      const before = await f.usdc.read.balanceOf([f.feeSink.account.address]);
      await f.markets.write.finalize([1n]);
      expect(await f.usdc.read.balanceOf([f.feeSink.account.address])).to.equal(before);
      expect(await f.markets.read.claimable([1n, f.bob.account.address])).to.equal(usd(30));
    });
  });
});
