# Release Readiness — Ethereum Mainnet

## Product target

FlashLoan is now an **Ethereum Mainnet-only, read-only arbitrage research dashboard**. Base development is finished for this application. No other network is an active target.

The public dashboard compares Uniswap V2 and V3 WETH/USDC routes and reads Aave V3 premium data. It is not authorization to deploy contracts, submit transactions, connect a funded signer, or operate a real-money flash-loan strategy.

## Track A — Ethereum read-only research beta

Permitted scope:
- Ethereum Mainnet RPC reads only (chain ID 1).
- Aave V3 Pool and premium snapshot.
- Uniswap V2/V3 WETH/USDC quote comparison at one pinned block.
- Indicative gas and premium-adjusted net WETH estimates.
- No wallet signing, approvals, transaction submission, contract deployment or automated execution.

Required before release:
- CI compile, tests, dashboard build, production dependency audit, read-only source guard, production artifact smoke and production preview HTTP smoke all green.
- Confirm the deployed browser RPC reports chain ID 1; wrong-chain responses must fail closed.
- Verify Aave PoolAddressesProvider resolves the active Pool at the pinned block and that the premium read is current for that block.
- Verify Uniswap V2 and V3 quote calls return results at the same block number and block hash; recheck the block hash after the scan.
- Confirm missing pools, unsupported fee tiers, RPC errors, malformed input and provider throttling show explicit unavailable/error states.
- Confirm route results distinguish gross delta, Aave premium, assumed gas cost and indicative net WETH.
- Confirm the gas-unit ceiling is visibly an operator assumption and not an execution gas measurement.
- Confirm WETH/ETH 1:1 parity is disclosed for gas-cost denomination.
- Confirm the dashboard has no wallet connection, signing, approval, deployment or transaction-broadcasting controls.
- Confirm browser-exposed variables contain only public read-only RPC URLs.
- Confirm the responsive dashboard is light-only and readable on desktop and mobile.
- Confirm the support link and research disclaimer are visible.

## Track B — Additional Ethereum DEX adapters

Not required for the first Ethereum read-only milestone. Add only after independent address/ABI verification, route-level liquidity review, pinned-block quote tests and explicit unavailable/failure handling.

Priority:
1. Uniswap V4 — PoolManager, pool keys, hooks and fee semantics.
2. Curve — pool-specific quote math and depth.
3. Balancer — Vault and pool-specific quote semantics.
4. PancakeSwap V3 — Ethereum deployment and pool-depth validation.

## Track C — Ethereum execution

Not approved. The original Base-only Solidity kernel and executor are legacy prototypes, not Ethereum-ready. Any future Ethereum execution path requires a separate contract migration, local Ethereum fork tests, static analysis, fuzz/invariant and adversarial testing, independent audit and remediation, deployment controls, monitoring, incident response and explicit owner authorization.

## Known limitations

- The current scanner compares Uniswap V2 and V3 quotes; it is not a complete atomic transaction simulation.
- The gas model uses an operator-supplied gas-unit ceiling multiplied by the RPC fee estimate. It excludes MEV, private order flow, failed-transaction costs, gas variance and other execution uncertainty.
- Quote outputs reflect venue fee and price impact at the quote state but do not guarantee execution at that state.
- WETH is assumed 1:1 with ETH solely for gas-cost denomination.
- No independent smart-contract audit has been completed for any Ethereum execution strategy.

## Previous Base work

Base was the previous development target. That work is closed for this application and is not part of the active product scope. Historical Base-only contract code and fork fixtures are legacy artifacts only; they must not be presented as supported network integrations or deployed as part of the Ethereum product.

## Release decision

Release only the exact Ethereum-only commit whose required CI checks pass and whose deployed preview has been manually reviewed. A green build is not proof of profitability, security audit or execution readiness.
