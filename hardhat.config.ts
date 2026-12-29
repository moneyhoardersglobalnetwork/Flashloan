import { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";
import "@nomicfoundation/hardhat-ethers";
import "@nomicfoundation/hardhat-chai-matchers";
import "dotenv/config";

const ethereumForkMode = process.env.ETHEREUM_FORK_MODE === "1";
const ethereumForkUrl = ethereumForkMode ? process.env.ETHEREUM_FORK_RPC_URL : undefined;
if (ethereumForkMode && !ethereumForkUrl) {
  throw new Error("ETHEREUM_FORK_MODE=1 requires ETHEREUM_FORK_RPC_URL.");
}
const hardhatChainId = ethereumForkMode ? 31337 : 8453;

const config: HardhatUserConfig = {
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: { enabled: true, runs: 200 },
      viaIR: true
    }
  },
  networks: {
    localhost: {
      url: "http://127.0.0.1:8545",
      chainId: 31337,
    },
    hardhat: {
      chainId: hardhatChainId,
      ...(ethereumForkUrl
        ? {
            forking: {
              url: ethereumForkUrl,
              ...(process.env.ETHEREUM_FORK_BLOCK
                ? { blockNumber: Number(process.env.ETHEREUM_FORK_BLOCK) }
                : {})
            }
          }
        : {})
    }
  },
  paths: {
    sources: "./contracts",
    tests: "./test",
    cache: "./cache",
    artifacts: "./artifacts"
  },
  mocha: { timeout: 180_000 }
};

export default config;
