# FlashLoan

Security-first, multi-chain EVM flash-loan research and execution engine.

## Current status

The project uses **Hardhat + TypeScript + npm** for Solidity development and tests, with a React + Vite operator dashboard. Base is the first fork-testing target. Planned strategy families are DEX arbitrage, lending liquidations, and separately reviewed atomic DeFi operations. Both manual approval and automated policy modes are in scope.

**Safety boundary:** no live deployment and no live mainnet execution are authorized. The dashboard currently uses illustrative local data only; it does not connect a wallet, generate executable calldata, or broadcast transactions.

## Requirements

- Node.js 20.19+ (or compatible newer LTS)
- npm

## Install and run

```bash
npm install
npm run dev
```

Open http://localhost:5173 for the dashboard.

## Hardhat commands

```bash
npm run contracts:compile
npm run contracts:test
npm run build
npm test
npm run test:fork
```

Optional local Base fork configuration:
1. Copy `.env.example` to `.env`.
2. Set `BASE_FORK_RPC_URL` to a Base RPC endpoint used only for local fork reads.
3. Optionally set `BASE_FORK_BLOCK` to pin the fork state.
4. Run `npm run test:fork` for Aave deployment/reserve checks plus a simulated WETH flash loan against the real Aave Pool on the local fork. The integration test deploys the engine, registry, and a mock executor locally; the mock executor is pre-funded with wrapped native ETH to represent strategy output. This validates the real Aave callback and repayment path, not a DEX trade or profitable strategy. The fork tests are skipped when no fork RPC is configured.
5. All test transactions execute only inside Hardhat's local fork state; they are not broadcast to Base. For interactive work, run `npx hardhat node` to start the local fork. Never point transaction scripts at the live Base RPC.

Do not put private keys in the repository. The current setup does not require a wallet key.

## Dashboard

The dashboard provides multi-network status, strategy filters, illustrative opportunities and estimates, opportunity review, local simulation-state interactions, manual approval preview, automated simulation policy toggle, recent activity, and safety-mode indicators.

All dashboard numbers and interactions are demo-only until connected to tested read-only market data and a separately reviewed execution service.

## Design documents

- [Technical architecture](docs/ARCHITECTURE.md)
- [Security model and threat register](docs/SECURITY.md)
- [Research and validation plan](docs/RESEARCH_PLAN.md)
- [Network and protocol matrix](docs/NETWORK_MATRIX.md)

## Security foundation

`FlashLoanPolicyRegistry.sol` provides allowlists and pause controls. `AaveV3BaseFlashEngine.sol` now contains a first single-asset Aave V3 receiver kernel for Base: it resolves the Pool from the Aave addresses provider, checks operator/lender/token/strategy policy, binds the callback to the active operation, caps premium and deadline, grants temporary exact approvals, and enforces a minimum retained asset balance after repayment. The strategy executor is immutable and must be separately reviewed; no arbitrage/liquidation strategy or DEX adapter is included yet. The included mock tests are deterministic unit tests; the opt-in fork smoke test checks the current Base deployment and reserve list without broadcasting transactions. The initial engine supports only standard exact-balance ERC-20 behavior: fee-on-transfer, rebasing, callback-mutating, and otherwise non-standard tokens are out of scope and must not be allowlisted. Token code existence is checked, but code presence alone is not a security approval; each asset still requires independent review.

## Development principles

1. Verify protocol addresses and live configuration against official sources per chain.
2. Treat off-chain opportunity calculations as untrusted.
3. Enforce repayment, route constraints, and minimum net profit on-chain.
4. Default to deny: unknown chains, tokens, pools, routers, and strategy types are rejected.
5. Keep automated mode behind explicit policy limits; manual mode requires fresh simulation and explicit approval.
