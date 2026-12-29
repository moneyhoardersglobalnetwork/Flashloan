# Network and Protocol Matrix

This matrix distinguishes verified deployment references from enabled execution. The Base Aave V3 addresses below are cross-checked against Aave's maintained address book; the local fork smoke test re-resolves the Pool through the provider and checks USDC/WETH reserves. This does not establish usable liquidity or strategy profitability.

| Network | Chain ID | Stage | Lending / flash liquidity candidates | DEX research candidates |
|---|---:|---|---|---|
| Base | 8453 | 1 | Aave V3 provider verified; `getPool()` resolves to `0xA238Dd80C259a72e81d7e4664a9801593F98d1c5`; Balancer V3 pending | Aerodrome, Uniswap V3/V4, PancakeSwap |
| Ethereum | 1 | 2 | Aave V3; Balancer V3 pending verification | Uniswap, Curve, Balancer |
| Arbitrum One | 42161 | 2 | Aave V3; Balancer V3 pending verification | Uniswap, Camelot, Ramses |
| Polygon PoS | 137 | 3 | Aave V3 per-reserve verification; Balancer V3 pending | Venue selection pending research |

## Verified Base Aave V3 reference

- PoolAddressesProvider: `0xe20fCBdBfFC4Dd138cE8b2E6FBb6CB49777ad64D`
- Pool proxy reference: `0xA238Dd80C259a72e81d7e4664a9801593F98d1c5` (resolve dynamically with `getPool()` at runtime; do not treat this literal as the authoritative runtime pointer)
- Canonical Base USDC: `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`
- Base WETH: `0x4200000000000000000000000000000000000006`
- Fork verification: `npm run test:fork` with `BASE_FORK_RPC_URL` configured.

These references are not an allowlist by themselves. Confirm chain ID, code, reserve status, flash-loan availability, current premium, and liquidity at the pinned fork block before enabling a strategy.

## Base DEX deployment references (research only)

The following Base Mainnet addresses are documented by the protocol maintainers. They are **not enabled in the engine or automatically allowlisted**. Before any adapter uses them, verify chain ID, runtime bytecode/code hash, ABI/version, pool identity, token pair, liquidity, and fork behavior at a pinned block.

| Protocol | Contract | Base Mainnet address | Intended use |
|---|---|---|---|
| Uniswap V3 | Factory | `0x33128a8fC17869897dcE68Ed026d694621f6FDfD` | Resolve the canonical V3 pool for a token pair and fee tier |
| Uniswap V3 | SwapRouter02 | `0x2626664c2603336E57B271c5C0b26F421741e481` | Typed single-hop V3 swap adapter research |
| Uniswap | Universal Router | `0x6fF5693b99212Da76ad316178A184AB56D299b43` | Future route research; command-based calldata needs separate strict validation |
| Aerodrome | Router | `0xcF77a3Ba9A5CA399B7c97c74d54e5b1Beb874E43` | Typed Solidly-style route adapter research |
| Aerodrome | PoolFactory | `0x420DD381b31aEf6683db6B902084cB0FFECe40Da` | Validate route pool identity |

Sources: [Uniswap official Base V3 deployments](https://developers.uniswap.org/docs/protocols/v3/deployments/v3-base-deployments), [Aerodrome official contracts repository and deployment table](https://github.com/aerodrome-finance/contracts).

Uniswap documents Universal Router as its preferred current entrypoint, while SwapRouter02 remains listed in its V3 Base deployments. The first typed adapter may target the narrower SwapRouter02 single-hop interface to reduce calldata surface; this is a deliberate integration scope choice, not a claim that SwapRouter02 is the newest interface. Aerodrome's router supports Solidly-style routes with explicit stable/volatile pool metadata, so it requires its own typed adapter and pool-factory checks.

## Adapter implementation status

- Uniswap V3 SwapRouter02: typed single-hop exact-input adapter implemented on the feature branch; mock-router tests cover success, executor authorization, missing/unapproved pools, expired deadlines, minimum output, and exact input consumption. `npm run test:fork:uniswap` adds an opt-in local Base-mainnet-fork test that resolves a live WETH/USDC pool, obtains a QuoterV2 quote, and executes only on the local fork.
- Live Base router/factory addresses remain research references only. They are not hardcoded into the adapter, deployed, or automatically allowlisted. Fork verification against the official live router/factory remains required before considering simulation enablement.
- Aerodrome: not implemented; it will use a separate typed adapter and route/pool validation.

## Chain admission checklist

- [ ] Chain ID and identity confirmed from official docs.
- [ ] Read-only RPC and local fork support verified.
- [ ] Lender address and code hash confirmed from official deployment registry.
- [ ] Flash-loan function and current premium confirmed on fork.
- [ ] Reserve liquidity and flash-loan configuration confirmed.
- [ ] DEX factory/router/PoolManager addresses confirmed.
- [ ] Token addresses, decimals, and transfer behavior verified.
- [ ] Oracle and liquidation configuration documented.
- [ ] Strategy-specific fork tests pass.
- [ ] Security review approves simulation enablement.

## Asset candidates

| Asset | Intended role | Admission condition |
|---|---|---|
| WETH | Core volatile asset and route base | Verified token, lender reserve, deep executable pools |
| USDC | Primary stable settlement | Correct canonical/bridged variant; reserve and depth verified |
| USDT | Secondary stable settlement | Chain-specific contract and transfer behavior verified |
| WBTC | Bitcoin exposure | Chain-specific wrapper, reserve, and exit liquidity verified |
| cbBTC | Base-focused Bitcoin exposure | Native Base contract, reserve, and depth verified |
| wstETH | Advanced correlated-asset routes | Oracle, reserve, and unwind route validated |
| BOP | Future ecosystem integration | Independent liquid venues and robust exits; excluded from initial allowlist |

## Configuration rule

Contract addresses are keyed by chain ID, protocol ID, and version. Token addresses are keyed by chain ID and token ID. Symbol-only routing is prohibited. Missing or unknown configuration must fail closed.
