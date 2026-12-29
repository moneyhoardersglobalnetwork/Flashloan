# Technical Architecture

## Product boundary

FlashLoan is an **Ethereum-mainnet-only, read-only arbitrage research dashboard**. Chain ID 1 is checked by the browser quote engine. Base development is finished for this application; no other network is an active product target.

The current scanner compares WETH → USDC → WETH routes across Uniswap V2 and Uniswap V3 at one pinned Ethereum block and reads the active Aave V3 Pool premium. It is an off-chain quote research tool, not an atomic transaction simulator or trading system.

## Off-chain dashboard

- React, Vite and TypeScript provide a light-only responsive dashboard.
- ethers v6 provides read-only JSON-RPC access.
- The Ethereum network guard rejects any chain ID other than 1.
- Aave V3 PoolAddressesProvider resolves the active Pool at the scan block; the dashboard reads FLASHLOAN_PREMIUM_TOTAL.
- Uniswap V2 Router02 provides getAmountsOut quotes.
- Uniswap V3 QuoterV2 provides single-hop quotes at supported fee tiers.
- The scanner compares both venue directions, preserves one block number/hash, rechecks the hash after quote collection, and reports unavailable routes explicitly.
- Indicative net WETH subtracts the Aave premium and an operator-entered gas-unit ceiling multiplied by the RPC fee estimate.

## Read-only security boundary

The browser application does not connect an injected wallet, request accounts, request signatures, approve tokens, deploy contracts, build transaction submissions or broadcast transactions. RPC calls are read-only. Browser-visible VITE variables must contain only public read-only endpoints.

## Cost and data limitations

The current estimate includes quoted DEX fees/price impact as reflected in the quote output, Aave premium, and an operator-supplied gas-unit ceiling times the RPC max-fee estimate. It does not include full transaction simulation, private order flow, MEV, failed-transaction costs, gas variance, or guaranteed execution. WETH is treated as 1:1 with ETH only to denominate gas costs.

## Next integrations

Uniswap V4 requires a dedicated adapter for PoolManager, pool keys, hooks, and quote semantics. Curve and Balancer require pool-specific math and depth checks. PancakeSwap V3 requires verified Ethereum deployments and route-level liquidity evidence. No venue is supported until its official addresses, ABI/version, pool identity, quote semantics, pinned-block behavior, failure modes and tests are reviewed.

## Legacy contract artifacts

The original Base-only Aave flash-loan kernel and same-venue executor are legacy prototypes. They are not imported by the dashboard, are not Ethereum-ready, and must not be deployed as part of this product. Any future Ethereum execution path requires a separate contract migration, local Ethereum fork suite, adversarial validation, independent audit and explicit authorization.

## Non-goals

- No Base, Arbitrum, Polygon or multi-chain support.
- No wallet connection, signing or transaction broadcasting.
- No live flash-loan execution.
- No profit guarantee.
- No automatic admission of tokens or venues based on symbol or headline volume.
