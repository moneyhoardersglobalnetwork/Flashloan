# Read-Only Beta Deployment Guide

This guide covers the Ethereum Mainnet-only FlashLoan research dashboard on Vercel as a static Vite site.

## Product boundary

FlashLoan supports **Ethereum Mainnet only (chain ID 1)**. Base development is finished for this application. The public dashboard is read-only and does not connect wallets, request signatures, approve tokens, deploy contracts, submit transactions or broadcast transactions.

Do not publish until the exact source commit has passed required CI checks and the gates in [Release readiness](./RELEASE_READINESS.md). Follow the [operations runbook](./READ_ONLY_BETA_OPERATIONS.md) for RPC, quote and smoke review.

## Static hosting settings

| Setting | Required value |
| --- | --- |
| Framework | Vite |
| Install command | `npm ci` |
| Build command | `npm run build && npm run check:production && npm run check:production:preview` |
| Output directory | `dist` |
| Runtime | Static files over HTTPS |
| Browser RPC variable | `VITE_ETHEREUM_READ_RPC_URL` |

The application should be deployed as static assets only. Do not configure a server-side signer, transaction relayer, wallet service, background executor or secret-bearing runtime.

## Configure Vercel

1. Use the repository `moneyhoardersglobalnetwork/Flashloan` and repository root as the project root.
2. Select the Vite framework preset and confirm the settings above.
3. Set the production branch to `main`; use pull-request previews for review.
4. Keep deployment protection appropriate to the owner's public-beta decision.
5. Assign a public domain only after the exact Ethereum-only build has passed review.

## Configure Ethereum RPC

1. Configure `VITE_ETHEREUM_READ_RPC_URL` for Preview and Production.
2. Use an Ethereum Mainnet read-only endpoint. The URL is embedded in browser assets and must be treated as public.
3. Prefer provider-side origin restrictions, quotas and monitoring.
4. Verify the endpoint reports chain ID 1.
5. Trigger a fresh deployment after changing the variable; an existing bundle is not rewritten by an environment change.
6. Never set private keys, seed phrases, signing credentials or confidential API secrets in any `VITE_*` variable.

If the variable is unset, the dashboard uses the public Ethereum RPC fallback at `https://ethereum-rpc.publicnode.com`, which may be rate-limited. Provider errors must remain visible; do not silently substitute another chain.

## Before publishing

From a clean checkout of the exact candidate:

```powershell
git rev-parse HEAD
npm ci
npm run check:readonly
npm run contracts:compile
npm test
npm run build
npm run check:production
npm run check:production:preview
```

Record the commit SHA and successful CI run URLs. The automated production checks verify built HTML, local assets, chunk budgets, the preview HTTP response and required Ethereum-only/read-only copy. They are smoke checks, not a browser interaction test, penetration test or security audit.

## Deployment smoke review

- Confirm the page identifies Ethereum Mainnet and chain ID 1.
- Confirm the light-only layout is legible at desktop and mobile widths.
- Confirm the scanner compares Uniswap V2/V3 route directions and reports pinned-block provenance.
- Confirm Aave premium, gas assumptions, and all estimate caveats are visible.
- Confirm wrong-chain responses, RPC errors and unavailable pools fail visibly.
- Confirm no wallet signing or transaction-writing control exists.
- Confirm no Base, Arbitrum, Polygon or other network selector is present.
- Confirm no browser asset contains a private credential or signing secret.

## Rollback

If the site is broken or misleading:
1. Disable/unpublish the static site through Vercel.
2. Record the deployment URL, source SHA and CI run.
3. Restore the last reviewed green Ethereum-only read-only deployment, or keep the site offline until a corrected commit passes CI.
4. Repeat the smoke review before restoring public traffic.

Never remediate a dashboard incident by enabling wallet signing or live execution.
