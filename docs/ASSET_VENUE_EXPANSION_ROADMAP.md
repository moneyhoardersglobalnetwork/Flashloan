# Asset and Venue Expansion Roadmap

## Goal

Broaden opportunity discovery across more Base assets and decentralized exchanges without weakening the read-only beta boundary or treating a quote as executable profit.

This roadmap is deliberately separate from the January 1, 2027 public read-only beta gate. Do not delay the first release to add unverified tokens, venues, chains, or execution features.

## Current baseline

- The dashboard scans Base only (chain ID 8453).
- The current cross-venue scanner borrows WETH and compares Uniswap V3 and Aerodrome V2 in both directions.
- Up to four intermediate-token addresses can be entered per scan. Token symbols and decimals are read at the pinned block; missing metadata falls back to raw units.
- Uniswap V3 fee tiers and Aerodrome stable/volatile pool types are explicit route dimensions.
- The scanner pins all quote reads to one block, checks the block hash again after the scan, bounds concurrency, isolates route failures, and marks snapshots stale.
- The profitability evaluator is an off-chain estimate. It does not simulate a complete transaction or establish that a route can execute atomically.

## Guardrails for every expansion

1. Keep the public dashboard read-only. New integrations must not add wallet connection, signing, approvals, transaction submission, or broadcasting.
2. Identify every asset by `chainId + checksum contract address`; symbols and names are display metadata only.
3. Read token decimals and relevant metadata at the same pinned block as the quotes. Never assume 18 decimals.
4. Verify token identity, wrapper/issuer, transfer behavior, pause/freeze/blacklist controls, and known fee-on-transfer or rebasing behavior before admission.
5. Verify each venue's official deployment, runtime bytecode, ABI/version, factory/router/PoolManager, pool identity, fee model, and quote semantics from primary sources.
6. Require pool-level liquidity/depth and price-impact checks. A successful quote or nonzero reserve is not sufficient evidence of an opportunity.
7. Preserve block number/hash, quote timestamp, fee data, and route provenance for every leg. Reject mixed-block or incomplete routes.
8. Keep route accounting complete: every attempted route must be either quoted or explicitly unavailable.
9. Do not rank gross return as net profit. Include lender premium, DEX fees, conservative slippage/impact, L2 execution gas, Base L1 data fees when estimable, and a clearly stated uncertainty buffer. If a cost cannot be estimated, disclose it and do not imply a complete net figure.
10. Add deterministic unit tests, malformed-input tests, negative/failure-path tests, and a pinned-block local fork test before marking an integration supported.

## Phase 0 — January 1 read-only beta

Release only the currently validated Base research scope. Complete the release gates in [Release Readiness](./RELEASE_READINESS.md), including exact-commit CI, clean local validation, real public Base RPC browser review, feed identity/heartbeat verification, deployment smoke review, and a support path.

Do not add new token or venue integrations to the release candidate unless a release-blocking defect requires a narrowly scoped fix.

## Phase 1 — Asset registry and multi-asset quote inputs

Build a curated, versioned Base asset registry rather than a free-form list as the only user experience.

Each registry entry should contain:
- chain ID and checksummed token address;
- canonical name/symbol and decimals as verified display metadata;
- issuer/wrapper and official source references;
- token behavior/risk flags (standard ERC-20, fee-on-transfer, rebasing, pause/freeze/blacklist, upgradeability where known);
- Aave reserve and flash-loan eligibility evidence at a pinned block;
- approved quote venues and pool addresses/identifiers;
- oracle identity, quote currency, heartbeat, and valuation limitations;
- evidence timestamp, block, reviewer status, and explicit enabled/research-only state.

Initial research candidates already listed in [Network Matrix](./NETWORK_MATRIX.md) are WETH, USDC, USDT, WBTC, cbBTC, and wstETH. This is a research list, not an allowlist. Verify each Base contract and lender reserve independently before enabling it. Keep BOP excluded until independent venues, durable liquidity, reliable exits, and manipulation resistance are demonstrated.

The first implementation should support different borrowed-token decimals end-to-end (input parsing, amount formatting, route continuity, evaluation, and oracle valuation). Do not simply replace the WETH address while retaining `parseEther`, WETH-specific labels, or WETH-only assumptions. Add tests for 6-, 8-, and 18-decimal assets, missing metadata, unsupported transfer behavior, and feed/asset mismatches.

## Phase 2 — Additional Base DEX read adapters

Implement one typed, read-only adapter per venue. Each adapter should expose a common quote result while preserving venue-specific evidence such as pool ID, fee tier, stable/volatile mode, tick spacing, hook configuration, and quote method.

Suggested research order:
1. **PancakeSwap V3 on Base** — investigate official deployment and pool depth; add only after router/quoter/factory addresses and ABI versions are independently verified.
2. **Uniswap V4 on Base** — investigate PoolManager, Quoter, pool keys, hooks, and hook-specific fee/behavior. Treat hooks as a major validation surface; do not infer V4 compatibility from V3 support.
3. **Curve or Balancer pools** — select only where pool-level liquidity and asset composition provide meaningful additional coverage; each requires its own typed quote adapter and fork fixtures.

For each adapter:
- use official addresses and ABI/version records;
- verify chain ID, code presence, and expected runtime behavior;
- pin every read to the scan block;
- validate token ordering, fee parameters, pool identity, and output continuity;
- add per-venue error categories without masking failures;
- test both directions and empty/paused/unsupported pool cases;
- compare quotes with an independent reference at the same block;
- keep the adapter read-only until its quote semantics are proven.

## Phase 3 — Route graph and opportunity ranking

Replace venue-specific nested loops with a bounded route graph:
- nodes are admitted chain/token pairs;
- edges are verified pools/venues with quote capability;
- paths carry venue-specific parameters and pinned-block provenance;
- candidate enumeration has explicit hop, token, venue, and concurrency limits;
- cycles must return to the original borrowed asset;
- every edge and route has an explainable unavailable reason.

Rank candidates only after applying comparable cost assumptions. Display gross return, lender premium, DEX fees, gas/L1 fee assumptions, impact/slippage buffer, estimated net range, and missing-cost warnings separately. Never label an estimate as executable profit.

## Phase 4 — Additional chains

Only after Base asset/venue coverage is stable, evaluate Ethereum, Arbitrum, then Polygon as separate chain configurations. Every chain requires its own verified lender deployments, token registry, venue addresses, oracle feeds, RPC/fork support, finality assumptions, and tests. Never reuse Base addresses or assume liquidity/fees carry across networks.

## Definition of supported

An asset/venue combination is not "supported" until its official references, chain and code checks, pinned-block quote behavior, liquidity/depth review, metadata/oracle treatment, failure modes, tests, and documentation are complete. Otherwise label it research-only or unavailable.

## First post-beta engineering milestone

Implement the chain-aware asset registry and a token-decimal-safe borrowed-asset abstraction, while keeping the current WETH route as the regression baseline. Add new assets only after the registry and evaluation path can prove the same fail-closed behavior for each asset.
