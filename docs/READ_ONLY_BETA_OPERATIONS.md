# Read-Only Beta Operations Runbook

This runbook applies only to the public Base research dashboard. It does not authorize contract deployment, wallet connection, transaction signing, transaction submission, or real-money execution.

## 1. Release candidate checks

Use [`DEPLOYMENT.md`](./DEPLOYMENT.md) for the selected Vercel static-hosting configuration, build-time RPC setup, deployment smoke review, and rollback checklist. Vercel is the selected hosting provider; keep deployment protection enabled until the project owner approves public access.

Run from a clean checkout of the reviewed release commit. Record the exact source revision with `git rev-parse HEAD`:

```powershell
git rev-parse HEAD
npm ci
npm run check:readonly
npm run contracts:compile
npm test
npm run build
npm run check:production
npm run check:production:preview
```

The optional Base fork suites require a separately configured `BASE_FORK_RPC_URL`:

```powershell
npm run test:fork:all
```

Record the exact commit SHA and the CI run URL with the release notes. Do not release a commit whose required CI checks are pending or failing. Fork tests are local simulations, not a security audit or evidence of profitable mainnet execution.

## 2. Environment and RPC handling

- `VITE_BASE_READ_RPC_URL` is bundled into browser-visible dashboard code. Treat the full URL as public. Use an endpoint intended for browser clients, with provider-side origin restrictions and quotas where available.
- Never put private keys, seed phrases, signing credentials, or confidential API secrets in any `VITE_*` variable.
- `BASE_FORK_RPC_URL` is for local/CI Hardhat fork testing only. It must not be exposed to the browser or copied into the public hosting environment.
- Confirm the configured read endpoint reports Base chain ID `8453`.
- If the provider is rate-limited, unavailable, or returns inconsistent block data, show the read failure and pause research use; do not silently substitute another chain or stale data.

## 3. Market-data and estimate checks

Before relying on a displayed estimate:

1. Use **Inspect both feed descriptions** to read each aggregator's on-chain description and decimals at the candidate's pinned Base block. Treat those descriptions as labels only, not proof of asset identity. Independently verify both addresses and their asset pairs against official Chainlink Base feed documentation. Verify the configured Chainlink ETH/USD feed used for native gas valuation and the profit-token USD feed against official Base feed documentation. The profit-token feed must actually price WETH. If ETH/USD is reused as a WETH proxy, explicitly accept and record the 1:1 WETH/ETH parity assumption; it is not an independent WETH valuation and does not protect against a WETH depeg.
2. Verify each feed's heartbeat and set the corresponding dashboard maximum age conservatively.
3. Confirm the read-only evaluator reads Base's official Chainlink sequencer uptime feed (`0xBCF85224fc0756B9Fa45aA7892530B47e10b6433`) at the exact candidate block. It must reject a down status, incomplete rounds, mismatched block snapshots, and any recovery age of one hour or less.
4. Confirm successful individual and batch estimates visibly report that the sequencer is up and the one-hour recovery grace period has elapsed. This is a data-quality gate, not a sequencer monitoring or alerting service.
5. Use a recent scan and confirm the quote block/hash and scan-age indicator.
6. Review Aave premium, repayment amount, minimum final output, minimum net USD threshold, gas-unit ceiling, and max-fee assumptions.
7. Review each route leg independently: venue, input/output token amounts, Uniswap fee tier or Aerodrome stable/volatile pool type, Aerodrome pool address, and the clearly labeled Uniswap Quoter gas estimate.
8. Treat failed route reads as unavailable data, not zero-cost routes. Failure summaries are length-bounded and redact RPC endpoint URLs and common credential parameters before display; still use a browser-visible RPC endpoint with provider-side restrictions.

The current gas model is only `gas units × max fee per gas`. It excludes Base L1 data fees, route-specific execution costs, slippage beyond the quote, liquidity changes, MEV, reorg effects, and transaction-level simulation. The displayed net USD is therefore a conservative-input research estimate, not a complete transaction cost or executable profit forecast.

The batch ranking evaluates all candidates from one pinned scan with shared assumptions. It is not an atomic cross-venue simulation. A route marked eligible only clears the configured off-chain estimate gates.

## 4. Public beta smoke review

On the exact production build:

- Confirm the page identifies itself as read-only research.
- Run `npm run check:production` and `npm run check:production:preview` against the exact production build. The first verifies HTML metadata and local asset integrity and enforces a 500 KiB maximum for each emitted JavaScript chunk; the second serves the build through Vite preview, verifies successful HTTP responses for the HTML and referenced JS/CSS assets, and checks the responsive viewport and React mount point, verifies the core research panels across the shipped JavaScript chunks, and checks the execution-disabled, no-wallet-signing, and no-guaranteed-profit disclosures. These checks supplement, but do not replace, a browser smoke review.
- Confirm no wallet-connect, sign, approve, deploy, send-transaction, or execution control is present.
- Confirm a valid Base read endpoint can read the network and current block.
- Confirm invalid RPC, wrong chain ID, missing feeds, invalid feed addresses, stale feeds, stale quotes, unavailable pools, and RPC failures produce visible fail-closed errors.
- Confirm route switching does not leave evaluation controls stuck in a loading state.
- Confirm scan snapshots are rejected when chain/block provenance, quote continuity, route identity, result counts, or raw-return metadata are inconsistent.
- Confirm snapshots become stale after the 30-second window, route evaluation is disabled, and the stale-state Rescan now action starts a new read-only scan.
- Confirm the scan summary explicitly reports route accounting as complete only when quoted routes plus unavailable attempts equal the attempted-route total. A mismatch must show a visible warning and must not permit route evaluation. Confirm the failure category totals match the unavailable-attempt count. Treat provider / venue / snapshot / other labels as diagnostic hints only.
- Confirm batch evaluation shows each route's identity, Aave premium, repayment, L2 gas estimate, net estimate, and ineligibility reasons.
- Confirm both route legs show the correct input/output token amounts using verified symbol/decimal metadata from the scan block, and metadata failures visibly fall back to raw units.
- Confirm Uniswap fee tiers, Aerodrome pool type/address, and Quoter gas estimates are labeled accurately; do not present a Quoter estimate as an execution gas measurement.
- Confirm every view retains the read-only / estimate-only caveat and the Base L1 fee exclusion.

Do not use a successful smoke review to infer that an execution path is safe. There is no public execution path in this release scope.

## 5. Rollback and incident response

For a broken or misleading public dashboard:

1. Disable or unpublish the static site using the hosting provider's controls.
2. Record the affected commit SHA, CI run, approximate incident window, provider, and visible error. Do not collect user secrets or wallet credentials.
3. Revert the release to the last reviewed, green, read-only commit or keep the site offline until a corrected commit passes CI and smoke review.
4. If the issue concerns stale or incorrect market data, keep the affected view unavailable until the block/feed validation is fixed.
5. Document the cause and remediation before republishing.

Do not attempt to remediate a read-only dashboard incident by enabling signing, deployment, transaction submission, or automated execution.

## Public support channel

Use the [GitHub issue tracker](https://github.com/moneyhoardersglobalnetwork/Flashloan/issues) for public beta questions and bug reports. Do not request or publish private keys, seed phrases, RPC credentials, wallet balances, or sensitive personal information. For reports involving a potential security vulnerability, do not post exploit details publicly; use GitHub's private vulnerability reporting if enabled for the repository.

## 6. Release gate

Release only when the Track A requirements in `RELEASE_READINESS.md` are complete and a project owner has reviewed the exact commit and public build. If any required check is incomplete, defer the public release. The January 1 target does not reduce the security or validation requirements.
