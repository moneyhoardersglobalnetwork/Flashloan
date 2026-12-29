# FlashLoan

Ethereum-mainnet-only, read-only flash-loan arbitrage research dashboard.

## Product direction

**Ethereum mainnet (chain ID 1) is the sole supported network for this application. Base development is finished and is not an active target.** The dashboard is intentionally focused on Ethereum rather than presenting a multi-chain control center.

The current read-only scanner compares WETH → USDC → WETH quotes across Uniswap V2 and Uniswap V3 at one pinned Ethereum block. It reads the active Aave V3 Pool and flash-loan premium from the official Ethereum PoolAddressesProvider. The interface is light-only and focused on route results, costs, and data quality.

This is an early research implementation, not an execution system. The public dashboard does not connect a wallet, request signatures, approve tokens, deploy contracts, create transactions, or broadcast transactions.

## Research and safety boundary

- Chain ID is checked against Ethereum mainnet (1); a different chain is rejected.
- Route quotes use read-only `eth_call` at one pinned block and verify the block hash again after the scan.
- The initial venue set is Uniswap V2 and V3. Uniswap V4, Curve, Balancer, PancakeSwap and other venues are not enabled until their Ethereum adapters are independently verified and tested.
- The scanner subtracts the Aave V3 premium and an operator-supplied gas-unit ceiling multiplied by the RPC fee estimate. It is an indicative estimate, not a complete transaction simulation.
- WETH is treated as 1:1 with ETH only to denominate gas cost. This does not protect against a WETH depeg.
- Quote failures are reported as unavailable; missing quotes are never treated as zero-cost routes.
- No quote or estimated profit is guaranteed. Market state can change before a transaction could be executed.

**Base development is over for this application.** Historical Base-only contract prototypes and fork fixtures may remain in the repository as legacy engineering artifacts during migration, but they are not imported by the dashboard, are not part of the supported runtime, and must not be configured or deployed as part of this Ethereum-only product.

## Requirements

- Node.js 22.12+ (Node.js 22 LTS)
- npm

## Install and run

```bash
npm ci
npm run dev
```

Open http://localhost:5173.

## Environment

Copy `.env.example` to `.env` and optionally set:

- `VITE_ETHEREUM_READ_RPC_URL`: browser-visible, read-only Ethereum mainnet RPC URL.
- `ETHEREUM_FORK_RPC_URL`: reserved for local Hardhat Ethereum fork validation; never exposed to the browser.
- `ETHEREUM_FORK_BLOCK`: optional pinned Ethereum block for reproducible fork tests.

If no browser RPC is configured, the dashboard uses the public Ethereum endpoint `https://ethereum-rpc.publicnode.com`, which may be rate-limited. Prefer a provider endpoint with suitable origin restrictions and quotas. Vite `VITE_*` variables are visible in the browser bundle; never put private keys, signing credentials, or private API secrets in them.

## Validation

```bash
npm run check:readonly
npm run contracts:compile
npm test
npm run build
npm run check:production
npm run check:production:preview
```

The optional Base fork commands have been removed from the normal developer workflow. Legacy Base fork fixtures are not part of the Ethereum product validation gate.

## Current dashboard capabilities

- Ethereum mainnet network identity and strict chain ID validation.
- Aave V3 Ethereum Pool discovery and flash-loan premium read at the scan block.
- Uniswap V2 Router02 and Uniswap V3 QuoterV2 read-only quotes for WETH/USDC.
- Both cross-venue directions with supported Uniswap V3 fee tiers.
- Pinned-block route quotes and post-scan block-hash verification.
- Gross WETH delta, Aave premium, gas-unit ceiling, estimated gas cost and indicative net WETH estimate.
- Light-only responsive dashboard with clear read-only and risk disclosures.

## Next venue milestones

1. Validate Uniswap V4 Ethereum PoolManager, Quoter, pool keys, hooks and fee semantics; build a dedicated read-only adapter.
2. Add Curve and Balancer only where pool-level depth and executable trade sizes justify the integration.
3. Evaluate PancakeSwap V3 on Ethereum after verifying official deployments and route liquidity.
4. Expand the token registry only after address, decimals, transfer behavior, Aave reserve status, liquidity and oracle provenance are verified.

## Legacy contract prototypes

The Solidity flash-loan kernel and same-venue executor were originally developed against Base. They are not part of the Ethereum dashboard's supported route path and must not be represented as Ethereum-ready or deployed to Ethereum. A separate Ethereum contract migration, test suite, security review and audit gate are required before any future on-chain execution work.

## Support

For questions or bug reports, use the [GitHub issue tracker](https://github.com/moneyhoardersglobalnetwork/Flashloan/issues). Never include private keys, seed phrases, RPC credentials, wallet balances, or other sensitive personal information.

## Disclaimer

Experimental software for research and education. Not financial advice. Quotes, rankings and estimated net values are indicative only, can become stale immediately, and are not offers or guarantees of executable profit. Mainnet execution is disabled.
