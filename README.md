# FlashLoan

Security-first, multi-chain EVM flash-loan research and execution engine.

## Current status

The project uses **Hardhat + TypeScript + npm** for Solidity development and tests, with a React + Vite operator dashboard. Base is the first fork-testing target. Planned strategy families are DEX arbitrage, lending liquidations, and separately reviewed atomic DeFi operations. Both manual approval and automated policy modes are in scope.

**Safety boundary:** no live deployment and no live mainnet execution are authorized. The dashboard currently uses illustrative local data only; it does not connect a wallet, generate executable calldata, or broadcast transactions.

## Requirements

- Node.js 22.12+ (the package engine requirement; Node.js 22 LTS or newer is recommended)
- npm

## Install and run

```bash
npm install
npm run dev
```

Open http://localhost:5173 for the dashboard.

## Hardhat commands

```bash
npm run contracts:compile
npm run contracts:test
npm run build
npm test
npm run test:fork
```

Optional local Base fork configuration:
1. Copy `.env.example` to `.env`.
2. Set `BASE_FORK_RPC_URL` to a Base RPC endpoint used only for local fork reads.
3. Optionally set `BASE_FORK_BLOCK` to pin the fork state.
4. Run `npm run test:fork` for Aave deployment/reserve checks plus a simulated WETH flash loan against the real Aave Pool on the local fork. The integration test deploys the engine, registry, and a mock executor locally; the mock executor is pre-funded with wrapped native ETH to represent strategy output. This validates the real Aave callback and repayment path, not a DEX trade or profitable strategy. The fork tests are skipped when no fork RPC is configured.
5. All test transactions execute only inside Hardhat's local fork state; they are not broadcast to Base. For interactive work, run `npx hardhat node` to start the local fork. Never point transaction scripts at the live Base RPC.

Do not put private keys in the repository. The current setup does not require a wallet key.

## Dashboard

The dashboard provides multi-network status, strategy filters, illustrative opportunities and estimates, opportunity review, local simulation-state interactions, manual approval preview, automated simulation policy toggle, recent activity, and safety-mode indicators.

All dashboard numbers and interactions are demo-only until connected to tested read-only market data and a separately reviewed execution service. The engine now includes a read-only Base Uniswap V3 QuoterV2 client (`src/engine/baseUniswapQuote.ts`) that verifies chain ID and contract code, pins its quote call to a specific block, and returns the block number/hash with the quote. Configure `VITE_BASE_READ_RPC_URL` only with a read-only Base RPC endpoint; Vite exposes `VITE_` values in the browser bundle, so use a public/read-only key with origin and rate limits and never put private credentials or wallet keys there. This client never signs or broadcasts transactions. The conservative profitability calculator (`src/engine/profitability.ts`) accounts for repayment, gas at the supplied fee ceiling, quote age, minimum output, and a minimum net USD threshold. Its `repaymentAmount` input must include the full amount owed to Aave (principal plus the applicable flash-loan premium), not principal alone; USD prices and fee ceilings are caller-supplied estimates and must be independently sourced and freshness-checked. The route-screening primitive (`src/engine/baseRoundTrip.ts`) can now fetch both Uniswap V3 legs at one shared Base block, with the second leg spending the first leg's quoted output, and validates a two-leg WETH/asset/WETH-style round trip: both quote snapshots must be on Base, use continuous token/amount flow, and share the same block number and hash. It then evaluates the final return against the full repayment amount, minimum return, caller-supplied gas ceiling, prices, quote age, and net-profit floor. This is deliberately **not** described as arbitrage: both legs currently use the Uniswap V3 quote client, so it is a same-venue round-trip estimate and does not compare independent venues or guarantee executable profitability. Quoter gas estimates are not transaction gas estimates; the evaluator requires a separate conservative gas-unit input. The read-only Aerodrome V2 client (`src/engine/baseAerodromeQuote.ts`) now resolves the router's on-chain default factory, selects an explicit stable or volatile pool, and calls the pool's typed `getAmountOut` view at a pinned Base block. It checks code at the token, router, factory, and pool addresses, verifies the block hash after the quote, and never signs or broadcasts. The cross-venue route fetcher (`fetchBaseCrossVenueRoundTripQuotes`) quotes the first leg on Uniswap V3 and the return leg on Aerodrome V2 at the same block; the shared evaluator accepts both venue quote types and applies the existing Aave repayment, minimum-return, quote-age, gas-ceiling, and net-profit checks. This is an indicative cross-venue screen only: it does not discover all pools, compare every stable/volatile candidate, model route-specific execution gas, simulate the full flash-loan transaction, or prove that either venue's quoted liquidity remains executable. Aerodrome's classic stable/volatile V2 pools are in scope here; Slipstream concentrated-liquidity pools are not yet supported. The read-only quote clients are now exposed in the dashboard panels. The bounded scanner (`src/engine/baseCrossVenueScanner.ts`) can evaluate both Uniswap V3 → Aerodrome V2 and Aerodrome V2 → Uniswap V3 round trips across up to four caller-supplied intermediate tokens, one or two Uniswap fee tiers, and one or two Aerodrome pool types. It pins every leg to one Base block, limits concurrent route attempts, isolates unavailable-pool/quote failures per candidate, and ranks successful candidates by raw borrowed-token return delta. That ranking is **not net profit**: it excludes Aave premium, gas, execution impact, and atomic transaction simulation. Candidate results still need independently sourced price/fee inputs and the conservative profitability evaluator before any opportunity can be considered. The scanner is a research primitive, not a production execution coordinator.

