import { readFile } from "node:fs/promises";

const [app, policy, vite, engine, executor, adapter, policyTests] = await Promise.all([
  readFile("src/App.tsx", "utf8"),
  readFile("src/engine/executionPolicy.ts", "utf8"),
  readFile("vite.config.ts", "utf8"),
  readFile("contracts/AaveV3EthereumForkFlashEngine.sol", "utf8"),
  readFile("contracts/EthereumForkUniswapV3RoundTripExecutor.sol", "utf8"),
  readFile("contracts/adapters/EthereumForkUniswapV3SingleHopAdapter.sol", "utf8"),
  readFile("src/engine/executionPolicy.test.ts", "utf8"),
]);
const failures = [];
const checks = [
  [policy.includes("FORK_EXECUTION_CHAIN_ID = 31337"), "browser execution policy must target local fork chain 31337"],
  [/chainId === FORK_EXECUTION_CHAIN_ID/.test(policy), "browser execution policy must require the exact fork chain"],
  [/canExecuteOnChain\(walletChainId, engineAddress\)/.test(app), "UI must use the centralized execution policy"],
  [/Number\(network\.chainId\) !== FORK_EXECUTION_CHAIN_ID/.test(app), "transaction handler must re-check chain ID immediately before sending"],
  [/VITE_ETHEREUM_FLASH_ENGINE_ADDRESS/.test(vite), "fork engine address must be explicitly configured"],
  [/block\.chainid != FORK_CHAIN_ID/.test(engine), "Ethereum flash engine must hard-revert outside chain 31337"],
  [/FORK_CHAIN_ID = 31337/.test(engine), "Ethereum flash engine must declare chain ID 31337"],
  [/block\.chainid != FORK_CHAIN_ID/.test(executor), "round-trip executor must hard-revert outside chain 31337"],
  [/block\.chainid != FORK_CHAIN_ID/.test(adapter), "Uniswap adapter must hard-revert outside chain 31337"],
  [/expect\(canExecuteOnChain\(1, ENGINE\)\)\.toBe\(false\)/.test(policyTests), "mainnet transaction block must have a regression test"],
  [/expect\(canExecuteOnChain\(8453, ENGINE\)\)\.toBe\(false\)/.test(policyTests), "Base transaction block must have a regression test"],
  [/expect\(canExecuteOnChain\(11155111, ENGINE\)\)\.toBe\(false\)/.test(policyTests), "public testnet must remain blocked until its own deployment suite exists"],
  [/MAINNET_EXECUTION_ENABLED\s*=\s*true/.test(app) === false, "mainnet execution must remain disabled"],
  [/new\s+Wallet\s*\(/.test(app) === false, "browser must not construct a wallet from a private key"],
  [/privateKey\s*[:=]/i.test(app) === false, "browser source must not contain a private-key input"],
  [/eth_sendRawTransaction|eth_signTransaction/.test(app) === false, "browser source must not expose raw signing RPC methods"],
];
for (const [passed, message] of checks) if (!passed) failures.push(message);

if (failures.length) {
  console.error("Execution boundary check failed:");
  for (const failure of failures) console.error(` - ${failure}`);
  process.exitCode = 1;
} else {
  console.log("Execution boundary check passed: wallet writes are restricted to a configured local fork engine on chain 31337; mainnet and public testnets are blocked in both UI and contracts.");
}
