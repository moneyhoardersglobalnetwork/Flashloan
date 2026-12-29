import { isAddress } from "ethers";

export const FORK_EXECUTION_CHAIN_ID = 31337;
export const MAINNET_CHAIN_ID = 1;
export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

export function canExecuteOnChain(chainId: number | null, engineAddress: string): boolean {
  return chainId === FORK_EXECUTION_CHAIN_ID
    && isAddress(engineAddress)
    && engineAddress.toLowerCase() !== ZERO_ADDRESS;
}
