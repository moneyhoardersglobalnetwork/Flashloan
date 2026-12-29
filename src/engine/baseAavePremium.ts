import { Contract, JsonRpcProvider, getAddress, isAddress } from "ethers";

export const BASE_AAVE_POOL_ADDRESSES_PROVIDER =
  "0xe20fCBdBfFC4Dd138cE8b2E6FBb6CB49777ad64D";

const ADDRESSES_PROVIDER_ABI = [
  "function getPool() view returns (address)",
];
const AAVE_POOL_ABI = [
  "function FLASHLOAN_PREMIUM_TOTAL() view returns (uint128)",
];

export interface ReadBaseAaveFlashLoanPremiumRequest {
  rpcUrl: string;
  /** Defaults to the official Base Aave V3 PoolAddressesProvider. */
  addressesProviderAddress?: string;
  /** Pin to the exact block used by the route and price snapshots. */
  blockNumber?: number;
}

export interface BaseAaveFlashLoanPremium {
  chainId: 8453;
  addressesProviderAddress: string;
  poolAddress: string;
  premiumBps: bigint;
  blockNumber: number;
  blockHash: string;
  blockTimestamp: number;
}

export function calculateAaveFlashLoanPremium(amount: bigint, premiumBps: bigint): bigint {
  if (amount <= 0n) throw new RangeError("Flash-loan amount must be greater than zero");
  if (premiumBps < 0n || premiumBps > 10_000n) {
    throw new RangeError("Aave premium basis points must be between 0 and 10000");
  }

  // Aave V3 PercentageMath.percentMul: round half-up at a 10,000 denominator.
  return (amount * premiumBps + 5_000n) / 10_000n;
}

export function calculateBaseAaveFlashLoanRepayment(
  amount: bigint,
  premiumBps: bigint,
): { premiumAmount: bigint; repaymentAmount: bigint } {
  const premiumAmount = calculateAaveFlashLoanPremium(amount, premiumBps);
  return { premiumAmount, repaymentAmount: amount + premiumAmount };
}

/**
 * Read the active Base Aave V3 Pool address and flash-loan premium at one
 * pinned block. The configured addresses provider must be the official
 * deployment for the intended Base market. This reader is read-only.
 */
export async function readBaseAaveFlashLoanPremium(
  request: ReadBaseAaveFlashLoanPremiumRequest,
): Promise<BaseAaveFlashLoanPremium> {
  if (!request.rpcUrl.trim()) throw new Error("A read-only Base RPC URL is required");
  const providerAddress = request.addressesProviderAddress ?? BASE_AAVE_POOL_ADDRESSES_PROVIDER;
  if (!isAddress(providerAddress)) {
    throw new Error("Aave PoolAddressesProvider address must be valid");
  }
  if (request.blockNumber !== undefined &&
      (!Number.isSafeInteger(request.blockNumber) || request.blockNumber < 1)) {
    throw new RangeError("blockNumber must be a positive safe integer");
  }

  const addressesProviderAddress = getAddress(providerAddress);
  const provider = new JsonRpcProvider(request.rpcUrl);
  try {
    const network = await provider.getNetwork();
    if (network.chainId !== 8453n) {
      throw new Error(`Expected Base chain ID 8453, received ${network.chainId}`);
    }

    const blockNumber = request.blockNumber ?? await provider.getBlockNumber();
    const block = await provider.getBlock(blockNumber);
    if (!block?.hash) throw new Error("Unable to resolve the Aave read block hash");
    if (await provider.getCode(addressesProviderAddress, blockNumber) === "0x") {
      throw new Error("Aave PoolAddressesProvider has no code at the requested block");
    }

    const addressesProvider = new Contract(
      addressesProviderAddress, ADDRESSES_PROVIDER_ABI, provider,
    );
    const poolValue = await addressesProvider.getPool({ blockTag: blockNumber });
    if (!isAddress(poolValue)) throw new Error("Aave addresses provider returned an invalid Pool address");
    const poolAddress = getAddress(poolValue);
    if (await provider.getCode(poolAddress, blockNumber) === "0x") {
      throw new Error("Aave Pool has no code at the requested block");
    }

    const pool = new Contract(poolAddress, AAVE_POOL_ABI, provider);
    const premiumValue = await pool.FLASHLOAN_PREMIUM_TOTAL({ blockTag: blockNumber });
    const premiumBps = BigInt(premiumValue);
    if (premiumBps < 0n || premiumBps > 10_000n) {
      throw new Error("Aave Pool returned an invalid flash-loan premium");
    }

    const confirmedBlock = await provider.getBlock(blockNumber);
    if (confirmedBlock?.hash !== block.hash) {
      throw new Error("Aave premium read block changed during request; discard and retry");
    }

    return {
      chainId: 8453,
      addressesProviderAddress,
      poolAddress,
      premiumBps,
      blockNumber,
      blockHash: block.hash,
      blockTimestamp: block.timestamp,
    };
  } finally {
    await provider.destroy();
  }
}
