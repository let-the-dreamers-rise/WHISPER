import { loadFixture, time } from "@nomicfoundation/hardhat-toolbox-viem/network-helpers";
import { expect } from "chai";
import hre from "hardhat";
import { getAddress, parseUnits, stringToHex } from "viem";

const usd = (n: number | string) => parseUnits(String(n), 6);
const px = (n: number | string) => parseUnits(String(n), 8); // 1e8 prices
const EDGES = [-800, -400, 0, 400, 800]; // 6 buckets
const ACCESSION = stringToHex("0001730168-26-000123", { size: 32 });

async function deploy() {
  const [owner, alice, bob, carol, dave, proposer, disputer, arbiter, feeSink] =
    await hre.viem.getWalletClients();
  const usdc = await hre.viem.deployContract("TestUSDC");
  const markets = await hre.viem.deployContract("WhisperMarkets", [
    usdc.address,
    arbiter.account.address,
    feeSink.account.address,
    usd(5), // bond
    3600n, // dispute window 1h
  ]);
  const desk = await hre.viem.deployContract("StockDesk", [usdc.address, markets.address]);
  const avgo = await hre.viem.deployContract("MirrorStock", [
    "Broadcom (mirror)",
    "AVGOc",
    desk.address,
    px(1000), // 1000 tokens of 8 decimals
  ]);
  await markets.write.setStockRouter([desk.address]);

  for (const w of [alice, bob, carol, dave, proposer, disputer]) {
    await usdc.write.mintForTests([w.account.address, usd(1000)]);
    const u = await hre.viem.getContractAt("TestUSDC", usdc.address, { client: { wallet: w } });
    await u.write.approve([markets.address, usd(1_000_000)]);
  }

  const now = BigInt(await time.latest());
  const cutoff = now + 3600n; // positions close in 1h (4:00 PM ET in production)
  const reportBy = cutoff + 6n * 3600n;
  const settleBy = cutoff + 48n * 3600n;
  await markets.write.createMarket(["AVGO", avgo.address, cutoff, reportBy, settleBy, EDGES, 200]);

  const as = async (w: typeof alice) =>
    hre.viem.getContractAt("WhisperMarkets", markets.address, { client: { wallet: w } });

  return { owner, alice, bob, carol, dave, proposer, disputer, arbiter, feeSink, usdc, markets, desk, avgo, cutoff, reportBy, settleBy, as };
}

async function withPositions() {
  const f = await deploy();
  // alice: up 4-8% (bucket 4), bob: up 0-4% (bucket 3), carol: down 4-8% (bucket 1), dave: up 4-8% too
  await (await f.as(f.alice)).write.position([1n, 4, usd(30)]);
  await (await f.as(f.bob)).write.position([1n, 3, usd(50)]);
  await (await f.as(f.carol)).write.position([1n, 1, usd(20)]);
  await (await f.as(f.dave)).write.position([1n, 4, usd(10)]);
  return f;
}

