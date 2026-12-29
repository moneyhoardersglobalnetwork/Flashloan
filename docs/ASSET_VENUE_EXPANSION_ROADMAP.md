# Ethereum Asset and Venue Expansion Roadmap

## Goal

Improve cross-DEX arbitrage discovery on Ethereum Mainnet only. The product is not multi-chain. Base development is finished for this application.

## Current baseline

- Ethereum Mainnet, chain ID 1.
- Aave V3 active Pool and flash-loan premium read.
- WETH/USDC cross-venue quote comparison across Uniswap V2 and Uniswap V3.
- Both route directions are quoted at one pinned block.
- Indicative net WETH deducts Aave premium and a user-supplied gas-unit ceiling times the RPC fee estimate.
- The dashboard remains read-only.

## Venue expansion sequence

1. **Uniswap V4** — priority integration. Verify Ethereum PoolManager, Quoter, pool keys, hooks, fee semantics and official deployment records. Build a dedicated read-only adapter; do not reuse V3 assumptions.
2. **Curve** — select Ethereum stable/correlated pools only where pool-level depth and swap math support meaningful route comparisons.
3. **Balancer** — evaluate weighted and stable pool quote semantics and vault deployment; require pool-specific tests.
4. **PancakeSwap V3** — verify official Ethereum deployments and meaningful WETH/stablecoin pool depth before enabling.
5. **Other venues** — add only when measured route-level liquidity and volume provide incremental coverage.

## Asset registry

Start with WETH, USDC, USDT, WBTC, cbBTC and wstETH as research candidates, not an allowlist. Verify each Ethereum contract address, decimals, token behavior, Aave reserve/flash-loan availability, venue pool depth, and price-feed provenance before enabling a route. No symbol-only token identity.

## Opportunity quality gates

- Quote all route legs at one pinned block and verify block hash after the scan.
- Use realistic trade sizes and account for price impact and venue fees.
- Include Aave premium and conservative gas assumptions.
- Separate gross return, lender premium, gas, estimated net and missing-cost warnings.
- Reject stale or incomplete snapshots and preserve explicit unavailable reasons.
- Do not call a route profitable without full transaction simulation and a complete cost model.

## Explicitly out of scope

No Base, Arbitrum, Polygon or other network expansion. No wallet signing, transaction submission or live execution. Those are not part of the current product direction.
