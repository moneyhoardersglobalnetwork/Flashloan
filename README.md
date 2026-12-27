# FlashLoan

Security-first, multi-chain EVM flash-loan research and execution engine.

## Current status

This repository is in the architecture and security-foundation phase. Base is the first implementation and fork-testing target. The planned strategy families are DEX arbitrage, lending liquidations, and additional explicitly supported atomic DeFi operations. Both automated execution and manual approval are in scope.

**Safety boundary:** no live deployment and no live mainnet execution are authorized during this phase. All development must use unit tests, local EVM tests, and fork simulations with transactions broadcast only to local fork nodes.

## Design documents

- [Technical architecture](docs/ARCHITECTURE.md)
- [Security model and threat register](docs/SECURITY.md)
- [Research and validation plan](docs/RESEARCH_PLAN.md)
- [Network and protocol matrix](docs/NETWORK_MATRIX.md)

## Non-goals for the initial milestone

- No production deployment.
- No private-key custody or hosted signing service.
- No unbounded arbitrary target calls.
- No strategy enabled for execution before its own test and security gates pass.
- No assumption that protocol deployments, token addresses, fees, or liquidity are the same across chains.

## Development principles

1. Verify protocol addresses and live configuration against official sources per chain.
2. Treat off-chain opportunity calculations as untrusted input.
3. Enforce repayment, route constraints, and minimum net profit on-chain.
4. Default to deny: unknown chains, tokens, pools, routers, and strategy types are rejected.
5. Keep automated mode behind explicit policy limits; manual mode requires a fresh simulation and explicit approval.
