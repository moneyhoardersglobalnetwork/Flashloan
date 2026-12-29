# Network and Protocol Matrix

## Product network policy

**Ethereum Mainnet (chain ID 1) is the only supported network for FlashLoan.** Base development is closed for this application. Base, Arbitrum, Polygon, testnets and other networks are not selectable or supported by the dashboard.

## Ethereum Mainnet references

The following are initial integration references. They must still be checked for code presence, ABI behavior and current state at the exact pinned block before use.

| Protocol | Contract | Ethereum Mainnet address | Dashboard use |
|---|---|---|---|
| Aave V3 | PoolAddressesProvider | `0x2f39d218133AFaB8F2B819B1066c7E434Ad94E9e` | Resolve the active Pool at the scan block |
| Aave V3 | Pool reference | `0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2` | Reference only; runtime Pool is read from provider |
| Uniswap V2 | Router02 | `0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D` | Read-only getAmountsOut |
| Uniswap V3 | Factory | `0x1F98431c8aD98523631AE4a59f267346ea31F984` | Official factory reference |
| Uniswap V3 | QuoterV2 | `0x61fFE014bA17989E743c5F6cB21bF9697530B21e` | Read-only quoteExactInputSingle |
| Uniswap V3 | SwapRouter02 | `0x68b3465833fb72A70ecDF485E0E4C7bD8665Fc45` | Not called by the dashboard |

Token references:

| Asset | Ethereum Mainnet address |
|---|---|
| WETH | `0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2` |
| USDC | `0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48` |

Primary sources: [Aave protocol addresses](https://aave.com/docs/reference/addresses), [Aave PoolAddressesProvider](https://aave.com/docs/aave-v3/smart-contracts/pool-addresses-provider), [Uniswap V3 Ethereum deployments](https://developers.uniswap.org/docs/protocols/v3/deployments/v3-ethereum-deployments), [Uniswap V2 deployments](https://developers.uniswap.org/docs/protocols/v2/deployments).

## Current adapter status

- Aave V3: read-only Pool discovery and premium snapshot.
- Uniswap V2: read-only WETH/USDC quote path.
- Uniswap V3: read-only WETH/USDC quote path across configured fee tiers.
- Cross-venue scanner: compares Uniswap V2 → V3 and V3 → V2 quote paths at one pinned block.
- Uniswap V4, Curve, Balancer, PancakeSwap and other venues: not yet supported. Each requires an independently verified Ethereum adapter and pinned-block tests.

A quote being available does not prove sufficient depth, atomic executability or profitability. The dashboard does not execute swaps.

## Network admission rule

No additional chain may be added to this application. The product remains Ethereum-only. Any change to this policy requires an explicit owner decision and a separate architecture review.
