// End-to-end check of gas sponsorship: a brand-new Coinbase Smart Wallet (no ETH) claims test USDC
// and approves the markets contract through a public bundler, with gas paid by WhisperPaymaster
// via Whisper's ERC-7677 service. It takes no position, so no market is touched.
import { readFileSync } from "node:fs";
import { createPublicClient, http, parseAbi, maxUint256, formatEther } from "viem";
import { baseSepolia } from "viem/chains";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { createBundlerClient, createPaymasterClient, toCoinbaseSmartAccount } from "viem/account-abstraction";

const d = JSON.parse(readFileSync("deployments/84532.json", "utf8"));
const PM_URL = process.env.PM_URL ?? "http://localhost:3007/api/paymaster";
const client = createPublicClient({ chain: baseSepolia, transport: http("https://sepolia.base.org") });
const account = await toCoinbaseSmartAccount({ client, owners: [privateKeyToAccount(generatePrivateKey())], version: "1" });
console.log("smart wallet", account.address, "ETH", formatEther(await client.getBalance({ address: account.address })));
const bundler = createBundlerClient({
  account, client, chain: baseSepolia, transport: http("https://public.pimlico.io/v2/84532/rpc"),
  paymaster: createPaymasterClient({ transport: http(PM_URL) }),
});
const usdcAbi = parseAbi(["function faucet()", "function approve(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)"]);
const hash = await bundler.sendUserOperation({
  calls: [
    { to: d.usdc, abi: usdcAbi, functionName: "faucet" },
    { to: d.usdc, abi: usdcAbi, functionName: "approve", args: [d.markets, maxUint256] },
  ],
});
const r = await bundler.waitForUserOperationReceipt({ hash, timeout: 120_000 });
console.log("userOp", hash, "success", r.success, "tx", r.receipt.transactionHash, "paymaster", r.paymaster);
console.log("tUSDC", Number(await client.readContract({ address: d.usdc, abi: usdcAbi, functionName: "balanceOf", args: [account.address] })) / 1e6);
// A call outside Whisper must be refused.
try {
  await bundler.sendUserOperation({ calls: [{ to: "0x000000000000000000000000000000000000dEaD", data: "0x" }] });
  console.log("UNEXPECTED: foreign call sponsored");
} catch (e: any) { console.log("foreign call refused:", (e.shortMessage ?? e.message).split("\n")[0]); }