### Atomic round-trip execution prototype

`BaseUniswapV3RoundTripExecutor.sol` is a narrow Base-only execution prototype that performs asset → intermediate token → borrowed asset through two calls to the typed Uniswap V3 adapter inside the Aave callback. The executor requires one-time configuration in this order: deploy the executor; deploy `UniswapV3SingleHopAdapter` with the executor address; call `setAdapter`; deploy `AaveV3BaseFlashEngine` with the executor address; then call `setEngine`. Both bindings are deployer-only and immutable after initialization. Each leg has its own fee tier and minimum output; the engine separately enforces the Aave premium cap and minimum retained profit after repayment. The deterministic test harness verifies both swaps, exact approvals, full principal-plus-premium repayment, and atomic rollback when the return leg misses its minimum. This is a **same-venue round-trip execution primitive**, not arbitrage, not a profitability guarantee, and not a live-ready strategy. It does not include Aerodrome execution, route discovery, gas-aware on-chain profit conversion, production deployment tooling, or an independent audit. It remains test-only; do not deploy or fund it on Base Mainnet.

## Design documents

- [Technical architecture](docs/ARCHITECTURE.md)
- [Security model and threat register](docs/SECURITY.md)
- [Research and validation plan](docs/RESEARCH_PLAN.md)
- [Network and protocol matrix](docs/NETWORK_MATRIX.md)
- [Release readiness and January 1 target](docs/RELEASE_READINESS.md)

## Security foundation

`FlashLoanPolicyRegistry.sol` provides operator, lender, token, and strategy allowlists. `DexExecutionPolicy.sol` adds a fail-closed DEX venue envelope: separately approved router, pool, input/output tokens, router-specific function selector, nonzero input/output bounds, and a calldata-size ceiling, with owner pause controls. It does not execute swaps or decode router calldata; a typed adapter must still validate every encoded field (tokens, amounts, recipient, deadline, fee tier, and path) before any router call. `AaveV3BaseFlashEngine.sol` is the first single-asset Aave V3 receiver kernel for Base. The strategy executor remains immutable and must be separately reviewed. `UniswapV3SingleHopAdapter.sol` now provides a narrow Base-only, typed exact-input single-hop integration for SwapRouter02: it resolves the pool through the configured factory, checks the DEX policy allowlists, enforces a deadline and minimum output, uses exact temporary approvals, verifies exact input consumption/output deltas, and returns output only to the trusted executor. This is an adapter component, not a profitable arbitrage strategy; no route discovery, quote freshness, gas model, or liquidation strategy is active. The included mock tests are deterministic unit tests; the opt-in fork smoke test checks the current Base deployment and reserve list without broadcasting transactions. The initial engine supports only standard exact-balance ERC-20 behavior: fee-on-transfer, rebasing, callback-mutating, and otherwise non-standard tokens are out of scope and must not be allowlisted. Token code existence is checked, but code presence alone is not a security approval; each asset still requires independent review.

