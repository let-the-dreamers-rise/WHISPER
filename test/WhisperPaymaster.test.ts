import { expect } from "chai";
import hre from "hardhat";
import { encodeFunctionData, parseAbi, parseEther, toHex, type Hex } from "viem";
import { callsAllowed } from "../app/lib/paymaster-core";

const wallet = parseAbi(["function execute(address,uint256,bytes)", "function executeBatch((address,uint256,bytes)[])"]);
const A = "0x1111111111111111111111111111111111111111", B = "0x2222222222222222222222222222222222222222";
const C = "0x3333333333333333333333333333333333333333", X = "0x9999999999999999999999999999999999999999";
const one = (t: Hex, v = 0n) => encodeFunctionData({ abi: wallet, functionName: "execute", args: [t, v, "0xabcd"] });
const batch = (ts: Hex[], v = 0n) => encodeFunctionData({ abi: wallet, functionName: "executeBatch", args: [ts.map((t) => [t, v, "0x"] as const)] });

async function setup() {
  const [ep, other] = await hre.viem.getWalletClients();
  // The test wallet stands in for the EntryPoint so it can call validatePaymasterUserOp directly.
  const pm = await hre.viem.deployContract("WhisperPaymaster", [ep.account.address, A, B, C, parseEther("0.001")]);
  const op = (callData: Hex) => ({
    sender: other.account.address, nonce: 0n, initCode: "0x" as Hex, callData,
    callGasLimit: 1n, verificationGasLimit: 1n, preVerificationGas: 1n, maxFeePerGas: 1n, maxPriorityFeePerGas: 1n,
    paymasterAndData: pm.address as Hex, signature: "0x" as Hex,
  });
  const validate = (callData: Hex, cost = 1000n, from = ep.account) =>
    pm.read.validatePaymasterUserOp([op(callData), toHex(0, { size: 32 }), cost], { account: from });
  return { pm, ep, other, validate };
}

describe("WhisperPaymaster", () => {
  it("sponsors single and batched calls to Whisper contracts", async () => {
    const { validate } = await setup();
    expect((await validate(one(B)))[1]).to.equal(0n);
    expect((await validate(batch([A, B, C])))[1]).to.equal(0n);
  });

  it("refuses calls to anything else, calls with ETH, and empty or unknown calldata", async () => {
    const { validate } = await setup();
    for (const cd of [one(X), one(A, 1n), batch([A, X]), batch([A], 1n), batch([]), "0xdeadbeef" as Hex, "0x" as Hex]) {
      await expect(validate(cd)).to.be.rejected;
    }
  });

  it("refuses ops above the gas cap, and callers other than the EntryPoint", async () => {
    const { validate, other } = await setup();
    await expect(validate(one(A), parseEther("0.002"))).to.be.rejected;
    await expect(validate(one(A), 1000n, other.account)).to.be.rejected;
  });

  it("server-side precheck matches the contract rule", async () => {
    const { pm } = await setup();
    for (const [cd, ok] of [[one(A), true], [one(A, 1n), false], [batch([A, C]), true], [batch([A, X]), false], ["0xdeadbeef", false]] as [Hex, boolean][]) {
      expect(callsAllowed(cd, [A, B, C])).to.equal(ok);
      expect(await pm.read.isWhisperOnly([cd])).to.equal(ok);
    }
  });
});
