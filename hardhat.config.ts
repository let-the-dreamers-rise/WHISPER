import type { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox-viem";

const pk = process.env.DEPLOYER_KEY;

const config: HardhatUserConfig = {
  sourcify: { enabled: true },
  etherscan: { enabled: false } as any,
  solidity: {
    version: "0.8.24",
    settings: { optimizer: { enabled: true, runs: 500 }, viaIR: true, evmVersion: "cancun" },
  },
  networks: {
    // INITIAL_DATE lets a rehearsal replay a past earnings report against real evidence
    hardhat: process.env.INITIAL_DATE ? { initialDate: process.env.INITIAL_DATE } : {},
    baseSepolia: {
      url: process.env.BASE_SEPOLIA_RPC ?? "https://sepolia.base.org",
      chainId: 84532,
      accounts: pk ? [pk] : [],
    },
  },
};

export default config;
