import {
  BASE_AAVE_POOL_ADDRESSES_PROVIDER,
  readBaseAaveFlashLoanPremium,
  calculateBaseAaveFlashLoanRepayment,
  type BaseAaveFlashLoanPremium,
  type ReadBaseAaveFlashLoanPremiumRequest,
} from "./baseAavePremium";
import {
  evaluateBaseCrossVenueCandidateWithChainlink,
  type BaseUsdPriceReader,
  type EvaluateBaseCrossVenueWithChainlinkInput,
} from "./baseCrossVenueChainlink";
import type { BaseCrossVenueCandidateEvaluation } from "./baseCrossVenueProfitability";
import type { BaseSequencerUptimeReader } from "./baseSequencerUptime";

export type BaseAavePremiumReader = (
  request: ReadBaseAaveFlashLoanPremiumRequest,
) => Promise<BaseAaveFlashLoanPremium>;

export interface EvaluateBaseCrossVenueWithProtocolDataInput
  extends Omit<EvaluateBaseCrossVenueWithChainlinkInput, "repaymentAmount"> {
  aaveAddressesProviderAddress?: string;
}

export interface BaseProtocolDataEvaluation {
  evaluation: BaseCrossVenueCandidateEvaluation;
  aave: BaseAaveFlashLoanPremium;
  premiumAmount: bigint;
  repaymentAmount: bigint;
}

/**
 * Complete the off-chain estimate using a same-block Aave premium and
 * Chainlink USD prices. Feed identity/heartbeat remain explicitly configured.
 * This is not an atomic simulation and never signs or broadcasts.
 */
export async function evaluateBaseCrossVenueCandidateWithProtocolData(
  input: EvaluateBaseCrossVenueWithProtocolDataInput,
  readers: {
    aavePremiumReader?: BaseAavePremiumReader;
    priceReader?: BaseUsdPriceReader;
    sequencerReader?: BaseSequencerUptimeReader;
  } = {},
): Promise<BaseProtocolDataEvaluation> {
  const aavePremiumReader = readers.aavePremiumReader ?? readBaseAaveFlashLoanPremium;
  const aave = await aavePremiumReader({
    rpcUrl: input.rpcUrl,
    addressesProviderAddress: input.aaveAddressesProviderAddress,
    blockNumber: input.candidate.blockNumber,
  });
  const expectedAddressesProvider = input.aaveAddressesProviderAddress ?? BASE_AAVE_POOL_ADDRESSES_PROVIDER;
  if (aave.addressesProviderAddress.toLowerCase() !== expectedAddressesProvider.toLowerCase()) {
    throw new Error("Aave premium snapshot does not match the configured PoolAddressesProvider");
  }
  if (aave.chainId !== 8453 ||
      aave.blockNumber !== input.candidate.blockNumber ||
      aave.blockHash.toLowerCase() !== input.candidate.blockHash.toLowerCase()) {
    throw new Error("Aave premium snapshot does not match the candidate quote block");
  }

  const { premiumAmount, repaymentAmount } = calculateBaseAaveFlashLoanRepayment(
    input.borrowedAmount,
    aave.premiumBps,
  );
  const {
    aaveAddressesProviderAddress: _aaveAddressesProviderAddress,
    ...chainlinkInput
  } = input;

  const evaluation = await evaluateBaseCrossVenueCandidateWithChainlink(
    { ...chainlinkInput, repaymentAmount },
    readers.priceReader,
    readers.sequencerReader,
  );

  return { evaluation, aave, premiumAmount, repaymentAmount };
}
