# Technical Architecture

## Product boundary

A multi-chain EVM system to discover, simulate, approve, and execute atomic DeFi strategies funded by flash liquidity. Strategy scope: DEX arbitrage, lending-market liquidations, and separately reviewed operations such as collateral swaps and debt refinancing. Both automated and manual approval modes are planned. Live execution remains disabled.

## Components

### Off-chain control plane
- Chain registry: chain ID, RPC configuration, finality assumptions, verified protocol deployments, token registry, and feature flags.
- Market-data adapters: pool state, reserves, tick/liquidity data, token metadata, lending positions, oracle data, gas estimates, and block timestamps.
- Opportunity engine: strategy-specific discovery and candidate ranking.
- Route simulator: quote calculations, price impact, DEX fees, lender premium, gas, and conservative execution buffer.
- Risk engine: allowlists, max notional, max slippage, minimum net profit, per-chain limits, stale-data rejection, and kill switch.
- Execution coordinator: manual approval queue and automated policy path. Both use the same risk engine.
- Transaction simulator: fork or eth_call/trace simulation at a pinned block; records block number and hash.
- Observability: structured logs, metrics, opportunity lifecycle, simulation outcomes, and revert reasons.

### On-chain execution plane
- FlashLoanExecutor: narrow entry point; accepts only configured strategy IDs and lender adapters.
- Lender adapters: Aave V3 first; Balancer V3 only after per-chain deployment and settlement verification.
- Strategy modules: arbitrage, liquidation, and future reviewed modules.
- DEX adapters: small, explicitly supported router/pool set; no arbitrary target calls.
- Token/protocol registry: explicit allowlists, events, pause controls.
- Repayment and profit verifier: enforces lender settlement and minimum retained profit.

## Execution lifecycle

1. Indexer observes market or lending-state changes.
2. Strategy creates a candidate containing chain, block, asset, amount, route, protocol IDs, and expected result.
3. Risk engine rejects unsupported or stale candidates.
4. Simulator runs exact calldata against a pinned state.
5. Manual mode displays route, amounts, fees, gas estimate, net-profit estimate, expiry, and simulation evidence. Automated mode checks the same limits.
6. During this phase, transaction submission is restricted to a local fork.
7. Executor verifies caller, chain, strategy, lender, token, target, calldata constraints, and deadline.
8. Strategy executes and lender repayment settles atomically.
9. Executor verifies post-operation balances and minimum profit.
10. Indexer reconciles receipt, gas, realized outcome, and candidate-to-execution metrics.

Scanner output is untrusted. The contract independently enforces critical invariants.

## Strategy design

Every strategy declares supported chains, lenders, assets, protocol adapters, freshness bounds, calldata schema, preconditions, postconditions, repayment asset, minimum-profit rule, fixtures, and adversarial tests.

### Arbitrage
Start with same-chain two-venue routes. Net profit is final balance minus principal, lender premium, DEX fees, execution-cost buffer, and safety margin. Use pool state and route-specific executable liquidity. Reject stale state, unknown fee behavior, unsupported tokens, and insufficient depth.

### Liquidations
Use lending-protocol-specific adapters. Initial research target is Aave V3. Account for health factor, close factor, liquidation bonus, reserve configuration, oracle behavior, eMode, available collateral, and unwind liquidity. Recheck eligibility and profitability in the execution transaction.

### Additional strategies
Collateral swaps and refinancing are separate modules with independent accounting and tests. No generic arbitrary-call or arbitrary-delegatecall strategy is allowed.

## Multi-chain design

Use a shared EVM core and per-chain configuration. Each chain config explicitly includes chain ID, RPC capabilities, finality assumptions, lender addresses, DEX adapters, token addresses/decimals, oracle sources, explorer, fork requirements, and feature flags. Never assume deployments, token addresses, fees, or liquidity match across chains. Symbols are not identifiers; use chain ID plus checksum address.

## Technology direction

- Solidity contracts; Hardhat with TypeScript and npm for compilation, unit tests, fork tests, and local development.
- React + Vite + TypeScript for the operator dashboard; ethers/viem adapters for read-only chain data and local-fork simulation.
- The dashboard remains demo-only until it is connected to validated data services; it does not broadcast transactions.
- PostgreSQL-compatible storage for chain configs, opportunities, approvals, simulations, and audit events. Never store secrets in the database.
- Pin compiler, dependency, and toolchain versions; use lockfiles and reproducible CI.

## Non-goals
- No live deployment or mainnet transaction broadcast in this phase.
- No cross-chain atomic flash-loan arbitrage in the first release.
- No user private-key custody.
- No unrestricted router, token, target, or calldata execution.
- No profitability guarantees.
