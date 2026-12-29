# FlashLoan

Ethereum L1 flash-loan arbitrage terminal focused on **WETH (primary)** and **LINK (secondary)**.

## Product direction

Ethereum Mainnet is the sole market-data and route-discovery network. Base development is finished for this application. The terminal compares WETH/USDC, LINK/USDC and direct WETH/LINK routes across Uniswap V2, Uniswap V3, Uniswap V4 (ETH/USDC volatile-hook pool) and PancakeSwap V3, with Curve and Balancer pool discovery presented in the venue workspace.

The dashboard includes DexScreener market context, token price/24h change/volume/liquidity summaries, Aave V3 reserve status, pinned-block DEX quotes, route costs, wallet connection, and a local-fork execution panel.

## Execution boundary

- Wallet connection is supported through an injected EIP-1193 provider.
- Market data and quotes are read from Ethereum Mainnet (chain ID 1).
- Transaction submission is restricted to a locally forked Ethereum network with chain ID 31337 and a configured test engine address.
- Mainnet transaction broadcasting is deliberately disabled until the Ethereum engine, DEX adapters, threat model and independent audit are complete.
- The initial execution panel supports only the first reviewed Uniswap V3 two-leg strategy shape. Other venues are quote/research only until their typed execution adapters and tests are complete.
- Do not put private keys, seed phrases, or signing secrets in VITE environment variables.

## Market data and routes

- DexScreener API provides market price, 24h price change, tracked pair liquidity, volume and pool links.
- Aave V3 Ethereum PoolAddressesProvider resolves the active Pool at the pinned scan block.
- The engine reads the Aave flash-loan premium, reserve flash-loan-enabled bit and available token balance for WETH or LINK.
- Uniswap V2 Router02, Uniswap V3 QuoterV2, the official Uniswap V4 ETH/USDC volatile-hook pool and PancakeSwap V3 QuoterV2 provide cross-venue quotes through USDC and direct WETH/LINK pools.
- Uniswap V3 and PancakeSwap V3 fee tiers are queried independently; the V4 hook pool uses its dynamic-fee key. Unavailable pools are surfaced rather than treated as zero-cost routes.
- Every route uses the same pinned block; the block hash is rechecked after quotes are collected.
- Quote results and net-return estimates are not transaction simulations or profit guarantees.

## Protocol references

| Protocol | Ethereum Mainnet reference |
| --- | --- |
| Aave V3 PoolAddressesProvider | `0x2f39d218133AFaB8F2B819B1066c7E434Ad94E9e` |
| Uniswap V2 Router02 | `0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D` |
| Uniswap V3 QuoterV2 | `0x61fFE014bA17989E743c5F6cB21bF9697530B21e` |
| PancakeSwap V3 QuoterV2 | `0xB048Bbc1Ee6b733FFfCFb9e9CeF7375518e25997` |
| Uniswap V4 PoolManager | `0x000000000004444c5dc75cB358380D2e3dE08A90` |
| Uniswap V4 Quoter | `0x99bd42B2B22e531f283b7F8a86dFf631EB16A9D1` |
| Uniswap V4 StateView | `0x7ffe42c4a5deea5b0fec41c94c136cf115597227` |
| Uniswap V4 VolatilePairHook | `0x000022Ec4eBD6b12294396E852E4C3876b253Cc0` |
| Uniswap V4 ETH/USDC Pool ID | `0x98316e8405502774a5d0a0761276b5d26505a8195c1905169864008d5e7a3eea` |
| Curve Router v2 | `0x45312ea0eFf7E09C83CBE249fa1d7598c4C8cd4e` |
| Balancer V2 Vault | `0xBA12222222228d8Ba445958a75a0704d566BF2C8` |
| PancakeSwap V3 Factory | `0x0BFbCF9fa4f9C56B0F40a671Ad40E0805A091865` |

## Core assets

- WETH: `0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2`
- LINK: `0x514910771AF9Ca656af840dff83E8264EcF986CA`
- USDC intermediate: `0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48`

## Development

Requirements: Node.js 22.12+ (Node.js 22 LTS) and npm.

```bash
npm ci
npm run dev
```

Environment variables:
- `VITE_ETHEREUM_READ_RPC_URL`: public read-only Ethereum Mainnet endpoint.
- `VITE_ETHEREUM_FLASH_ENGINE_ADDRESS`: local fork engine deployment address only. The UI permits execution only on chain ID 31337.

Validation:
```bash
npm run typecheck
npm run contracts:compile
npm test
npm run build
npm run check:execution-boundary
npm run check:production
npm run check:production:preview
```

## Important limitations

- The quote scanner directly queries Uniswap V2, Uniswap V3, the official Uniswap V4 ETH/USDC volatile-hook pool, and PancakeSwap V3. V4 WETH quotes use native ETH/USDC as a 1:1 WETH proxy; wrap/unwrap execution and gas are not yet simulated. Curve and Balancer require pool-specific route adapters. Their cards are not claims of live quote support.
- DEX quotes are not guaranteed executable prices. The current gas model is an operator-set gas ceiling multiplied by the RPC fee estimate and excludes MEV, failed-transaction costs, gas variance, and full atomic transaction simulation.
- Aave reserve configuration and liquidity are dynamic. The app checks the flash-loan-enabled flag and current reserve token balance at the selected block. This does not guarantee a loan will be available at execution time.
- WETH and LINK use 18 decimals; USDC uses 6. Asset identity is always the contract address, not a ticker symbol.
- The legacy Base Solidity kernel and Base fork fixtures are unsupported legacy artifacts. They are not part of the Ethereum runtime and must not be deployed.

## Security

The local fork workflow is for development and simulation. Do not use real funds while testing. Independent audit and remediation are required before enabling any mainnet transaction broadcasting.

Support: [GitHub issue tracker](https://github.com/moneyhoardersglobalnetwork/Flashloan/issues). Never post private keys, seed phrases, RPC credentials or sensitive wallet data.
