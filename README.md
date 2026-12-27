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
```

Optional local Base fork configuration:
1. Copy `.env.example` to `.env`.
2. Set `BASE_FORK_RPC_URL` to a Base RPC endpoint used only for local fork reads.
3. Optionally set `BASE_FORK_BLOCK` to pin the fork state.
4. Run `npx hardhat node` to start the local Hardhat chain. Hardhat forks locally; scripts must target the local node, never the live Base RPC.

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

`FlashLoanPolicyRegistry.sol` is an initial allowlist and pause-control component. It is not a flash-loan executor and does not call Aave, Balancer, or DEXs. A lender adapter, callback state machine, repayment verifier, profit guard, and strategy modules require separate implementation and security testing.

## Development principles

1. Verify protocol addresses and live configuration against official sources per chain.
2. Treat off-chain opportunity calculations as untrusted.
3. Enforce repayment, route constraints, and minimum net profit on-chain.
4. Default to deny: unknown chains, tokens, pools, routers, and strategy types are rejected.
5. Keep automated mode behind explicit policy limits; manual mode requires fresh simulation and explicit approval.
