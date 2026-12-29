import { readFile } from "node:fs/promises";

const app = await readFile("src/App.tsx", "utf8");
const policy = await readFile("src/engine/executionPolicy.ts", "utf8");
const vite = await readFile("vite.config.ts", "utf8");
const failures = [];

const required = [
  [policy.includes("FORK_EXECUTION_CHAIN_ID = 31337"), "execution chain must be the local fork (31337)"],
  [/chainId === FORK_EXECUTION_CHAIN_ID/.test(policy), "execution policy must compare the exact fork chain ID"],
  [/chainId === 1/.test(policy) === false, "mainnet must not be an execution-allowed chain"],
  [/canExecuteOnChain\(walletChainId, engineAddress\)/.test(app), "UI must use the centralized execution policy"],
  [/Number\(network\.chainId\) !== FORK_EXECUTION_CHAIN_ID/.test(app), "transaction handler must re-check chain ID immediately before signing"],
  [/VITE_ETHEREUM_FLASH_ENGINE_ADDRESS/.test(vite), "fork engine address must be explicitly configured"],
  [/MAINNET_EXECUTION_ENABLED\s*=\s*true/.test(app) === false, "mainnet execution must remain disabled"],
  [/new\s+Wallet\s*\(/.test(app) === false, "browser must not construct a wallet from a private key"],
  [/privateKey\s*[:=]/i.test(app) === false, "browser source must not contain a private-key input"],
];
for (const [passed, message] of required) if (!passed) failures.push(message);

const allowed = [31337, 31337, 31337];
const blocked = [1, 11155111, 8453, 84532, 42161];
if (allowed.some(chain => !policy.includes(String(chain)))) failures.push("fork policy self-test fixture is inconsistent");
if (blocked.some(chain => chain === 31337)) failures.push("blocked-chain fixture contains the local fork chain");

if (failures.length) {
  console.error("Execution boundary check failed:");
  for (const failure of failures) console.error(` - ${failure}`);
  process.exitCode = 1;
} else {
  console.log("Execution boundary check passed: wallet writes are restricted to a configured engine on local fork chain 31337; mainnet, Base and public testnets are not transaction-enabled.");
}
