# Research and Validation Plan

## Objective

Select only lender, chain, asset, and venue combinations with verified deployments, sufficient executable liquidity, predictable settlement, and repeatable fork-test coverage. Research does not authorize deployment or trading.

## Lender research

### Aave V3
For each chain:
- Confirm PoolAddressesProvider and Pool addresses from Aave's official deployment registry.
- Confirm the reserve is active and flash-loan borrowing is enabled.
- Read FLASHLOAN_PREMIUM_TOTAL at the pinned fork block; never assume the documented initial premium is current.
- Verify callback interface, allowance/repayment flow, and reserve liquidity.
- Prefer flashLoanSimple for a single-asset loan when suitable; use multi-asset flashLoan only when strategy requirements justify it.
- Record chain, block, address, code hash, reserve configuration, premium, and test evidence.

### Balancer V3
- Verify Vault deployment per chain using official deployment documentation.
- Confirm unlock/settlement semantics and actual available token balances.
- Confirm the target asset and venue ecosystem provide practical liquidity.
- Do not assume zero fees or chain coverage without verifying current contracts and docs.
- Implement only after a dedicated adapter and fork suite exist.

## Strategy research

### DEX arbitrage
Measure executable depth, fee-adjusted quote divergence, price impact, concentrated-liquidity tick traversal, DEX fees, lender premium, L1/L2 gas components, safety margin, quote staleness, revert probability, and MEV competition. Record repeated fork simulation outcomes. Begin with same-chain two-venue arbitrage.

### Lending liquidations
For each protocol and chain, document supported reserves, health factor, close factor, liquidation bonus, oracle and eMode behavior. Monitor protocol state, not a single third-party alert. Simulate debt repayment, collateral receipt, unwind, lender repayment, and net result. Stress test oracle delays, boundary health factors, paused reserves, and competing liquidators. Aave V3 is the first liquidation adapter research target.

### Additional strategies
Prioritize collateral swaps and refinancing only after arbitrage and liquidation foundations are stable. Each module needs its own specification, accounting proof, limits, and negative tests.

## Chain rollout

### Stage 1: Base
First implementation and fork target. Verify Aave V3 deployment and reserves from official sources. Research Aerodrome and Uniswap V3/V4 pool depth; include PancakeSwap only after deployment and liquidity validation. Base Mainnet chain ID is 8453; Base Sepolia is 84532. Mainnet fork tests run locally and must not broadcast transactions to Base.

### Stage 2: Ethereum and Arbitrum
Ethereum chain ID 1; Arbitrum One chain ID 42161. Research liquidity, costs, competition, and protocol-specific configurations. Repeat all deployment, token, oracle, and venue verification from scratch.

### Stage 3: Polygon and additional EVM networks
Polygon PoS chain ID 137. Add only when lender support, liquidity, RPC/fork tooling, and meaningful strategy opportunities are evidenced.

## Initial asset universe (candidates, not an allowlist)

- WETH
- USDC
- USDT
- WBTC
- cbBTC where native chain liquidity and protocol support are verified
- wstETH for advanced correlated-asset routes

For every asset record canonical chain address, decimals, wrapper/issuer, transfer behavior, lender reserve status, DEX pools, executable depth, oracle source, and admin/freeze risks.

BOP is a future research candidate. Do not include it in initial execution until independent venues, sustainable liquidity, reliable exit routes, and manipulation resistance are demonstrated.

## Venue candidates

- Base: Aerodrome, Uniswap V3/V4, PancakeSwap.
- Ethereum: Uniswap, Curve, Balancer.
- Arbitrum: Uniswap, Camelot, Ramses.
- Polygon: select venues after current pool-level research.

Verify official router/PoolManager/factory addresses, pool implementation, fee model, callback semantics, token ordering, quote math, and liquidity at the simulation block.

## Evidence record

Every integration records official source URLs and retrieval date; chain ID and pinned block; addresses and code hashes; assets, decimals, and pool IDs; lender fee and available liquidity; quote source; gas/fee assumptions; fork results; limitations; and a decision (research, fork-test, rejected, or deferred).

No protocol is supported merely because it appears on a dashboard or aggregator list.

## Official starting references

- Aave V3 flash loans: https://aave.com/docs/aave-v3/guides/flash-loans
- Aave V3 Pool: https://aave.com/docs/aave-v3/smart-contracts/pool
- Aave deployments: https://aave.com/docs/resources/addresses
- Balancer V3 flash loans: https://docs.balancer.fi/concepts/vault/flash-loans.html
- Uniswap V3 flash swaps: https://developers.uniswap.org/docs/protocols/v3/guides/flash-swaps/getting-started
- Uniswap V4 architecture: https://developers.uniswap.org/docs/protocols/v4/concepts/architecture
- Base network connection: https://docs.base.org/get-started/connect-to-base
- Arbitrum introduction: https://docs.arbitrum.io/get-started/arbitrum-introduction

## Completion criteria

All addresses verified; fees and reserve state read at pinned blocks; pool-level depth measured; net-profit model independently reproduced; fork simulations reproducible; unsupported combinations excluded.
