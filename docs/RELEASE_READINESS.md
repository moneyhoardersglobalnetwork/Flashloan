# Release Readiness and January 1 Target

## Target

Operational deployment, smoke-review, environment, and rollback steps for the public research site are documented in [`READ_ONLY_BETA_OPERATIONS.md`](./READ_ONLY_BETA_OPERATIONS.md) and the provider-neutral [`DEPLOYMENT.md`](./DEPLOYMENT.md).

The January 1, 2027 target is a **public research / read-only beta**, provided all applicable release checks pass. It is not authorization to deploy contracts, submit transactions, connect a funded signer, or operate a real-money flash-loan strategy.

A public dashboard can expose read-only Base market data, quote comparison, and clearly labeled estimates. It must not imply that a displayed spread is executable or profitable after gas, Aave premium, slippage, and MEV.

## Release tracks

### Track A — Read-only research beta

Permitted scope:
- Dashboard build and public hosting.
- Read-only Base RPC requests only.
- Uniswap V3 / Aerodrome quote and route-screening tools.
- Explicit quote block, timestamp, and freshness indicators.
- Conservative profitability estimates with visible assumptions.
- No wallet signing, transaction submission, contract deployment, or automated execution.

Required before release:
- CI compile, tests, dashboard build, production dependency audit, read-only source guard, and production artifact and HTTP preview smoke checks all green. The artifact check must enforce a 500 KiB maximum for every emitted JavaScript chunk. The HTTP preview check must also confirm the responsive HTML mount points, core research panels across split JavaScript chunks, and visible execution-disabled, no-wallet-signing, and no-guaranteed-profit disclosures in the shipped build.
- Run the opt-in Base fork checks from a clean clone, including the combined Aave + two-leg Uniswap integration case.
- Review all displayed estimates and error states for stale data, missing feeds, RPC failure, and unavailable pools.
- Confirm intermediate-token symbols and decimals are read at the pinned scan block and that missing/invalid metadata fails safely to raw base-unit display.
- Verify the candidate evaluator rechecks the pinned quote-block hash and current block height after all Aave / Chainlink reads; a quote that ages beyond the configured block limit during evaluation must be marked ineligible.
- Exercise the candidate evaluator with independently verified Base Chainlink feed addresses and heartbeat limits. Confirm feed metadata inspection rejects wrong-chain RPCs, invalid addresses, addresses without contract code, empty descriptions, unsupported decimals, unavailable block hashes, and candidate-block hash mismatches; changing either feed address must clear previously inspected labels. Use the dashboard's pinned-block feed metadata inspection to review each on-chain description and decimals before evaluation; treat descriptions as labels only, not proof of the underlying asset pair, and independently verify the address against the official Chainlink Base feed directory. Confirm the native gas-token feed is ETH/USD and the profit-token feed actually prices WETH; if ETH/USD is reused as a WETH proxy, explicitly document and display the 1:1 WETH/ETH parity assumption and its depeg limitation. Confirm invalid/missing feeds fail closed and conservative gas, max-fee, minimum-output, and minimum-net-profit assumptions remain visible and operator-controlled.
- Verify every individual and batch profitability evaluation reads the official Base Chainlink sequencer uptime feed (`0xBCF85224fc0756B9Fa45aA7892530B47e10b6433`) at the exact candidate block; down status, incomplete rounds, snapshot mismatches, and recovery within the one-hour grace period must fail closed. Successful results must disclose that the sequencer gate passed.
- Confirm users can select a quoted route for an individual estimate or evaluate the full scan with one shared set of visible Aave premium, Chainlink, gas-ceiling, minimum-output, and net-profit assumptions. Batch evaluation is bounded to two concurrent routes, isolates per-route read failures, rechecks the shared block hash and quote age after completion, and ranks eligible estimates before ineligible estimates by estimated net USD. This remains off-chain research, not transaction simulation or execution authorization.
- Verify that browser-exposed environment variables contain only public read-only RPC URLs; no API secrets, private keys, or signer credentials.
- Confirm a fresh deployment with `VITE_BASE_READ_RPC_URL` unset displays actionable setup guidance rather than a misleading connected/healthy state; entering a public read-only Base endpoint enables read actions without a wallet. Confirm the configured endpoint is browser-visible and contains no credentials or signing secrets.
- Confirm the hosted build has no transaction-writing path or wallet-signing dependency.
- Publish a visible research-only / not financial advice / no execution guarantee notice.
- [x] Publish a public support path through the [GitHub issue tracker](https://github.com/moneyhoardersglobalnetwork/Flashloan/issues); remind reporters not to post credentials or sensitive personal information.

### Track B — Testnet execution

This is a separate future gate. Do not assume Base Sepolia has the required Aave V3 deployment. A testnet target must be selected only after confirming that the lender, tokens, router, factory, and liquidity are actually deployed there. If the required Aave market is unavailable, keep integration testing on a local Base mainnet fork.

### Track C — Base Mainnet execution with real funds

Not approved by this release plan. Requires all of the following as separate, explicit gates:
- Independent smart-contract audit and remediation of all critical/high findings.
- Static analysis, fuzzing, invariant tests, and adversarial fork testing.
- Successful full-route fork tests against pinned and current Base blocks, including real Aave repayment and both venue legs.
- Verified deployment manifest with chain IDs, contract addresses, bytecode hashes, owners, policy settings, token allowlists, and pause authority.
- Production-grade signer isolation, key custody, operator access control, rate limits, transaction caps, gas caps, profit thresholds, monitoring, alerting, and incident response.
- Reviewed transaction simulation and calldata approval flow.
- Tested pause, recovery, RPC failure, stale-price, premium-change, low-liquidity, and reorg handling.
- Written operational runbooks and a rollback/disable plan.
- Separate explicit authorization from the project owner after reviewing the final audit and deployment plan.

Passing CI or fork tests is not a security audit and does not prove profitability.

## Current known blockers

- The current executor is a same-venue Uniswap V3 round-trip primitive, not a cross-venue arbitrage strategy.
- The cross-venue scanner and profitability evaluation are off-chain research components; they are not yet connected to an atomic cross-venue execution contract.
- The Aave + Uniswap Base fork integration test is opt-in and requires `BASE_FORK_RPC_URL`; it must be run and reviewed from a clean local clone.
- No independent audit, production deployment manifest, production signer controls, or live execution runbook has been completed.
- Standard exact-balance ERC-20s only; fee-on-transfer and rebasing tokens are unsupported.
- The current gas model multiplies the operator-supplied L2 gas-unit ceiling by the max-fee ceiling. It does not include Base L1 data fees, route-specific execution costs, or a transaction-level fee estimate; the dashboard labels this limitation. Gas estimation and oracle assumptions still require transaction-level validation; quotes and off-chain eligibility are not execution guarantees.
- The dashboard supports individual route review and bounded batch evaluation/ranking across the full scan using caller-configured Chainlink native gas-token USD and profit-token USD feeds, one Aave premium snapshot per candidate, and shared gas / profit assumptions. It remains read-only, requires manual verification of feed addresses and heartbeat settings, isolates route-level read failures, and does not simulate an executable transaction. The scanner's initial list still sorts by raw return until the batch estimate is run.

## Latest reported local validation (December 27, 2026)

The project owner reported the following local results:

- `npm test`: **131 passing tests**.
- `npm run build`: passed with no errors.
- `npm run test:fork`: **4 passing tests** in 26 seconds.
- `npm run test:fork:all`: **9 passing tests** in 36 seconds, covering Aave V3 flash-loan repayment and the combined Aave + two-leg Uniswap rollback case, Uniswap V3 quote/swap, and Aerodrome read-only quote/scanner checks.

These results are meaningful integration evidence on a local Base fork, not mainnet execution. They do not replace independent audit, mainnet validation, or proof of profitability. The Aerodrome path is currently read-only; the on-chain round-trip executor remains Uniswap V3 only.

Repeat these commands from a clean clone before release, with `BASE_FORK_RPC_URL` configured for the opt-in fork suites, and review RPC/provider-specific failures individually.

## January 1 decision

On January 1, release only the scope whose gates are complete. If Track A is not fully validated, defer public release. Do not downgrade Track C requirements to meet the date.


### Route comparison presentation gate

- [ ] Every candidate displays both quoted legs with venue identity and input/output amounts.
- [ ] Uniswap fee tier and Quoter gas estimate are labeled as quote metadata, not actual execution gas.
- [ ] Aerodrome stable/volatile pool type and resolved pool address are visible.
- [ ] Missing token metadata falls back to raw units without hiding the route or fabricating a symbol.


### Scanner failure handling gate

- [ ] Scanner route failures remain isolated and are displayed as unavailable attempts, not zero-cost or zero-risk results.
- [ ] Displayed scanner errors redact RPC endpoint URLs and common credential values, and long messages are bounded.
- [ ] RPC provider cleanup failures do not mask scan results or the original read error.


### Categorized scanner diagnostics gate

- [ ] The scan summary shows quoted, unavailable, attempted, and accounted-for route totals; quoted plus unavailable must equal attempted.
- [ ] The UI explicitly labels route accounting complete only when quoted plus unavailable equals attempted, displays a visible fail-closed warning on mismatch, and does not enable route evaluation for an inconsistent snapshot.
- [ ] Unavailable attempts are grouped into provider, venue, snapshot, and other categories, with a per-route category and sanitized reason.
- [ ] Category labels are documented as best-effort text heuristics, not authoritative root-cause analysis or proof of pool liquidity.
- [ ] Automated tests cover provider, venue, snapshot, unknown, and aggregate category counts.
\n\n### Responsive navigation accessibility gate\n\n- [ ] At mobile widths, verify the navigation open/close controls have clear accessible names, the open control reports `aria-expanded` and `aria-controls`, and Escape closes the drawer.\n- [ ] Verify the navigation remains keyboard-operable and does not obscure the page at desktop widths. The production preview smoke check confirms the accessible labels and ARIA attributes are present in the shipped bundle; it is not a full browser-based accessibility audit.\n