describe("WhisperMarkets", () => {
  describe("market setup", () => {
    it("creates a market with 6 buckets and rejects bad edges", async () => {
      const { markets, avgo } = await loadFixture(deploy);
      const m = await markets.read.getMarket([1n]);
      expect(m[0]).to.equal("AVGO");
      expect(m[7].map(Number)).to.deep.equal(EDGES);
      expect(m[8].length).to.equal(6);
      const now = BigInt(await time.latest());
      await expect(
        markets.write.createMarket(["X", avgo.address, now + 10n, now + 20n, now + 30n, [0, 0], 100]),
      ).to.be.rejectedWith("BadParams");
      await expect(
        markets.write.createMarket(["X", avgo.address, now + 10n, now + 20n, now + 30n, [0], 900]),
      ).to.be.rejectedWith("BadParams");
    });

    it("maps moves to buckets, with an exact edge going to the upper bucket", async () => {
      const { markets } = await loadFixture(deploy);
      const b = (mv: number) => markets.read.bucketFor([1n, BigInt(mv)]);
      expect(await b(-1200)).to.equal(0);
      expect(await b(-800)).to.equal(1);
      expect(await b(-1)).to.equal(2);
      expect(await b(0)).to.equal(3);
      expect(await b(520)).to.equal(4);
      expect(await b(800)).to.equal(5);
    });

    it("computes the move in bps from close to open", async () => {
      const { markets } = await loadFixture(deploy);
      expect(await markets.read.moveBps([px(400), px(420.8)])).to.equal(520n);
      expect(await markets.read.moveBps([px(400), px(364)])).to.equal(-900n);
    });
  });

  describe("positions", () => {
    it("tracks pools, totals and the crowd's implied move", async () => {
      const { markets, alice } = await loadFixture(withPositions);
      const m = await markets.read.getMarket([1n]);
      expect(m[8].map((x: bigint) => x)).to.deep.equal([0n, usd(20), 0n, usd(50), usd(40), 0n]);
      expect(m[9]).to.equal(usd(110));
      // mids: b1=600, b3=200, b4=600 -> (20*600 + 50*200 + 40*600)/110 = 418
      expect(await markets.read.impliedMoveBps([1n])).to.equal(418n);
      expect((await markets.read.positionsOf([1n, alice.account.address]))[4]).to.equal(usd(30));
    });

    it("refuses positions after the cutoff, dust, or a bad bucket", async () => {
      const f = await loadFixture(deploy);
      const a = await f.as(f.alice);
      await expect(a.write.position([1n, 6, usd(1)])).to.be.rejectedWith("BadParams");
      await expect(a.write.position([1n, 2, 10n])).to.be.rejectedWith("BadParams");
      await time.increaseTo(f.cutoff);
      await expect(a.write.position([1n, 2, usd(1)])).to.be.rejectedWith("TooLate");
    });
  });

  describe("happy path: report, open, settle, claim", () => {
    it("pays the winning bucket pro rata, takes the fee only from losing money", async () => {
      const f = await loadFixture(withPositions);
      await time.increaseTo(f.cutoff + 1200n);
      const acceptedAt = f.cutoff + 1200n; // 8-K accepted 20 min after close
      // next morning: AVGO opens +5.2% -> bucket 4
      await time.increaseTo(f.cutoff + 17n * 3600n);
      await (await f.as(f.proposer)).write.propose([
        1n,
        ACCESSION,
        acceptedAt,
        px(400),
        px(420.8),
        "ipfs://evidence-avgo",
      ]);
      await expect(f.markets.write.finalize([1n])).to.be.rejectedWith("TooEarly");
      await time.increase(3600);
      const before = await f.usdc.read.balanceOf([f.proposer.account.address]);
      await f.markets.write.finalize([1n]);
      expect(await f.usdc.read.balanceOf([f.proposer.account.address])).to.equal(before + usd(5)); // bond back

      // losing money = 70, fee 2% = 1.4 -> pool 108.6 to bucket 4 (40)
      expect(await f.usdc.read.balanceOf([f.feeSink.account.address])).to.equal(usd(1.4));
      expect(await f.markets.read.claimable([1n, f.alice.account.address])).to.equal(usd(81.45));
      expect(await f.markets.read.claimable([1n, f.dave.account.address])).to.equal(usd(27.15));
      expect(await f.markets.read.claimable([1n, f.bob.account.address])).to.equal(0n);

      const a = await f.as(f.alice);
      await a.write.claim([1n]);
      await expect(a.write.claim([1n])).to.be.rejectedWith("NothingToClaim");
      await expect((await f.as(f.bob)).write.claim([1n])).to.be.rejectedWith("NothingToClaim");
    });

    it("lets a winner take the payout as the stock, priced at the official open", async () => {
      const f = await loadFixture(withPositions);
      await time.increaseTo(f.cutoff + 17n * 3600n);
      await (await f.as(f.proposer)).write.propose([1n, ACCESSION, f.cutoff + 1200n, px(400), px(420.8), "e"]);
      await time.increase(3601);
      await f.markets.write.finalize([1n]);
      await (await f.as(f.dave)).write.claimInStock([1n]);
      // 27.15 USDC / 420.8 = 0.06451996 AVGOc (8 decimals)
      expect(await f.avgo.read.balanceOf([f.dave.account.address])).to.equal(6451996n);
    });

    it("rejects a filing time outside the report window and an early proposal", async () => {
      const f = await loadFixture(withPositions);
      const p = await f.as(f.proposer);
      await expect(p.write.propose([1n, ACCESSION, f.cutoff, px(400), px(410), "e"])).to.be.rejectedWith("TooEarly");
      await time.increaseTo(f.reportBy + 3600n);
      // filed before positions closed: someone traded on the news
      await expect(p.write.propose([1n, ACCESSION, f.cutoff - 60n, px(400), px(410), "e"])).to.be.rejectedWith(
        "BadParams",
      );
      // filed after the report deadline
      await expect(p.write.propose([1n, ACCESSION, f.reportBy + 1n, px(400), px(410), "e"])).to.be.rejectedWith(
        "BadParams",
      );
    });
  });

  describe("disputed data point", () => {
    async function proposedWrong() {
      const f = await withPositions();
      await time.increaseTo(f.cutoff + 17n * 3600n);
      // proposer posts a wrong open (+0.5% instead of the real -5%)
      await (await f.as(f.proposer)).write.propose([1n, ACCESSION, f.cutoff + 1200n, px(400), px(402), "bad"]);
      return f;
    }

    it("disputer with the right prices wins both bonds and the bucket is corrected", async () => {
      const f = await loadFixture(proposedWrong);
      await (await f.as(f.disputer)).write.dispute([1n, px(400), px(380)]); // -5% -> bucket 1
      await expect(f.markets.write.finalize([1n])).to.be.rejectedWith("WrongStatus");
      await expect(f.markets.write.rule([1n, false, false])).to.be.rejectedWith("NotArbiter");
      const before = await f.usdc.read.balanceOf([f.disputer.account.address]);
      await (await f.as(f.arbiter)).write.rule([1n, false, false]);
      expect(await f.usdc.read.balanceOf([f.disputer.account.address])).to.equal(before + usd(10));
      const m = await f.markets.read.getMarket([1n]);
      expect(m[5]).to.equal(4); // Resolved
      expect(m[6]).to.equal(1); // bucket 1
      // carol alone backed bucket 1: gets all after 2% fee on 90 losing
      expect(await f.markets.read.claimable([1n, f.carol.account.address])).to.equal(usd(108.2));
    });

    it("proposer who was right keeps the result and takes the disputer's bond", async () => {
      const f = await loadFixture(proposedWrong);
      await (await f.as(f.disputer)).write.dispute([1n, px(400), px(380)]);
      const before = await f.usdc.read.balanceOf([f.proposer.account.address]);
      await (await f.as(f.arbiter)).write.rule([1n, true, false]);
      expect(await f.usdc.read.balanceOf([f.proposer.account.address])).to.equal(before + usd(10));
      expect((await f.markets.read.getMarket([1n]))[6]).to.equal(3);
    });

    it("arbiter can void a broken result: everyone refunded, both bonds returned", async () => {
      const f = await loadFixture(proposedWrong);
      await (await f.as(f.disputer)).write.dispute([1n, px(400), px(380)]);
      await (await f.as(f.arbiter)).write.rule([1n, false, true]);
      expect((await f.markets.read.getMarket([1n]))[5]).to.equal(5); // Refunding
      expect(await f.markets.read.claimable([1n, f.bob.account.address])).to.equal(usd(50));
      await (await f.as(f.bob)).write.claim([1n]);
      expect(await f.usdc.read.balanceOf([f.bob.account.address])).to.equal(usd(1000));
    });

    it("closes the dispute window on time", async () => {
      const f = await loadFixture(proposedWrong);
      await time.increase(3600);
      await expect((await f.as(f.disputer)).write.dispute([1n, px(400), px(380)])).to.be.rejectedWith("TooLate");
    });
  });

  describe("delayed report", () => {
    it("extends the market up to twice and keeps positions open until the new cutoff", async () => {
      const f = await loadFixture(withPositions);
      const nc = f.cutoff + 24n * 3600n;
      await f.markets.write.delayReport([1n, nc, nc + 6n * 3600n, nc + 48n * 3600n, "AVGO moved its report by a day"]);
      await time.increaseTo(f.cutoff + 60n);
      await (await f.as(f.alice)).write.position([1n, 5, usd(5)]); // still open
      await f.markets.write.delayReport([1n, nc + 3600n, nc + 7n * 3600n, nc + 49n * 3600n, "again"]);
      await expect(
        f.markets.write.delayReport([1n, nc + 7200n, nc + 8n * 3600n, nc + 50n * 3600n, "third"]),
      ).to.be.rejectedWith("BadParams");
      expect((await f.markets.read.getMarket([1n]))[11]).to.equal(2);
    });

    it("refunds everyone when the report never comes", async () => {
      const f = await loadFixture(withPositions);
      await expect(f.markets.write.refundIfNoReport([1n])).to.be.rejectedWith("TooEarly");
      await time.increaseTo(f.settleBy);
      await f.markets.write.refundIfNoReport([1n]);
      expect(await f.markets.read.claimable([1n, f.alice.account.address])).to.equal(usd(30));
      await (await f.as(f.alice)).write.claim([1n]);
      await expect((await f.as(f.alice)).write.claimInStock([1n])).to.be.rejectedWith("WrongStatus");
    });
  });

  it("refunds when nobody backed the winning bucket", async () => {
    const f = await loadFixture(withPositions);
    await time.increaseTo(f.cutoff + 17n * 3600n);
    await (await f.as(f.proposer)).write.propose([1n, ACCESSION, f.cutoff + 1200n, px(400), px(450), "e"]); // +12.5%
    await time.increase(3601);
    await f.markets.write.finalize([1n]);
    expect((await f.markets.read.getMarket([1n]))[5]).to.equal(5);
    expect(await f.markets.read.claimable([1n, f.carol.account.address])).to.equal(usd(20));
  });

  it("only the owner can create or delay markets", async () => {
    const f = await loadFixture(deploy);
    const a = await f.as(f.alice);
    const now = BigInt(await time.latest());
    await expect(
      a.write.createMarket(["X", f.avgo.address, now + 10n, now + 20n, now + 30n, [0], 100]),
    ).to.be.rejectedWith("OwnableUnauthorizedAccount");
    expect(getAddress(await f.markets.read.owner())).to.equal(getAddress(f.owner.account.address));
  });
});
