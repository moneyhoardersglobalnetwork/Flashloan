# FlashLoan Architecture — Ethereum L1

## Product focus

FlashLoan is an Ethereum Mainnet liquidity and arbitrage terminal. WETH is the primary borrowed asset; LINK is the secondary asset. USDC is the first intermediate routing asset. Base development is finished for this application.

## Market-data and quote plane

- React/Vite/TypeScript UI with a high-contrast trading-terminal layout.
- DexScreener token-pair API supplies WETH and LINK market context: USD price, 24-hour change, volume, tracked liquidity, FDV/market-cap where available, and pair links. These are off-chain observations and may aggregate overlapping pools.
- Ethereum JSON-RPC reads use a pinned block and verify its hash again after quote collection.
- Aave V3 PoolAddressesProvider resolves the active Pool. The scanner reads the flash-loan premium, reserve flashLoanEnabled configuration bit, and the ERC-20 balance held by the Pool for the selected asset.
- Uniswap V2 Router02, Uniswap V3 QuoterV2 and PancakeSwap V3 QuoterV2 quote WETH/USDC, LINK/USDC and direct WETH/LINK legs across discovered venue pairs and supported fee tiers.
- For LINK routes, ETH-denominated gas is converted into LINK using direct WETH/LINK quotes at the same block. If conversion cannot be established, the LINK net estimate is withheld.
- Unavailable pools and fee tiers are explicit; missing quotes are never treated as zero-cost paths.

## Venue expansion

Uniswap V4 has a direct pinned-block Quoter adapter for the official ETH/USDC VolatilePairHook pool. The route uses native ETH as a 1:1 proxy for borrowed WETH; wrap/unwrap execution and its extra gas are not yet simulated. LINK-specific V4 pools still need discovery. Curve and Balancer need pool-specific route discovery, math and pinned-block quote adapters. Do not label these as quote-enabled until tests pass.

## Wallet and execution plane

- Wallet connection uses an injected EIP-1193 provider.
- Wallet reads can be performed on Ethereum Mainnet.
- Transaction submission is restricted by a shared execution policy to chain ID 31337, with a valid configured local-fork engine address.
- The transaction handler repeats the chain-ID check immediately before sending.
- The first execution strategy is a typed Uniswap V3 two-leg Aave flash-loan route on a local Ethereum mainnet fork.
- The test engine, adapter and executor contracts hard-revert on any chain other than 31337.
- Mainnet transaction broadcasting is not enabled. Public testnets are not yet execution-enabled; their deployments and reserve availability need a separate integration suite.

## Current cost model

The quote estimate subtracts the Aave flash-loan premium and a configurable gas-unit ceiling multiplied by the RPC max-fee estimate. WETH gas is denominated in WETH. LINK gas is converted through a same-block WETH/LINK quote. The model does not include complete transaction simulation, MEV, private order flow, failed-transaction costs, gas variance or every execution risk.

## Security boundary

No private keys are stored in the application or VITE environment. Wallet signing occurs only through the connected wallet, and only on local fork chain ID 31337. The fork engine uses an allowlisted Aave lender, token, strategy and Uniswap V3 adapter/pools. These controls are development safeguards, not an audit. Do not use real funds during fork testing. Mainnet execution requires independent audit and explicit release approval.
