# Read-Only Beta Deployment Guide

This guide covers hosting the public Base research dashboard on Vercel as a static Vite site. The repository includes `vercel.json` for SPA route fallback; Vercel still requires project-level build and environment settings.

## Release boundary

The January 1, 2027 target is a **public read-only research beta**. Deployment must not add wallet connection, signing, contract deployment, transaction submission, or transaction broadcasting. The execution prototype remains separate and unaudited.

Do not publish until the exact source commit has passed the required CI checks and the release gates in [Release readiness](./RELEASE_READINESS.md). Follow the [operations runbook](./READ_ONLY_BETA_OPERATIONS.md) for data-quality review, smoke checks, rollback, and incident response.

## Static hosting contract

The application is a Vite-built static frontend.

| Setting | Required value |
| --- | --- |
| Install command | `npm ci` |
| Build command | `npm run build && npm run check:production && npm run check:production:preview` |
| Publish/output directory | `dist` |
| Runtime | Static files over HTTPS |
| Client-side route fallback | `vercel.json` rewrites application routes to `/index.html` |
| Required public build variable | `VITE_BASE_READ_RPC_URL` |
| Optional build variable | None required for the public dashboard |

The current dashboard should be deployed as static assets only. Do not configure a server-side function, background worker, wallet service, transaction relayer, or secret-bearing runtime as part of this beta.

## Configure the Vercel project

1. In Vercel, import the Git repository `moneyhoardersglobalnetwork/Flashloan` and set the project Root Directory to the repository root.
2. Select the **Vite** Framework Preset. Confirm the Install Command is `npm ci`, the Build Command is `npm run build && npm run check:production && npm run check:production:preview`, and the Output Directory is `dist`. Do not set a separate Development or Serverless Function entry point.
3. **Plan for Vercel's first-deployment rule:** the first deployment of a new project is always a Production deployment, even when initiated from a non-production branch or CLI preview command. Before importing/deploying, decide how to keep that initial deployment non-public: do not assign a public custom domain, and enable deployment protection/access controls as part of project setup. If you cannot confirm protection before the first deployment, postpone the import until the release candidate is approved.
4. After the project exists, set the Production Branch to `main`. Keep the stacked pull requests in review order (`codex/flashloan-hardhat-dashboard` into `codex/flashloan-foundation`, then foundation into `main`); do not promote an unmerged feature branch to the public beta domain.
5. Enable Git-based Preview deployments for pull requests. Review the preview URL and exact commit before any production promotion. Subsequent pushes to non-production branches create Preview deployments.
6. Keep Vercel deployment protection and access controls appropriate to the private project during setup; the eventual public beta URL itself must be intentionally made public.

The root `vercel.json` applies a catch-all rewrite to `/index.html` so direct navigation and refreshes continue to work for Vite SPA routes.

## Configure the Base read endpoint

1. Create or select a Base RPC endpoint intended for browser-side read requests.
2. In Vercel Project Settings → Environment Variables, add `VITE_BASE_READ_RPC_URL` separately for **Preview** and **Production**. Use a read-only endpoint and keep the value public; never put a private credential in this variable.
3. Treat the entire value as public: Vite embeds `VITE_*` variables in browser-delivered assets. Prefer provider-side origin restrictions, quotas, and monitoring where available.
4. Verify the endpoint reports Base chain ID `8453`.
5. Trigger a fresh deployment after changing the variable; changing a Vercel environment setting does not rewrite an already-built bundle.
6. Inspect the deployed dashboard and confirm read requests succeed without connecting a wallet.

Never set a private key, seed phrase, signing credential, or confidential API secret in a `VITE_*` variable. Do not place `BASE_FORK_RPC_URL` in the public hosting environment; it is for local/CI Hardhat fork tests only. Do not commit `.env`.

If the public RPC variable is intentionally unset for a preview, the dashboard must show its setup guidance and must not imply that it is connected or healthy.

## Before publishing

From a clean checkout of the exact release candidate:

```powershell
git rev-parse HEAD
npm ci
npm run check:readonly
npm run contracts:compile
npm test
npm run build
npm run check:production
```

Record the commit SHA and the successful push and pull-request CI run URLs. Run `npm run test:fork:all` separately when `BASE_FORK_RPC_URL` is configured; those tests run against a local fork and do not validate production hosting or prove mainnet safety.

## Deployment smoke review

After deployment, use the exact public URL and verify:

- The page loads over HTTPS and identifies itself as read-only research.
- The deployed build corresponds to the reviewed commit and includes the expected title and description.
- The configured Base RPC endpoint returns chain ID 8453 and current block data.
- Missing RPC configuration, wrong-chain responses, provider errors, stale quotes, unavailable pools, and invalid feed inputs fail visibly and safely.
- The read-only interface contains no wallet-connect, signing, approval, deployment, send-transaction, or execution controls.
- Quote freshness, pinned-block provenance, oracle assumptions, gas assumptions, Base L1 fee exclusion, and research disclaimers remain visible.
- No browser request or delivered asset contains a private credential or signing secret.

The automated `check:production` script checks built HTML metadata and local asset integrity, and enforces a maximum size of 500 KiB for every emitted JavaScript chunk. The `check:production:preview` script starts Vite's production preview server, verifies that the HTML and every referenced local JS/CSS asset are served successfully over HTTP, and checks the responsive viewport and React mount point, confirms key research panels are present across the shipped JavaScript chunks, and verifies the required read-only boundary and research disclaimer copy. CI runs the full validation suite on Linux and also runs the dashboard build, read-only guard, and production smoke checks on Windows to catch developer-platform path and process differences. These are CI smoke checks, not a browser interaction test, penetration test, or security audit. Complete the manual review in [the operations runbook](./READ_ONLY_BETA_OPERATIONS.md).

## Rollback

Keep the last reviewed green release commit and its CI links. If the site is broken, misleading, or exposes an unsafe control:

1. Unpublish or disable the static site using the hosting provider's controls.
2. Record the deployed commit SHA, deployment identifier, CI run URLs, and observed issue.
3. Revert to the last reviewed green read-only build, or leave the site offline until a corrected commit passes the complete release gate.
4. Re-run the deployment smoke review before republishing.

Never respond to a read-only beta incident by enabling transaction signing or execution.

## Vercel rollback and release ownership

Vercel keeps prior deployments available from the project's Deployments view. If a production deployment is broken or misleading, use Vercel's deployment controls to promote the last reviewed green deployment or disable the affected deployment, record the deployment URL and source SHA, and repeat the full smoke review before restoring public traffic. Do not promote a Preview deployment to Production until the ordered PR merge and release gates are complete. Domain assignment and final production promotion require the project owner's Vercel account access and explicit approval.
\n\n## Mobile navigation accessibility\n\nThe responsive sidebar exposes an explicitly named open and close control, reports its expanded state and controlled navigation region, and closes when the Escape key is pressed. The production HTTP preview smoke check verifies the accessible control labels are present in the shipped JavaScript bundle.\n