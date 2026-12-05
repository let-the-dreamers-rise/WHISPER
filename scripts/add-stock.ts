// Adds a mirror stock for a new ticker to an existing Base Sepolia deployment (B20 factory precompile),
// stocks the desk with inventory, and records it in deployments/<chain>.json.
//   DEPLOYER_KEY=0x.. RPC=https://sepolia.base.org npx tsx scripts/add-stock.ts MU [MORE ...]
import { readFileSync, writeFileSync } from "node:fs";
import {
  createPublicClient, createWalletClient, encodeAbiParameters, encodeFunctionData, http, keccak256,
  parseAbi, parseAbiParameters, parseUnits, stringToBytes, type Address, type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";

const RPC = process.env.RPC ?? "https://sepolia.base.org";
const account = privateKeyToAccount(process.env.DEPLOYER_KEY as Hex);
const DESK_INVENTORY = parseUnits(process.env.DESK_SHARES ?? "5000", 8);
const B20_FACTORY = "0xB20f000000000000000000000000000000000000" as const;
const MINT_ROLE = keccak256(stringToBytes("MINT_ROLE"));
const factoryAbi = parseAbi(["function createB20(uint8 variant, bytes32 salt, bytes params, bytes[] initCalls) returns (address)"]);
const b20Abi = parseAbi(["function grantRole(bytes32 role, address account)", "function mint(address to, uint256 amount)"]);

async function main() {
  const pub = createPublicClient({ chain: baseSepolia, transport: http(RPC) });
  const wallet = createWalletClient({ account, chain: baseSepolia, transport: http(RPC) });
  const file = `deployments/${baseSepolia.id}.json`;
  const d = JSON.parse(readFileSync(file, "utf8"));
  for (const t of process.argv.slice(2)) {
    if (d.stocks[t]) { console.log(`${t}: already ${d.stocks[t]}`); continue; }
    const salt = keccak256(stringToBytes(`whisper-mirror-${t}-v1`));
    const params = encodeAbiParameters(
      parseAbiParameters("(uint8 version,string name,string symbol,address initialAdmin,uint8 decimals)"),
      [{ version: 1, name: `Whisper Mirror ${t}`, symbol: `${t}w`, initialAdmin: account.address, decimals: 8 }],
    );
    const initCalls = [encodeFunctionData({ abi: b20Abi, functionName: "grantRole", args: [MINT_ROLE, account.address] })];
    const { result, request } = await pub.simulateContract({
      account, address: B20_FACTORY, abi: factoryAbi, functionName: "createB20", args: [0, salt, params, initCalls],
    });
    await pub.waitForTransactionReceipt({ hash: await wallet.writeContract(request as any) });
    await pub.waitForTransactionReceipt({ hash: await wallet.writeContract({ address: result, abi: b20Abi, functionName: "mint", args: [d.desk as Address, DESK_INVENTORY] }) });
    d.stocks[t] = result;
    writeFileSync(file, JSON.stringify(d, null, 2));
    console.log(`${t}w ${result}`);
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
