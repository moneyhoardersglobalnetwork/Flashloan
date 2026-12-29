import { existsSync } from "node:fs";
import { readFile, readdir, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";

const dist = resolve("dist");
const indexPath = resolve(dist, "index.html");
const failures = [];

if (!existsSync(indexPath)) {
  failures.push("dist/index.html is missing; run npm run build first");
} else {
  const html = await readFile(indexPath, "utf8");
  if (!/<title>FlashLoan \| Ethereum Liquidity Terminal<\/title>/.test(html)) {
    failures.push("production HTML is missing the expected FlashLoan Ethereum terminal title");
  }
  if (!/<meta name="description" content="[^"]*fork-only execution controls[^"]*"/i.test(html)) {
    failures.push("production HTML is missing its fork-first execution description");
  }
  const assetPaths = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map(match => match[1]);
  if (assetPaths.length === 0) failures.push("production HTML does not reference any emitted JS or CSS assets");
  for (const asset of assetPaths) {
    if (/^(?:https?:)?\/\//i.test(asset)) {
      failures.push(`production entry references an external asset: ${asset}`);
      continue;
    }
    const normalized = asset.replace(/^\//, "");
    const path = resolve(dist, normalized);
    const relativeAssetPath = relative(dist, path);
    const escapesDist = relativeAssetPath === ".." || relativeAssetPath.startsWith(`..${sep}`) || isAbsolute(relativeAssetPath);
    if (escapesDist || !existsSync(path) || !(await stat(path)).isFile()) {
      failures.push(`referenced production asset is missing or escapes dist/: ${asset}`);
    }
  }
  const assetsDir = resolve(dist, "assets");
  const javascriptAssets = existsSync(assetsDir)
    ? (await readdir(assetsDir)).filter(name => /\.js$/.test(name))
    : [];
  if (javascriptAssets.length === 0) {
    failures.push("production assets directory contains no JavaScript bundle");
  }

  const maxJavaScriptBytes = 500 * 1024;
  for (const asset of javascriptAssets) {
    const assetPath = resolve(assetsDir, asset);
    const { size } = await stat(assetPath);
    if (size > maxJavaScriptBytes) {
      failures.push(`JavaScript chunk exceeds the 500 KiB production budget (${size} bytes): ${asset}`);
    }
  }
}

if (failures.length) {
  console.error("Production build smoke check failed:");
  for (const failure of failures) console.error(` - ${failure}`);
  process.exitCode = 1;
} else {
  console.log("Production build smoke check passed: Ethereum terminal HTML and all referenced local JS/CSS assets are present.");
}