## Development principles

1. Verify protocol addresses and live configuration against official sources per chain.
2. Treat off-chain opportunity calculations as untrusted.
3. Enforce repayment, route constraints, and minimum net profit on-chain.
4. Default to deny: unknown chains, tokens, pools, routers, and strategy types are rejected.
5. Keep automated mode behind explicit policy limits; manual mode requires fresh simulation and explicit approval.

The cross-venue scanner now has a separate conservative candidate evaluator (`src/engine/baseCrossVenueProfitability.ts`). It revalidates the candidate's chain, token/amount continuity, final output, and shared block snapshot rather than trusting scanner metadata. It then applies the existing profitability calculator using the caller's full Aave repayment amount (at least principal, and in practice principal plus the current applicable premium), minimum final output, conservative gas-unit/fee ceiling, independently sourced USD prices, quote-age limit, and minimum net-profit floor. A positive raw scanner spread can therefore be rejected after repayment or gas. The result is still an off-chain estimate: caller-supplied prices, premium, and gas assumptions are not automatically sourced or independently verified, and eligibility does not prove atomic execution, liquidity, or transaction success. No transaction signing, broadcasting, or live deployment is enabled.


A read-only Base Chainlink AggregatorV3 reader is now available in `src/engine/baseChainlinkPrice.ts`. It pins `decimals()` and `latestRoundData()` to one Base block, validates positive answers, complete rounds, caller-configured heartbeat freshness, normalizes the USD price to 8 decimals, verifies feed contract code, and rechecks the block hash. Profitability integration rounds the native gas-token USD price upward and the profit-token USD price downward when feed precision must be reduced, avoiding a favorable rounding bias. Feed addresses and heartbeat limits remain explicit configuration: this module does not discover feeds or prove that a caller-selected feed corresponds to the intended asset. Before using a feed in a profitability decision, verify its address, denomination, network, and heartbeat against Chainlink's official feed registry/documentation. It is read-only and does not sign or broadcast.

The opt-in Base Aave premium-reader smoke check reads one canonical block directly from the configured Base RPC and cross-checks the reader's active Pool and premium against direct contract reads at that same block. It verifies a consistent real Base state snapshot without sending a transaction. The separate Aave flash-loan smoke test continues to transact only on Hardhat's local fork.

The off-chain candidate evaluation can now source Aave's current flash-loan premium from the Base Pool at the exact route block (src/engine/baseAavePremium.ts). It resolves the active Pool through the configured Base PoolAddressesProvider, reads FLASHLOAN_PREMIUM_TOTAL() at that pinned block, and verifies the block hash before returning the snapshot. The repayment helper uses Aave V3's percentage-math half-up rounding to calculate premium and principal-plus-premium repayment. evaluateBaseCrossVenueCandidateWithProtocolData combines that same-block Aave premium with the Chainlink price snapshots before applying the profitability gate. This remains an off-chain estimate: the caller must verify the official PoolAddressesProvider and each Chainlink feed's asset/denomination/heartbeat; gas limits and fee ceilings remain caller-supplied, and the route is not atomically simulated. The module is read-only and does not sign, broadcast, deploy, or execute transactions.
