# Ethereum Trading Terminal — Development Runbook

## Supported networks

- Market data and quote discovery: Ethereum Mainnet (chain ID 1).
- Transaction testing: local Ethereum Mainnet fork (chain ID 31337) only.
- Base development is finished for this application.
- Public testnet transaction execution is not enabled until a dedicated Sepolia adapter/deployment suite is reviewed.
- Mainnet transaction broadcasting is disabled.

## Environment

VITE_ETHEREUM_READ_RPC_URL=
VITE_ETHEREUM_FLASH_ENGINE_ADDRESS=
ETHEREUM_FORK_RPC_URL=
ETHEREUM_FORK_BLOCK=

VITE variables are embedded in browser assets. The read RPC URL must be public and read-only. The fork engine address must point to a contract deployed only to the local chain 31337. Keep the fork RPC URL server-side and never put private keys in application environment variables.

## Start a local Ethereum fork

1. Set ETHEREUM_FORK_RPC_URL to a private/read-only Ethereum Mainnet RPC endpoint.
2. Optionally set ETHEREUM_FORK_BLOCK to pin the fork.
3. Run npm ci, npm run contracts:compile, then npm run contracts:node:ethereum.
4. Add the local network to MetaMask:
   - RPC URL: http://127.0.0.1:8545
   - Chain ID: 31337
   - Currency: ETH
5. Use only a disposable Hardhat test account. Never import a wallet containing real funds into a local testing workflow.

## Deploy fork contracts

In a second terminal, with the same ETHEREUM_FORK_RPC_URL configured, run npm run deploy:fork:ethereum.

The script deploys the policy registry, DEX policy, typed Uniswap V3 adapter, round-trip executor and Aave flash-loan engine; it binds the components and allowlists only the configured lender, assets, strategy, router and discovered WETH/LINK-USDC pools. It prints the local engine address.

Set the printed address in local .env as VITE_ETHEREUM_FLASH_ENGINE_ADDRESS, then restart Vite. Do not set a mainnet engine address in Vercel.

## Run the terminal

Run npm run dev. Connect MetaMask, switch to local chain 31337, select WETH or LINK, scan routes using an Ethereum Mainnet read endpoint, and select a supported Uniswap V3/V3 route to test the fork executor. The app rechecks chain ID immediately before sending.

## Tests

npm run check:execution-boundary
npm run test:ui
npm run contracts:compile
npm test
npm run test:fork:ethereum
npm run build
npm run check:production
npm run check:production:preview

The Ethereum fork smoke suite is skipped unless ETHEREUM_FORK_RPC_URL is set. It validates Aave reserve state and an atomic two-leg Uniswap V3 route that deliberately reverts when the requested profit floor is impossible.

## Market-data interpretation

DexScreener metrics are off-chain market context. On-chain quotes are block-pinned. The LINK gas-cost estimate is converted from WETH using a direct same-block quote; if no conversion route is available, LINK net estimates are withheld. Aave flash-loan flags and liquidity are dynamic and must be checked again before execution.

## Release safety

The local fork contracts hard-revert unless chain ID is 31337. The browser app permits transaction submission only on chain ID 31337 with a configured engine address. Mainnet execution is not enabled. This is not an independent audit; do not use real funds during testing.
