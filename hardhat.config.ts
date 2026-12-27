import { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";
import "@nomicfoundation/hardhat-ethers";
import "@nomicfoundation/hardhat-chai-matchers";
import "dotenv/config";

const baseForkUrl = process.env.BASE_FORK_RPC_URL;

const config: HardhatUserConfig = {
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: { enabled: true, runs: 200 },
      viaIR: true
    }
  },
  networks: {
    hardhat: {
      chainId: 8453,
      // Base is an OP Stack chain that Hardhat does not currently recognize
      // in its built-in fork hardfork history. The forked Base head is
      // post-Cancun, so explicitly select Cancun for historical fork calls.
      chains: {
        8453: {
          hardforkHistory: {
            cancun: 0
          }
        }
      },
      ...(baseForkUrl
        ? {
            forking: {
              url: baseForkUrl,
              ...(process.env.BASE_FORK_BLOCK
                ? { blockNumber: Number(process.env.BASE_FORK_BLOCK) }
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
  mocha: { timeout: 120_000 }
};

export default config;
