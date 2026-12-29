# Release Readiness — Ethereum Trading Terminal

## Product target

FlashLoan is an Ethereum Mainnet market-data and arbitrage research terminal focused on WETH (primary) and LINK (secondary). Base development is finished for this application.

## Working capabilities

- DexScreener market context for WETH and LINK.
- Aave V3 Ethereum Pool discovery, flash-loan premium, reserve flashLoanEnabled flag and available token balance.
- Uniswap V2, Uniswap V3, Uniswap V4 ETH/USDC volatile-hook and PancakeSwap V3 pinned-block quotes through USDC and direct WETH/LINK pools.
- WETH- and LINK-denominated route estimates, with LINK gas converted from WETH using same-block quotes.
- Injected wallet connection.
- Local Ethereum mainnet fork (chain ID 31337) execution policy and a first Uniswap V3 two-leg Aave flash-loan execution harness.
- High-contrast terminal UI with protocol and market pool coverage.

## Before enabling local fork transactions

- CI compile, unit tests, UI policy tests, execution-boundary guard, production build smoke and preview HTTP smoke all green.
- Confirm ETHEREUM_FORK_RPC_URL points to an Ethereum Mainnet fork, not a production network.
- Confirm Hardhat node reports chain ID 31337.
- Deploy the fork contracts using the provided deployment script and record the addresses.
- Confirm the engine, adapter and executor bytecode exist on the local fork.
- Confirm Aave PoolAddressesProvider resolves the active Pool.
- Confirm WETH and LINK reserve flashLoanEnabled flags and available balances at the fork block.
- Confirm approved strategy, lender, tokens, router, pools and selectors match the intended route.
- Test a route that settles and a route that reverts on an impossible profit floor.
- Confirm wallet UI rejects chain ID 1 and all non-fork networks for transaction submission.
- Confirm the execution handler rechecks chain ID immediately before signing.
- Never use real funds or a wallet containing valuable assets during fork testing.

## Mainnet release boundary

Mainnet transaction broadcasting is disabled. No production engine address is configured. Do not enable mainnet execution until:
- WETH and LINK reserve behavior is validated against the live Aave market.
- All active DEX quote and execution adapters have independent route-level tests.
- Atomic transaction simulation and realistic gas/MEV costs are included.
- Threat modeling, fuzzing, invariant tests, static analysis and independent smart-contract audit are complete.
- Audit findings are remediated and independently re-reviewed.
- An explicit owner release decision is recorded.

## Venue status

Direct quote adapters: Uniswap V2, Uniswap V3, Uniswap V4 ETH/USDC hook pool, PancakeSwap V3.
Pool discovery / adapter work pending: additional Uniswap V4 LINK pools, Curve, Balancer.
PancakeSwap execution adapter is not yet implemented. The initial fork executor is Uniswap V3-only.

## Known limitations

- DexScreener metrics are off-chain and may overlap pool volume/liquidity.
- Quotes are block-pinned but are not guaranteed fills or full atomic simulations.
- LINK gas conversion is based on a direct same-block WETH/LINK quote; if unavailable, LINK net estimates are withheld.
- The gas-unit ceiling is an operator assumption, not an execution gas measurement.
- Mainnet and public testnet transaction submission are not enabled by the current execution policy.
- Historical Base contracts and tests remain legacy artifacts and are not supported by this Ethereum product.

## Release decision

The preview may be reviewed as a development terminal. Do not promote it as an audited or production execution system. Mainnet execution remains disabled.
