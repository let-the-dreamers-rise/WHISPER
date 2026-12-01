// Deploys Whisper to Base Sepolia (or a local Hardhat node for a rehearsal).
//   DEPLOYER_KEY=0x.. RPC=https://sepolia.base.org npx tsx scripts/deploy.ts
//   then: npx tsx scripts/create-markets.ts
// On Base Sepolia the mirror stocks are real B20 Asset tokens made through the
// factory precompile (8 decimals, like Coinbase's tokenized stocks). Locally,
// where the precompile does not exist, a plain ERC-20 stands in.
import { readFileSync, writeFileSync } from "node:fs";
import {
  createPublicClient, createWalletClient, encodeAbiParameters, encodeFunctionData, http, keccak256,
  parseAbi, parseAbiParameters, parseUnits, stringToBytes, type Address, type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia, hardhat } from "viem/chains";

const RPC = process.env.RPC ?? "http://127.0.0.1:8545";
const KEY = process.env.DEPLOYER_KEY as Hex;
if (!KEY) throw new Error("set DEPLOYER_KEY");
const TICKERS = (process.env.TICKERS ?? "CRM,AVGO,ORCL,ADBE").split(",");
const DESK_INVENTORY = parseUnits(process.env.DESK_SHARES ?? "5000", 8);

const art = (p: string) => JSON.parse(readFileSync(`artifacts/contracts/${p}`, "utf8"));
const account = privateKeyToAccount(KEY);

export const B20_FACTORY = "0xB20f000000000000000000000000000000000000" as const;
const MINT_ROLE = keccak256(stringToBytes("MINT_ROLE"));
const factoryAbi = parseAbi(["function createB20(uint8 variant, bytes32 salt, bytes params, bytes[] initCalls) returns (address)"]);
const b20Abi = parseAbi([
  "function grantRole(bytes32 role, address account)",
  "function mint(address to, uint256 amount)",
  "function decimals() view returns (uint8)",
  "function balanceOf(address) view returns (uint256)",
]);

async function main() {
  const pub = createPublicClient({ transport: http(RPC) });
  const chainId = await pub.getChainId();
  const chain = chainId === baseSepolia.id ? baseSepolia : { ...hardhat, id: chainId };
  const wallet = createWalletClient({ account, chain, transport: http(RPC) });
  const onBase = chainId === baseSepolia.id;
  console.log(`chain ${chainId} deployer ${account.address} balance ${await pub.getBalance({ address: account.address })}`);

  const send = async (req: Parameters<typeof wallet.writeContract>[0]) => {
    const hash = await wallet.writeContract(req as any);
    const r = await pub.waitForTransactionReceipt({ hash });
    if (r.status !== "success") throw new Error(`reverted ${hash}`);
    return r;
  };
  const deploy = async (path: string, args: unknown[]) => {
    const a = art(path);
    const hash = await wallet.deployContract({ abi: a.abi, bytecode: a.bytecode, args } as any);
    const r = await pub.waitForTransactionReceipt({ hash });
    console.log(`  ${a.contractName} ${r.contractAddress}`);
    return r.contractAddress as Address;
  };

  const usdc = await deploy("mocks/TestUSDC.sol/TestUSDC.json", []);
  const markets = await deploy("WhisperMarkets.sol/WhisperMarkets.json", [
    usdc, account.address, account.address, parseUnits("10", 6), BigInt(process.env.DISPUTE_WINDOW ?? 7200),
  ]);
  const desk = await deploy("StockDesk.sol/StockDesk.json", [usdc, markets]);
  await send({ address: markets, abi: art("WhisperMarkets.sol/WhisperMarkets.json").abi, functionName: "setStockRouter", args: [desk] } as any);

  const stocks: Record<string, Address> = {};
  for (const t of TICKERS) {
    if (onBase) {
      const salt = keccak256(stringToBytes(`whisper-mirror-${t}-v1`));
      const params = encodeAbiParameters(
        parseAbiParameters("(uint8 version,string name,string symbol,address initialAdmin,uint8 decimals)"),
        [{ version: 1, name: `Whisper Mirror ${t}`, symbol: `${t}w`, initialAdmin: account.address, decimals: 8 }],
      );
      const initCalls = [encodeFunctionData({ abi: b20Abi, functionName: "grantRole", args: [MINT_ROLE, account.address] })];
      const { result, request } = await pub.simulateContract({
        account, address: B20_FACTORY, abi: factoryAbi, functionName: "createB20", args: [0, salt, params, initCalls],
      });
      await send(request as any);
      stocks[t] = result;
      await send({ address: result, abi: b20Abi, functionName: "mint", args: [desk, DESK_INVENTORY] } as any);
    } else {
      stocks[t] = await deploy("mocks/MirrorStock.sol/MirrorStock.json", [`Whisper Mirror ${t}`, `${t}w`, desk, DESK_INVENTORY]);
    }
    console.log(`  ${t}w ${stocks[t]} desk inventory ${DESK_INVENTORY}`);
  }

  const out = { chainId, deployedAt: new Date().toISOString(), deployer: account.address, usdc, markets, desk, stocks, b20: onBase };
  writeFileSync(`deployments/${chainId}.json`, JSON.stringify(out, null, 2));
  console.log(`wrote deployments/${chainId}.json`);
}

main().catch((e) => { console.error(e); process.exit(1); });
