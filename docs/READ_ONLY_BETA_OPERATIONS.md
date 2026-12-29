# Read-Only Beta Operations Runbook

This runbook applies only to the Ethereum Mainnet research dashboard (chain ID 1). Base development is finished for this application. No other chain is supported.

## 1. Release checks

Run from a clean checkout of the reviewed commit:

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

Do not release a commit whose required CI checks are pending or failing.

## 2. RPC configuration

- `VITE_ETHEREUM_READ_RPC_URL` is bundled into browser-visible dashboard code. Treat the full URL as public.
- Use a read-only Ethereum Mainnet endpoint with suitable origin restrictions and quotas.
- Never put private keys, seed phrases, signing credentials or confidential API secrets in a VITE variable.
- The dashboard must report chain ID 1. A wrong chain ID is a hard failure; never silently fall back to another network.
- If the endpoint is rate-limited, unavailable or returns inconsistent block data, show the read failure and stop the scan.

## 3. Quote and estimate review

1. Confirm Ethereum chain ID 1.
2. Confirm Aave PoolAddressesProvider resolves the active Pool at the scan block.
3. Review the Aave flash-loan premium read at that same block.
4. Confirm Uniswap V2 and V3 quote results use the same block number and hash.
5. Confirm the block hash is unchanged after the scan.
6. Review the WETH amount, quote direction, intermediate USDC amount and V3 fee tier.
7. Review the operator-supplied gas-unit ceiling and RPC fee estimate.
8. Treat unavailable quotes as unavailable data, not zero-cost routes.
9. Remember that the current net estimate is not a full atomic simulation and does not include MEV, failed-transaction costs, gas variance or every execution risk.

## 4. Public beta smoke review

- Confirm the page says Ethereum Mainnet and chain ID 1.
- Confirm the light-only layout is readable at desktop and mobile widths.
- Confirm the cross-DEX scanner compares both Uniswap V2/V3 directions.
- Confirm wrong-chain RPC, invalid input, missing pool, stale block and RPC failures produce visible errors.
- Confirm no wallet-connect, signing, approval, deployment or transaction-submission control is present.
- Confirm the read-only and no-profit-guarantee disclosures remain visible.
- Confirm Base and other network selectors/references are absent from the active dashboard.

## 5. Rollback and incident response

1. Disable or unpublish the static site using the hosting provider controls.
2. Record the affected commit SHA, CI run, incident window, provider and visible error. Do not collect secrets or wallet credentials.
3. Revert to the last reviewed, green, read-only Ethereum commit or keep the site offline until a corrected commit passes CI.
4. If the issue concerns stale or incorrect market data, keep the affected view unavailable until block/feed validation is fixed.

## Public support

Use the [GitHub issue tracker](https://github.com/moneyhoardersglobalnetwork/Flashloan/issues). Never post private keys, seed phrases, RPC credentials, wallet balances or sensitive personal information.
