# Deployment Guide — Ethereum Trading Terminal

## Hosting model

The public Vercel deployment serves the Vite dashboard and market-data UI. It is not an execution backend. The local fork execution harness is operated separately on the developer's machine.

## Product boundary

- Market data / quote discovery: Ethereum Mainnet (chain ID 1).
- Wallet connection: injected EIP-1193 wallets.
- Transaction submission: local fork chain ID 31337 only, with a configured local engine contract.
- Mainnet transaction broadcasting: disabled.
- Base development: finished for this application.

## Vercel settings

| Setting | Value |
| --- | --- |
| Framework | Vite |
| Install | npm ci --include=optional --no-audit --no-fund |
| Build | npm run build && npm run check:execution-boundary && npm run check:production && npm run check:production:preview |
| Output | dist |
| Node | 22.x |

Configure VITE_ETHEREUM_READ_RPC_URL as a public Ethereum Mainnet read-only endpoint. This VITE variable is bundled into the browser and must be treated as public.

Do not configure VITE_ETHEREUM_FLASH_ENGINE_ADDRESS in Vercel. The local fork engine address belongs only in the developer's local .env file. Never place private keys, seed phrases or signing credentials in VITE variables or Vercel environment variables.

## Local fork execution

1. Set ETHEREUM_FORK_RPC_URL in local .env to a read-only Ethereum Mainnet RPC endpoint.
2. Optionally set ETHEREUM_FORK_BLOCK to pin the fork.
3. Start the local node with npm run contracts:node:ethereum.
4. Deploy the fork contracts with npm run deploy:fork:ethereum.
5. Copy the printed engine address to local .env as VITE_ETHEREUM_FLASH_ENGINE_ADDRESS.
6. Restart Vite and connect a disposable Hardhat test wallet on chain ID 31337.
7. The UI permits transaction submission only on chain ID 31337. Mainnet and public testnets remain blocked.

The fork deployment helper allowlists only the configured Aave lender, WETH/LINK assets, Uniswap V3 router, strategy and discovered pools. It is an experimental harness, not audited production software.

## CI and local validation

```powershell
npm ci
npm run check:execution-boundary
npm run test:ui
npm run contracts:compile
npm test
npm run test:fork:ethereum
npm run build
npm run check:production
npm run check:production:preview
```

The Ethereum fork test suite is skipped unless ETHEREUM_FORK_RPC_URL is configured. Keep fork RPC credentials local and never commit .env.

## Preview and rollback

Review Vercel preview deployments before promotion. Confirm the wallet can connect, mainnet quotes load, the WETH/LINK selector works, and mainnet wallet state does not expose an execution path. For rollback, restore the last reviewed deployment and keep transaction submission disabled.
