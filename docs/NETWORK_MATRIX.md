# Ethereum Mainnet Protocol Matrix

Ethereum Mainnet (chain ID 1) is the only market-data and quote-discovery network. Base development is closed for this application. Local execution testing uses a fork with chain ID 31337.

| Protocol | Ethereum address | Current product role |
|---|---|---|
| Aave V3 PoolAddressesProvider | 0x2f39d218133AFaB8F2B819B1066c7E434Ad94E9e | Resolve active Pool at scan block |
| Uniswap V2 Router02 | 0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D | Direct read-only route quotes |
| Uniswap V3 Factory | 0x1F98431c8aD98523631AE4a59f267346ea31F984 | Pool discovery and fork policy |
| Uniswap V3 QuoterV2 | 0x61fFE014bA17989E743c5F6cB21bF9697530B21e | Direct read-only route quotes |
| Uniswap V3 SwapRouter02 | 0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45 | Local fork execution adapter only |
| Uniswap V4 PoolManager | 0x000000000004444c5dc75cB358380D2e3dE08A90 | Pool discovery integration pending |
| Uniswap V4 Quoter | 0x99bd42B2B22e531f283b7F8a86dFf631EB16A9D1 | Pool-key-aware quote integration pending |
| PancakeSwap V3 Factory | 0x0BFbCF9fa4f9C56B0F40a671Ad40E0805A091865 | Pool discovery and quote adapter |
| PancakeSwap V3 QuoterV2 | 0xB048Bbc1Ee6b733FFfCFb9e9CeF7375518e25997 | Direct read-only route quotes |
| PancakeSwap V3 SwapRouter | 0x1b81D678ffb9C0263b24A97847620C99d213eB14 | Execution adapter not yet integrated |
| Curve Router v2 | 0x45312ea0eFf7E09C83CBE249fa1d7598c4C8cd4e | Pool-specific adapter pending |
| Balancer V2 Vault | 0xBA12222222228d8Ba445958a75a0704d566BF2C8 | Pool-specific adapter pending |

## Assets

| Asset | Address | Decimals |
|---|---|---:|
| WETH | 0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2 | 18 |
| LINK | 0x514910771AF9Ca656af840dff83E8264EcF986CA | 18 |
| USDC | 0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48 | 6 |

## Live adapter status

- Uniswap V2: quote calls active.
- Uniswap V3: quote calls active at 100, 500, 3,000 and 10,000 fee tiers.
- PancakeSwap V3: quote calls active at 100, 500, 2,500 and 10,000 fee tiers.
- Uniswap V4: verified Ethereum PoolManager/Quoter addresses; pool-key and hook discovery still required.
- Curve: verified router address; pool registry and per-pool quote adapter still required.
- Balancer: verified Vault address; pool-ID and pool-specific quote adapter still required.

A verified deployment address does not prove a particular token pool exists, has adequate depth, or is profitable. Route-level liquidity must be measured at the pinned block.

## Fork execution

The local fork contracts are restricted to chain ID 31337 and use the Ethereum Mainnet Aave provider, Uniswap V3 Factory and SwapRouter02 from forked state. They are not deployable to Ethereum Mainnet.
