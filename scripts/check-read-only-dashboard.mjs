import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { extname, relative, resolve } from "node:path";

const roots = ["src", "public"].map(path => resolve(path)).filter(existsSync);
const additionalFiles = [
  "package.json",
  "package-lock.json",
  "index.html",
  "vite.config.ts",
].map(path => resolve(path)).filter(existsSync);
const extensions = new Set([".ts", ".tsx", ".js", ".jsx"]);
const blocked = [
  ["injected wallet provider", /\b(?:window|globalThis)(?:\s*(?:\?\.|\.)\s*ethereum|\s*\?\.\s*\[\s*["']ethereum["']\s*\]|\s*\[\s*["']ethereum["']\s*\])/],
  ["wallet connection or transaction RPC", /\b(?:eth_requestAccounts|eth_sendTransaction|eth_sendRawTransaction|eth_sign|personal_sign)\b/],
  ["signer or transaction submission API", /\b(?:getSigner|sendTransaction|signTransaction|sendUncheckedTransaction|broadcastTransaction)\s*\(/],
  ["ethers browser wallet provider", /\bBrowserProvider\s*\(/],
  ["contract deployment factory", /\bContractFactory\s*\(/],
  ["locally constructed signing wallet", /\bnew\s+Wallet\s*\(/],
  ["wallet-writing hook", /\b(?:useWalletClient|useSendTransaction|useWriteContract|useSigner|useConnect)\s*\(/],
  ["wallet integration package", /(?:@walletconnect|@rainbow-me\/rainbowkit|@web3modal|@privy-io|@dynamic-labs|@thirdweb-dev|@coinbase\/wallet-sdk|web3-onboard|connectkit|\bwagmi\b)/],
];

const selfTestCases = [
  ["injected wallet provider", "window.ethereum"],
  ["injected wallet provider", "window?.ethereum"],
  ["injected wallet provider", "globalThis?.ethereum"],
  ["injected wallet provider", 'window["ethereum"]'],
  ["injected wallet provider", 'window?.["ethereum"]'],
  ["wallet connection or transaction RPC", '"eth_requestAccounts"'],
  ["wallet connection or transaction RPC", '"eth_sendTransaction"'],
  ["signer or transaction submission API", "provider.getSigner()"],
  ["signer or transaction submission API", "contract.sendTransaction()"],
  ["ethers browser wallet provider", "new BrowserProvider(provider)"],
  ["contract deployment factory", "new ContractFactory(abi, bytecode)"],
  ["locally constructed signing wallet", "new Wallet(privateKey)"],
  ["wallet-writing hook", "useSendTransaction()"],
  ["wallet integration package", '"@privy-io/react-auth"'],
  ["wallet integration package", '"wagmi"'],
];

function runSelfTests() {
  const failures = [];
  for (const [expectedLabel, source] of selfTestCases) {
    const matched = blocked.find(([, pattern]) => pattern.test(source))?.[0];
    if (matched !== expectedLabel) {
      failures.push(`expected "${expectedLabel}" to detect: ${source}`);
    }
  }

  const safeExamples = [
    "new JsonRpcProvider(readOnlyRpcUrl)",
    "provider.getBlockNumber()",
    "contract.getFunction(\"quote\")",
    "const walletStatus = \"No wallet connected\"",
  ];
  for (const source of safeExamples) {
    const matched = blocked.find(([, pattern]) => pattern.test(source))?.[0];
    if (matched) failures.push(`safe read-only example incorrectly matched "${matched}": ${source}`);
  }

  if (failures.length > 0) {
    console.error("Read-only guard self-tests failed:");
    for (const failure of failures) console.error(` - ${failure}`);
    return false;
  }
  console.log(`Read-only guard self-tests passed (${selfTestCases.length} blocked patterns and ${safeExamples.length} safe examples).`);
  return true;
}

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

const selfTestsPassed = runSelfTests();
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

if (!selfTestsPassed || violations.length > 0) {
  console.error("Read-only dashboard guard failed:");
  for (const violation of violations) console.error(` - ${violation}`);
  process.exitCode = 1;
} else {
  console.log("Read-only dashboard guard passed: no known wallet, signing, deployment, or transaction-submission APIs found in client source, public assets, package manifests/lockfile, HTML entrypoint, or Vite configuration.");
}
