# Ethereum Asset and Venue Roadmap

## Product target

Ethereum Mainnet only. WETH is the primary flash-loan asset; LINK is the second. USDC and the opposite core asset (WETH/LINK) are the initial intermediate routes. Base development is closed for this application.

## Initial working coverage

- Aave V3 Ethereum Pool and premium read.
- WETH/USDC, LINK/USDC and direct WETH/LINK cross-venue quotes across Uniswap V2, Uniswap V3 and PancakeSwap V3.
- Uniswap V3 fee tiers: 100, 500, 3,000, 10,000.
- PancakeSwap V3 fee tiers: 100, 500, 2,500, 10,000.
- Same-block quote snapshots and block-hash revalidation.
- DexScreener market context: USD price, 24h change, pair volume, liquidity and pair links.
- Fork-only Uniswap V3 two-leg Aave execution harness for local chain 31337.

## Next venue integrations

1. Uniswap V4: extend beyond the current official ETH/USDC VolatilePairHook quote to discover LINK/USDC and WETH/LINK pool keys including fee, tick spacing and hook address; query StateView for initialized pools and use the official Quoter. Reject unsupported hooks explicitly.
2. Curve: enumerate Ethereum pools and coin indices; add typed get_dy-style quotes per pool family; focus on stable/correlated pairs and verify depth.
3. Balancer: enumerate Vault pools and tokens; implement pool-ID-aware queryBatchSwap/quote support with exact pool specialization and pinned block.
4. PancakeSwap execution: build and fork-test a typed Pancake V3 adapter. Do not reuse Uniswap router ABI assumptions without verifying exact router semantics.
5. Route graph: support WETH, LINK and selected stable/intermediate assets with address/decimals metadata, max-hop limits and explainable unavailable reasons.

## Asset validation

WETH and LINK are both 18-decimal assets. Before enabling a borrowed asset, read Aave reserve configuration, flashLoanEnabled bit, Pool token balance, premium and token code at the scan block. The app checks these values dynamically. A positive reserve balance alone is not proof that a flash loan will succeed.

## Execution milestones

- Local mainnet fork only, chain ID 31337.
- Test WETH and LINK independently against Aave and Uniswap V3.
- Add cross-DEX execution adapters only after route math, approvals, callbacks, slippage bounds, token behavior, gas and atomic repayment are tested.
- Add Sepolia only after testnet contract deployments and a dedicated integration suite exist.
- Mainnet broadcasting remains disabled until an independent audit and explicit release approval.

## Opportunity quality gates

Quotes must use one pinned block; route legs must account for venue fees and price impact; gas must be denominated in the borrowed asset; Aave premium and available liquidity must be checked; and all missing costs or incomplete routes must be clearly marked. A quote is not a transaction simulation or guarantee of profit.
