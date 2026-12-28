# Security Model and Threat Register

## Security posture

Default deny. The engine is research/simulation-only until all release gates are satisfied. No live deployment or live mainnet execution is authorized.

## Trust boundaries

Off-chain scanner output is untrusted. RPC providers, indexers, prices, and mempool observations can be stale, incomplete, manipulated, or inconsistent. Tokens and external protocols are adversarial dependencies. Manual approval does not replace contract checks. Automated execution must remain bounded by explicit policy.

## Required contract invariants

1. Only an authorized executor can initiate a strategy.
2. Only approved lender adapters, strategy modules, tokens, routers, pools, and targets are callable.
3. Callback sender must match the active lender; unsolicited callbacks and reentrancy are rejected.
4. Callback parameters are bound to the initiating operation.
5. Principal and premium settle in the same transaction.
6. Successful execution retains at least the configured minimum profit in the specified asset.
7. Deadlines, slippage, input/output bounds, and route length are capped.
8. Unknown chains, assets, protocols, strategy IDs, and calldata versions revert.
9. Pause blocks new operations and strategy execution; emergency controls are tested.
10. No arbitrary recipient sweep or uncontrolled residual-balance transfer is permitted.

## Threat register

| Threat | Required mitigation and tests |
|---|---|
| Fake lender or malicious callback | Verify callback sender and active operation; adversarial callback tests |
| Reentrancy | Guarded entry points, callback state machine, reentrancy tests |
| Arbitrary external call | Fixed interfaces, target allowlists, selector restrictions, no generic delegatecall |
| Stale/manipulated prices | Freshness limits, independent checks, block-pinned simulation, on-chain oracle checks for liquidation |
| MEV / sandwich / backrun | Conservative buffers, tight slippage/deadlines, later private-submission research; never promise full protection |
| Token transfer quirks | Token allowlist; reject fee-on-transfer/rebasing tokens unless specifically tested |
| Decimal or math errors | Full-precision math, explicit decimals, fuzz and boundary tests |
| Changed lender premium | Read current premium from lender contract; never hardcode assumed fee |
| Liquidity changes | Re-simulate latest state; enforce min output and max input on-chain |
| Liquidation state changes | Recheck eligibility in the execution transaction |
| Chain/address misconfiguration | Chain-ID assertion, verified manifests, checksum and code-hash checks |
| Key compromise | Disposable test keys only; future signer isolation, policy limits, rotation, revocation |
| RPC outage/inconsistent state | Multi-provider reads and stale-state circuit breaker |
| Admin/upgrade compromise | Prefer immutable core; minimize privileged functions; review multisig/timelock if needed |
| Gas exhaustion/DoS | Bounded loops, route length, calldata size, and gas ceiling |

## Current Aave V3 Base kernel boundary

The initial `AaveV3BaseFlashEngine` is restricted to chain ID 8453 and one asset per `flashLoanSimple` operation. The addresses provider is injected at construction and the Pool is resolved from `getPool()` for each operation. The callback requires the active Pool, engine initiator, expected asset/amount/parameter hash, unexpired deadline, and premium below the operator-supplied cap. The immutable strategy executor receives an exact temporary allowance; the engine checks its post-execution token balance against starting balance + principal + premium + minimum profit before approving Aave repayment.

Important remaining limitations: this kernel does not provide quote freshness, venue slippage enforcement, gas profitability, liquidation eligibility checks, operator rate limits, or a production strategy. The separate `DexExecutionPolicy` currently provides only an outer-envelope allowlist for router, pool, tokens, and selector plus calldata-size and nonzero-bound checks. It does not parse router calldata, prove that its encoded values match the supplied envelope, execute a swap, or guarantee a quote. A typed adapter must independently decode and validate all venue-specific arguments before any external call. Those must be implemented and audited in separate strategy modules. Do not deploy or fund this kernel as-is. The immutable executor is a privileged dependency and must be treated as trusted code.

## Atomic Uniswap V3 round-trip prototype boundary

`BaseUniswapV3RoundTripExecutor` is a narrowly scoped Base-only prototype that executes two typed Uniswap V3 single-hop swaps in one Aave callback and returns the borrowed asset to the engine. It is not an arbitrage strategy and cannot establish profitability. The executor is deployed first; its adapter is deployed separately with the executor address and bound once through a deployer-only `setAdapter`; the Aave engine is then deployed and bound once through `setEngine`. Both setup bindings reject repeat changes. The adapter independently verifies its immutable executor, router/pool/token/selector policy, exact input spend, output delta, deadline, and minimum output. The engine independently enforces the Aave callback, premium ceiling, repayment, and minimum retained profit.

The current prototype supports only a same-venue Uniswap V3 round trip and standard exact-balance ERC-20s. It does not implement cross-venue execution, route discovery, full transaction gas accounting, a production profitability oracle, or live transaction submission. Unit tests use mock Aave and mock router contracts to isolate atomic composition and rollback. A separate opt-in Base fork integration test has also been run successfully by the project owner: it exercised the real Aave Pool and both real Uniswap V3 swap legs on a local Base fork, then confirmed rollback when the minimum-profit floor was deliberately impossible. This is local-fork evidence only; it is not a mainnet transaction, independent audit, or profitability proof. Keep this executor out of deployment/funding workflows until separate fork execution tests, fuzz/invariant coverage, static analysis, and independent audit are complete.

## Test requirements

- Unit tests for every state transition and validation branch.
- Fuzz tests for amounts, decimals, premiums, route lengths, and malformed calldata.
- Invariants: no principal loss, no unauthorized callback, no unpaid lender balance, and no successful completion below the configured profit floor.
- Fork tests against pinned Base blocks, then Ethereum and Arbitrum after configuration verification.
- Negative tests for stale quotes, low liquidity, changed premiums, unsupported tokens, fake routers, malicious callbacks, pause state, and reverting venues.
- Static analysis and dependency review in CI.
- Independent review of all external-call and authorization paths before any future deployment proposal.

## Operational controls

Mainnet RPCs may be used for read-only research only. Transaction submission must be blocked by configuration and code-level safeguards. Fork RPCs must be explicitly configured and fork state pinned. Test keys must be disposable and hold no real assets.

Automated mode requires per-chain and per-strategy caps, global kill switch, daily transaction cap, gas budget, and minimum net-profit threshold. Manual approval must bind to calldata hash, chain ID, nonce/deadline, simulation block, and displayed risk summary; material changes invalidate approval. Operator actions and configuration changes are audit logged.

## Release gates

1. Architecture and address review complete.
2. Critical/high threat findings resolved.
3. Unit, fuzz, invariant, and fork tests pass in CI.
4. Static analysis and dependency checks pass.
5. Independent smart-contract security review completed.
6. Incident, pause, and recovery runbooks tested.
7. Separate explicit authorization obtained before any live deployment is considered.

Passing tests does not prove safety or profitability.
