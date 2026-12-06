import { loadFixture, time } from "@nomicfoundation/hardhat-toolbox-viem/network-helpers";
import { expect } from "chai";
import hre from "hardhat";
import { encodeFunctionData, parseUnits, stringToHex, zeroHash, type Hex } from "viem";

// The live setup: a 24h WhisperTimelock is both the owner and the dispute arbiter.
const usd = (n: number) => parseUnits(String(n), 6);
const px = (n: number) => parseUnits(String(n), 8);
const DAY = 86_400n;

async function deploy() {
  const [deployer, alice, proposer, disputer, stranger] = await hre.viem.getWalletClients();
  const usdc = await hre.viem.deployContract("TestUSDC");
  const markets = await hre.viem.deployContract("WhisperMarkets", [usdc.address, deployer.account.address, deployer.account.address, usd(5), 3600n]);
  const zero = "0x0000000000000000000000000000000000000000";
  const tl = await hre.viem.deployContract("WhisperTimelock", [DAY, [deployer.account.address], [zero]]);
  const mAbi = (await hre.artifacts.readArtifact("WhisperMarkets")).abi;
  const call = (functionName: string, args: unknown[]) => encodeFunctionData({ abi: mAbi, functionName, args } as any) as Hex;

  // same order as scripts/govern.ts: arbiter -> timelock, then two-step ownership
  await markets.write.setArbiter([tl.address]);
  await markets.write.transferOwnership([tl.address]);
  const salt = (s: string) => stringToHex(s, { size: 32 });
  const schedule = (data: Hex, s: string) => tl.write.schedule([markets.address, 0n, data, zeroHash, salt(s), DAY]);
  const execute = (data: Hex, s: string, w = deployer) =>
    hre.viem.getContractAt("WhisperTimelock", tl.address, { client: { wallet: w } }).then((t) => t.write.execute([markets.address, 0n, data, zeroHash, salt(s)]));

  const accept = call("acceptOwnership", []);
  await schedule(accept, "accept");
  for (const w of [alice, proposer, disputer]) {
    await usdc.write.mintForTests([w.account.address, usd(1000)]);
    const u = await hre.viem.getContractAt("TestUSDC", usdc.address, { client: { wallet: w } });
    await u.write.approve([markets.address, usd(1_000_000)]);
  }
  return { deployer, alice, proposer, disputer, stranger, usdc, markets, tl, call, schedule, execute, accept };
}

describe("Governance: 24h timelock as owner and arbiter", () => {
  it("ownership moves to the timelock only after the 24h delay", async () => {
    const f = await loadFixture(deploy);
    await expect(f.execute(f.accept, "accept")).to.be.rejected; // too early
    await time.increase(Number(DAY));
    await f.execute(f.accept, "accept", f.stranger); // anyone can execute once ready
    expect((await f.markets.read.owner()).toLowerCase()).to.equal(f.tl.address.toLowerCase());
  });

  it("after handover the deployer key can no longer create markets", async () => {
    const f = await loadFixture(deploy);
    await time.increase(Number(DAY));
    await f.execute(f.accept, "accept");
    const now = BigInt(await time.latest());
    await expect(f.markets.write.createMarket(["X", f.usdc.address, now + DAY * 3n, now + DAY * 4n, now + DAY * 5n, [0], 100])).to.be.rejected;
  });

  it("a new market goes through a public 24h schedule", async () => {
    const f = await loadFixture(deploy);
    await time.increase(Number(DAY));
    await f.execute(f.accept, "accept");
    const now = BigInt(await time.latest());
    const data = f.call("createMarket", ["ORCL", f.usdc.address, now + DAY * 3n, now + DAY * 4n, now + DAY * 5n, [-600, 0, 600], 200]);
    await f.schedule(data, "orcl");
    await expect(f.execute(data, "orcl")).to.be.rejected;
    await time.increase(Number(DAY));
    await f.execute(data, "orcl");
    expect((await f.markets.read.getMarket([1n]))[0]).to.equal("ORCL");
  });

  it("only the proposer role can schedule", async () => {
    const f = await loadFixture(deploy);
    const t = await hre.viem.getContractAt("WhisperTimelock", f.tl.address, { client: { wallet: f.stranger } });
    await expect(t.write.schedule([f.markets.address, 0n, f.accept, zeroHash, zeroHash, DAY])).to.be.rejected;
  });

  it("a delay shorter than 24h is refused", async () => {
    const f = await loadFixture(deploy);
    await expect(f.tl.write.schedule([f.markets.address, 0n, f.accept, zeroHash, stringToHex("x", { size: 32 }), DAY - 1n])).to.be.rejected;
  });

  it("a dispute ruling is only possible through the timelock, a day after it is announced", async () => {
    const f = await loadFixture(deploy);
    const now = BigInt(await time.latest());
    const cutoff = now + 3600n;
    await f.markets.write.createMarket(["AVGO", f.usdc.address, cutoff, cutoff + DAY, cutoff + DAY * 4n, [0], 100]); // still deployer-owned
    const a = await hre.viem.getContractAt("WhisperMarkets", f.markets.address, { client: { wallet: f.alice } });
    await a.write.position([1n, 0, usd(10)]);
    await time.increaseTo(cutoff + 7200n);
    const p = await hre.viem.getContractAt("WhisperMarkets", f.markets.address, { client: { wallet: f.proposer } });
    await p.write.propose([1n, stringToHex("acc", { size: 32 }), cutoff + 600n, px(100), px(105), "e"]);
    const d = await hre.viem.getContractAt("WhisperMarkets", f.markets.address, { client: { wallet: f.disputer } });
    await d.write.dispute([1n, px(100), px(95)]);
    await expect(f.markets.write.rule([1n, false, false])).to.be.rejectedWith("NotArbiter"); // deployer key can't rule
    const ruling = f.call("rule", [1n, false, false]);
    await f.schedule(ruling, "rule-1");
    await time.increase(Number(DAY));
    await f.execute(ruling, "rule-1");
    const m = await f.markets.read.getMarket([1n]);
    expect(m[5]).to.equal(4);
    expect(m[6]).to.equal(0);
  });
});
