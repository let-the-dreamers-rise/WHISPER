import { http, createConfig } from "wagmi";
import { base, baseSepolia, hardhat } from "wagmi/chains";
import { injected } from "@wagmi/core";
// @ts-expect-error aliased in next.config.mjs to the single connector file
import { coinbaseWallet } from "cb-connector";
import { createPublicClient, type Address } from "viem";
import deployments from "./generated/deployments.json";

const CHAIN_ID = Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? 84532);
export const chain = CHAIN_ID === 31337 ? hardhat : baseSepolia;

type Deployment = { usdc: Address; markets: Address; desk: Address; stocks: Record<string, Address>; b20: boolean };
export const deployment = (deployments as Record<string, Deployment>)[String(CHAIN_ID)] as Deployment | undefined;

export const wagmiConfig = createConfig({
  chains: [chain],
  connectors: [coinbaseWallet({ appName: "Whisper", preference: "smartWalletOnly" }), injected()],
  transports: { [chain.id]: http(CHAIN_ID === 31337 ? "http://127.0.0.1:8545" : process.env.NEXT_PUBLIC_RPC) } as any,
  ssr: true,
});

/** Base mainnet, read-only: real Coinbase tokenized-stock balances for hedge mode. */
export const mainnet = createPublicClient({ chain: base, transport: http("https://mainnet.base.org") as any });

/** Coinbase tokenized stocks on Base mainnet (B20, 8 decimals). */
export const REAL_STOCKS: Record<string, Address> = {
  AVGO: "0xB200000000000000000000Fc737aeA6196aB5a4c",
  ORCL: "0xb200000000000000000000347AFbA223D7B6b63C",
  ADBE: "0xB20000000000000000000034533Ed3961f222Cd4",
  CRM: "0xB2000000000000000000006432a3a7991e718DBB",
  MRVL: "0xB200000000000000000000eC3c4c7395Cc609813",
  NVDA: "0xb20000000000000000000078ee7ce2fE4908108C",
  MU: "0xb200000000000000000000Fd2f87532B90095211",
  NKE: "0xB20000000000000000000071F6c75C5892b09Beb",
  LULU: "0xB200000000000000000000989dc22D3656717734",
  CHWY: "0xb200000000000000000000A5E12a1842DfcDb118",
  PL: "0xb200000000000000000000cb6b2f4e33f0471556",
  PLAY: "0xb20000000000000000000087d144f2c70cd1a5f6",
};

export const CIK: Record<string, number> = { AVGO: 1730168, ORCL: 1341439, ADBE: 796343, CRM: 1108524, MRVL: 1835632, NVDA: 1045810, MU: 723125, NKE: 320187, LULU: 1397187, CHWY: 1766502, PL: 1836833, PLAY: 1525769 };

export const COMPANY: Record<string, string> = {
  AVGO: "Broadcom", ORCL: "Oracle", ADBE: "Adobe", CRM: "Salesforce", MRVL: "Marvell", NVDA: "Nvidia", MU: "Micron", NKE: "Nike", LULU: "Lululemon", CHWY: "Chewy", PL: "Planet Labs", PLAY: "Dave & Buster's",
};

export const usdcAbi = [
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ name: "s", type: "address" }, { name: "a", type: "uint256" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "allowance", stateMutability: "view", inputs: [{ name: "o", type: "address" }, { name: "s", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] },
  { type: "function", name: "faucet", stateMutability: "nonpayable", inputs: [], outputs: [] },
  { type: "function", name: "lastDrip", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] },
] as const;
