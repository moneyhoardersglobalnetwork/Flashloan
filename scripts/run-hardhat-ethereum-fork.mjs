import { spawn } from "node:child_process";
import { resolve } from "node:path";

const cli = resolve("node_modules/hardhat/internal/cli/bootstrap.js");
const args = process.argv.slice(2);
if (args.length === 0) {
  console.error("Usage: node scripts/run-hardhat-ethereum-fork.mjs <hardhat command>");
  process.exit(2);
}
const child = spawn(process.execPath, [cli, ...args], {
  stdio: "inherit",
  env: { ...process.env, ETHEREUM_FORK_MODE: "1" },
});
child.on("error", error => {
  console.error(error);
  process.exitCode = 1;
});
child.on("exit", code => {
  process.exitCode = code ?? 1;
});
