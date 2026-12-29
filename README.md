# FlashLoan

Security-first Base Aave V3 flash-loan research project with a read-only market-data dashboard and a separately isolated execution prototype.

## Current release scope

The January 1, 2027 target is a **public read-only research beta**. The dashboard can read public Base data and display indicative quotes, route screens, and Aave premium snapshots. It does not connect a signer, deploy contracts, generate live transaction submissions, or broadcast transactions.

**Research disclaimer:** This software is experimental. It is not financial advice. Quotes and displayed sample data are not offers or guaranteed opportunities; no execution or profit is guaranteed. Indicative quotes can become stale and do not include all transaction costs or execution risks.

## Support

For public beta questions or bug reports, use the [GitHub issue tracker](https://github.com/moneyhoardersglobalnetwork/Flashloan/issues). Do not include private keys, seed phrases, RPC credentials, wallet balances, or other sensitive personal information in an issue.

The user's separate interest in personally testing execution before an independent audit does not change the public beta boundary. No live deployment or real-money transaction is authorized by this repository state. The executor remains experimental and unaudited.

## Requirements

- Node.js 22.12+ (Node.js 22 LTS or newer recommended)
- npm

## Install and run

```bash
npm ci
npm run dev
```

Open http://localhost:5173.

## Environment

For local dashboard development, copy `.env.example` to `.env` and set `VITE_BASE_READ_RPC_URL` to a browser-safe, read-only Base endpoint. On Windows PowerShell: `Copy-Item .env.example .env`, then edit `.env` and run `npm run dev` (restart Vite after changing environment values). For a hosted beta, configure the same variable in the hosting provider build environment and rebuild/redeploy; do not commit `.env`.

Copy `.env.example` to `.env` for local fork tests.

- `BASE_FORK_RPC_URL`: Base RPC endpoint used by Hardhat to create a **local fork**.
- `BASE_FORK_BLOCK`: optional block number for a reproducible fork.
- `VITE_BASE_READ_RPC_URL`: optional public/read-only Base endpoint used by browser quote panels.

Vite-exposed `VITE_` variables are visible in the browser bundle. Use only a public/read-only endpoint with suitable origin/rate restrictions. Never put private keys, signer credentials, or private API secrets in browser-exposed variables or commit them to Git.

## Validation commands

```bash
npm run contracts:compile
npm test
npm run build
npm run test:fork
npm run test:fork:uniswap
npm run test:fork:aerodrome
npm run test:fork:all
```

- `npm test` runs the normal Hardhat unit and deterministic integration suite.
- `npm run test:fork` runs the Aave Base fork suite, including the combined real Aave callback + two real Uniswap V3 swap legs + atomic profit-floor rollback case.
- `npm run test:fork:uniswap` runs the separate Uniswap V3 Base fork smoke suite.
- `npm run test:fork:aerodrome` runs the Aerodrome V2 Base fork smoke suite.
- `npm run test:fork:all` runs all three opt-in Base fork suites in one command.

Fork tests require `BASE_FORK_RPC_URL`. They execute transactions only inside Hardhat's local fork state; they do not broadcast to Base Mainnet. Optionally pin `BASE_FORK_BLOCK` for reproducibility. Never point transaction scripts at a live network provider.

## Dashboard capabilities

- **Base Uniswap V3 quote:** read-only QuoterV2 call pinned to a block, with output, fee tier, block hash, timestamp, and a 30-second stale-snapshot warning.
- **Base Aave V3 premium:** resolves the active Pool from the official PoolAddressesProvider and reads its current flash-loan premium at a pinned block, with a stale-snapshot warning.
- **Cross-venue research scanner:** compares Uniswap V3 → Aerodrome V2 and Aerodrome V2 → Uniswap V3 quote paths at one block. It is bounded to four intermediate tokens, up to two fee tiers, and up to two Aerodrome pool types. It displays quote age and raw borrowed-token return delta. Intermediate-token symbols and decimals are read from each token contract at the same pinned Base block; invalid or unavailable metadata falls back to raw base units rather than assuming 18 decimals.
- **Chainlink feed inspection:** inspect each feed's on-chain description and decimals at the candidate's pinned Base block before running the estimate. These labels help catch configuration mistakes but do not prove the underlying asset pair; independently verify each address against the official Chainlink Base feed directory.
- **Candidate profitability evaluator:** select any route for an individual estimate, or batch-evaluate every candidate from one pinned scan using the same active Aave flash-loan premium, caller-supplied Chainlink ETH/USD native-gas feed and profit-token USD feed / heartbeat limits; the profit-token feed must price WETH, and using ETH/USD as a proxy explicitly assumes 1:1 WETH/ETH parity rather than independently valuing WETH, conservative gas-unit ceiling / max-fee assumptions, minimum final-output threshold, and minimum net-USD-profit threshold. Batch results isolate route-level read failures, recheck the shared block hash and quote freshness, and rank eligible estimates by estimated net USD. Feed identity and heartbeat settings must be independently verified; using ETH/USD for WETH assumes parity and does not cover WETH depeg risk; gas and feed inputs are assumptions supplied by the operator. The displayed gas estimate covers the supplied L2 gas-unit / max-fee ceiling only and excludes Base L1 data fees and route-specific execution costs.
- **Illustrative dashboard samples:** static demo rows only; they are not live opportunities, measured performance, or verified profit estimates.

A raw return delta is not net profit. It excludes Aave premium, gas, Base L1 data fees, route-specific execution impact, liquidity changes, MEV, and full transaction simulation. The cross-venue scanner is an off-chain research component; it is not connected to an atomic cross-venue execution contract. Sample rows and activity events are clearly illustrative.

## Contract and engine architecture

- `AaveV3BaseFlashEngine.sol`: Base-only Aave V3 single-asset flash-loan receiver kernel with callback authentication, operation binding, premium cap, exact temporary strategy approval, repayment verification, and minimum retained-profit enforcement.
- `FlashLoanPolicyRegistry.sol`: operator, lender, token, and strategy allowlists with pause controls.
- `DexExecutionPolicy.sol`: fail-closed router, pool, token, and function-selector allowlists. This is a policy primitive, not a swap executor.
- `UniswapV3SingleHopAdapter.sol`: typed Base SwapRouter02 exact-input adapter with pool resolution, per-leg minimum output/deadline checks, exact temporary approvals, and balance-delta checks.
- `BaseUniswapV3RoundTripExecutor.sol`: narrow same-venue two-leg Uniswap V3 execution prototype (borrowed asset → intermediate asset → borrowed asset) designed to run within the Aave callback.

The executor is deployed and configured in stages: deploy executor; deploy adapter with executor address; bind adapter once; deploy Aave engine with executor as strategy executor; bind engine once. It is not a cross-venue arbitrage strategy and does not guarantee profitability.

## Latest reported local fork validation

On December 27, 2026, the project owner reported `npm run test:fork` completed with **4 passing tests in 26 seconds**, including:
1. resolving the active Aave Pool from the official Base AddressesProvider;
2. reading the Aave premium at one canonical Base RPC block;
3. executing and repaying a real Aave WETH flash loan on a local Base fork;
4. executing both real Uniswap V3 swap legs inside the Aave callback and atomically reverting when an impossible minimum-profit floor is required.

This is meaningful local-fork integration evidence. It is not a Base Mainnet transaction, a security audit, or evidence of profitability. The separate Uniswap and Aerodrome fork suites should also be run using `npm run test:fork:all`.

## Known limitations and release gates

- Current on-chain executor supports a same-venue Uniswap V3 round trip only; it is not an arbitrage detector.
- The cross-venue scanner and profitability evaluator are off-chain research tools, not an atomic cross-venue execution strategy.
- No production deployment manifest, production signer controls, live execution runbook, or independent audit has been completed.
- No transaction signing or broadcasting is enabled in the public beta.
- Standard exact-balance ERC-20s only; fee-on-transfer, rebasing, and other non-standard token behaviors are unsupported.
- Quotes and profitability estimates depend on caller inputs, market state, gas assumptions, and price feeds. They are not execution guarantees.

See [Release readiness](docs/RELEASE_READINESS.md), [provider-neutral deployment guide](docs/DEPLOYMENT.md), [read-only beta operations runbook](docs/READ_ONLY_BETA_OPERATIONS.md), [asset and venue expansion roadmap](docs/ASSET_VENUE_EXPANSION_ROADMAP.md), [Architecture](docs/ARCHITECTURE.md), and [Security model](docs/SECURITY.md) for detailed gates. Public release requires the read-only beta checks to pass. Any future mainnet execution requires separate static analysis, fuzz/invariant testing, adversarial fork validation, independent audit and remediation, operational controls, and explicit authorization.

## Project documents

- [Technical architecture](docs/ARCHITECTURE.md)
- [Security model and threat register](docs/SECURITY.md)
- [Research and validation plan](docs/RESEARCH_PLAN.md)
- [Network and protocol matrix](docs/NETWORK_MATRIX.md)
- [Release readiness and January 1 target](docs/RELEASE_READINESS.md)


Route comparison cards show each pinned quote leg separately, including token flow, venue-specific pool details, and read-only quote metadata. Uniswap Quoter gas estimates are not execution gas measurements.
