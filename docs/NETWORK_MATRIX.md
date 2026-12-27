# Network and Protocol Matrix

This is a planning matrix, not a claim that integrations are implemented or enabled. Every entry remains research pending until deployments, reserve state, pool depth, and fork tests are verified.

| Network | Chain ID | Stage | Lending / flash liquidity candidates | DEX research candidates |
|---|---:|---|---|---|
| Base | 8453 | 1 | Aave V3; Balancer V3 pending verification | Aerodrome, Uniswap V3/V4, PancakeSwap |
| Ethereum | 1 | 2 | Aave V3; Balancer V3 pending verification | Uniswap, Curve, Balancer |
| Arbitrum One | 42161 | 2 | Aave V3; Balancer V3 pending verification | Uniswap, Camelot, Ramses |
| Polygon PoS | 137 | 3 | Aave V3 per-reserve verification; Balancer V3 pending | Venue selection pending research |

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
