import { readdir, readFile } from "node:fs/promises";
import { extname, relative, resolve } from "node:path";

const roots = [resolve("src")];
const additionalFiles = [
  "package.json",
  "package-lock.json",
  "index.html",
  "vite.config.ts",
].map(path => resolve(path));
const extensions = new Set([".ts", ".tsx", ".js", ".jsx"]);
const blocked = [
  ["injected wallet provider", /\b(?:window|globalThis)(?:\s*\?\.)?\s*(?:\.\s*ethereum|\[\s*["']ethereum["']\s*\])/],
  ["wallet connection or transaction RPC", /\b(?:eth_requestAccounts|eth_sendTransaction|eth_sendRawTransaction|eth_sign|personal_sign)\b/],
  ["signer or transaction submission API", /\b(?:getSigner|sendTransaction|signTransaction|sendUncheckedTransaction|broadcastTransaction)\s*\(/],
  ["ethers browser wallet provider", /\bBrowserProvider\s*\(/],
  ["contract deployment factory", /\bContractFactory\s*\(/],
  ["locally constructed signing wallet", /\bnew\s+Wallet\s*\(/],
  ["wallet-writing hook", /\b(?:useWalletClient|useSendTransaction|useWriteContract|useSigner|useConnect)\s*\(/],
  ["wallet integration package", /(?:@walletconnect|@rainbow-me\/rainbowkit|@web3modal|@privy-io|@dynamic-labs|@thirdweb-dev|@coinbase\/wallet-sdk|web3-onboard|connectkit|\bwagmi\b)/],
];

async function collect(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) files.push(...await collect(path));
    else if (entry.isFile() && extensions.has(extname(entry.name))) files.push(path);
  }
  return files;
}

const violations = [];
const files = [...(await Promise.all(roots.map(collect))).flat(), ...additionalFiles];
for (const file of files) {
  const source = await readFile(file, "utf8");
  const lines = source.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    for (const [label, pattern] of blocked) {
      if (pattern.test(lines[index])) {
        violations.push(`${relative(process.cwd(), file)}:${index + 1}: blocked ${label}`);
      }
    }
  }
}

if (violations.length > 0) {
  console.error("Read-only dashboard guard failed:");
  for (const violation of violations) console.error(` - ${violation}`);
  process.exitCode = 1;
} else {
  console.log("Read-only dashboard guard passed: no known wallet, signing, deployment, or transaction-submission APIs found in client source, package manifests/lockfile, HTML entrypoint, or Vite configuration.");
}
