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
- `FlashLoanPolicyRegistry`: explicit operator, lender, token, and strategy allowlists with pause controls.
- `DexExecutionPolicy`: fail-closed router, pool, token, and per-router selector allowlists; rejects zero swap bounds, identical tokens, malformed/oversized calldata, and paused validation.
- `UniswapV3SingleHopAdapter`: Base-only typed SwapRouter02 exact-input single-hop adapter. Only its immutable executor may call it; it resolves pools through the configured Uniswap V3 factory, validates the exact router selector and allowlisted pool/tokens, enforces deadline/minimum output, uses exact temporary approvals, and checks input/output balance deltas. It does not accept arbitrary calldata or caller-selected recipients.
- `AaveV3BaseFlashEngine`: first single-asset Aave V3 `flashLoanSimple` receiver kernel on Base. It resolves the current Pool through the addresses provider, authenticates the callback sender and initiator, binds callback parameters to the active operation, enforces premium/deadline bounds, uses temporary exact approvals, and checks minimum retained profit before authorizing repayment.
- `BaseUniswapV3RoundTripExecutor`: test-focused Base-only prototype that receives the engine's temporary borrowed-asset allowance and performs two typed Uniswap V3 swaps (asset → intermediate → asset) through one bound adapter. Deployment is staged to avoid a constructor-time circular code check: deploy executor, deploy adapter with executor address, bind adapter once, deploy engine, then bind engine once. It enforces per-leg minimum outputs and exact intermediate/borrowed-asset balance restoration. This is a same-venue round-trip primitive, not arbitrage or a profitability guarantee. Unit tests use mock Aave/router contracts, and an opt-in Base fork integration test has successfully exercised both real Uniswap V3 legs inside a real Aave callback on a local fork with an atomic profit-floor rollback.
- Immutable strategy executor: receives a temporary allowance for the borrowed amount. It is a trust boundary and must be reviewed and constrained before any production strategy is added.
- Typed strategy modules and DEX adapters: still not implemented. `DexExecutionPolicy` is a policy primitive only; it does not decode router-specific calldata, quote routes, enforce price impact, or make external calls. A typed adapter must validate every encoded argument and only then call an explicitly approved venue. No arbitrary target calls or delegatecall.

The current engine is a kernel, not a complete trading system. It does not itself calculate quotes, enforce venue-specific slippage, or implement arbitrage/liquidation logic; those checks belong in a future reviewed strategy executor and must be tested independently.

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
