import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const host = "127.0.0.1";
const port = 4173;
const origin = `http://${host}:${port}`;
const viteCli = new URL("../node_modules/vite/bin/vite.js", import.meta.url);
const server = spawn(process.execPath, [fileURLToPath(viteCli), "preview", "--host", host, "--port", String(port), "--strictPort"], {
  stdio: ["ignore", "pipe", "pipe"],
});
let serverOutput = "";
for (const stream of [server.stdout, server.stderr]) {
  stream.setEncoding("utf8");
  stream.on("data", chunk => { serverOutput = (serverOutput + chunk).slice(-4000); });
}

const failures = [];
let ready = false;

try {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`Vite preview exited early (code ${server.exitCode}).`);
    try {
      const response = await fetch(origin);
      if (response.ok) {
        const html = await response.text();
        if (!html.includes("<title>FlashLoan | Base Research Console</title>")) {
          failures.push("preview server did not serve the expected research-console HTML");
        }
        if (!/read-only/i.test(html)) failures.push("preview HTML is missing the read-only description");
        if (!/<meta\s+name=["']viewport["']/i.test(html)) failures.push("preview HTML is missing the responsive viewport declaration");
        if (!/<div\s+id=["']root["']\s*>/i.test(html)) failures.push("preview HTML is missing the React root mount element");
        const assets = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map(match => match[1]);
        if (assets.length === 0) failures.push("preview HTML did not reference emitted JS or CSS assets");

        const javascriptBundles = [];
        for (const asset of assets) {
          const url = new URL(asset, origin);
          if (url.origin !== origin) {
            failures.push(`preview references a non-local asset: ${asset}`);
            continue;
          }
          const assetResponse = await fetch(url);
          if (!assetResponse.ok) {
            failures.push(`asset request failed (${assetResponse.status}): ${asset}`);
            continue;
          }
          const body = await assetResponse.arrayBuffer();
          const type = asset.endsWith(".js") ? "javascript" : "css";
          const contentType = assetResponse.headers.get("content-type") ?? "";
          if (type === "javascript" && !/javascript|ecmascript/i.test(contentType)) {
            failures.push(`JavaScript asset has unexpected content type (${contentType}): ${asset}`);
          }
          if (type === "css" && !/text\/css/i.test(contentType)) {
            failures.push(`CSS asset has unexpected content type (${contentType}): ${asset}`);
          }
          if (body.byteLength === 0) failures.push(`asset response was empty: ${asset}`);

          if (type === "javascript") {
            javascriptBundles.push(new TextDecoder().decode(body));
          }
        }

        const productionJavaScript = javascriptBundles.join("\\n");
        const requiredResearchCopy = [
          "EXECUTION PATH",
          "Public research beta",
          "No wallet signing",
          "no execution or profit is guaranteed",
          "Base research overview",
          "Base read-only quote",
          "Base Aave V3 flash-loan premium",
          "Base multi-venue opportunity scanner",
          "Open navigation menu",
          "Close navigation menu",
          "aria-controls",
          "aria-expanded",
        ];
        for (const phrase of requiredResearchCopy) {
          if (!productionJavaScript.includes(phrase)) {
            failures.push(`production JavaScript is missing required read-only disclosure "${phrase}"`);
          }
        }
        ready = true;
        break;
      }
    } catch (error) {
      if (error?.name !== "TypeError") throw error;
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }

  if (!ready) throw new Error("Vite preview did not become ready within 15 seconds.");
  if (failures.length) {
    console.error("Production preview smoke check failed:");
    for (const failure of failures) console.error(` - ${failure}`);
    process.exitCode = 1;
  } else {
    console.log("Production preview smoke check passed: HTTP HTML response and every referenced local JS/CSS asset were served successfully.");
  }
} catch (error) {
  console.error(`Production preview smoke check failed: ${error.message}`);
  if (serverOutput.trim()) console.error(serverOutput.trim());
  process.exitCode = 1;
} finally {
  if (server.exitCode === null) {
    server.kill("SIGTERM");
    await Promise.race([
      new Promise(resolve => server.once("exit", resolve)),
      new Promise(resolve => setTimeout(resolve, 2_000)),
    ]);
    if (server.exitCode === null) server.kill("SIGKILL");
  }
}
