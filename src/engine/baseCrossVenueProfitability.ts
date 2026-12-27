import {
  evaluateProfitability,
  type ProfitabilityInput,
  type ProfitabilityResult,
} from "./profitability";
import type { BaseCrossVenueCandidate } from "./baseCrossVenueScanner";

export interface EvaluateBaseCrossVenueCandidateInput
  extends Omit<ProfitabilityInput, "quotedOutput" | "quoteBlockNumber"> {
  candidate: BaseCrossVenueCandidate;
  borrowedToken: string;
  borrowedAmount: bigint;
  currentBlockNumber: number;
  maxQuoteAgeBlocks: number;
}

export interface BaseCrossVenueCandidateEvaluation {
  structurallyValid: true;
  rawReturnDelta: bigint;
  profitability: ProfitabilityResult;
  eligible: boolean;
  reasons: string[];
}

/**
 * Applies the conservative profitability gate to one scanner candidate.
 * The caller must provide a full Aave repayment amount (principal + premium),
 * a conservative transaction gas ceiling, and independently sourced prices.
 * This is an off-chain estimate, not transaction simulation or an execution
 * authorization.
 */
export function evaluateBaseCrossVenueCandidate(
  input: EvaluateBaseCrossVenueCandidateInput,
): BaseCrossVenueCandidateEvaluation {
  if (input.borrowedAmount <= 0n) {
    throw new RangeError("borrowedAmount must be greater than zero");
  }
  if (input.repaymentAmount < input.borrowedAmount) {
    throw new RangeError("repaymentAmount must include at least the borrowed principal");
  }

  const candidate = input.candidate;
  const normalize = (address: string) => address.toLowerCase();
  const borrowed = normalize(input.borrowedToken);
  const first = candidate.firstLeg;
  const second = candidate.secondLeg;
  const firstVenue: "uniswap-v3" | "aerodrome-v2" =
    "venue" in first ? first.venue : "uniswap-v3";
  const secondVenue: "uniswap-v3" | "aerodrome-v2" =
    "venue" in second ? second.venue : "uniswap-v3";
  const coherent =
    first.chainId === 8453 &&
    second.chainId === 8453 &&
    candidate.firstVenue === firstVenue &&
    candidate.secondVenue === secondVenue &&
    normalize(candidate.intermediateToken) === normalize(first.tokenOut) &&
    normalize(first.tokenIn) === borrowed &&
    first.amountIn === input.borrowedAmount &&
    normalize(first.tokenOut) === normalize(second.tokenIn) &&
    first.amountOut === second.amountIn &&
    normalize(second.tokenOut) === borrowed &&
    first.blockNumber === second.blockNumber &&
    first.blockHash.toLowerCase() === second.blockHash.toLowerCase() &&
    candidate.blockNumber === first.blockNumber &&
    candidate.blockHash.toLowerCase() === first.blockHash.toLowerCase() &&
    candidate.finalAmountOut === second.amountOut &&
    candidate.grossReturnDelta === second.amountOut - input.borrowedAmount;
  if (!coherent) {
    throw new Error("Candidate must contain a continuous Base round trip at one consistent block snapshot");
  }

  const profitability = evaluateProfitability({
    quotedOutput: candidate.finalAmountOut,
    minimumOutput: input.minimumOutput,
    repaymentAmount: input.repaymentAmount,
    gasUnits: input.gasUnits,
    maxFeePerGasWei: input.maxFeePerGasWei,
    nativeTokenUsdE8: input.nativeTokenUsdE8,
    profitTokenUsdE8: input.profitTokenUsdE8,
    profitTokenDecimals: input.profitTokenDecimals,
    quoteBlockNumber: candidate.blockNumber,
    currentBlockNumber: input.currentBlockNumber,
    maxQuoteAgeBlocks: input.maxQuoteAgeBlocks,
    minimumNetProfitUsdE8: input.minimumNetProfitUsdE8,
  });

  const reasons: string[] = [];
  if (!profitability.quoteFresh) reasons.push("Quote snapshot is stale or from a future block");
  if (!profitability.outputMeetsMinimum) reasons.push("Final output is below the configured minimum");
  if (profitability.grossProfitToken <= 0n) reasons.push("Final output does not cover full Aave repayment");
  if (!profitability.meetsMinimumNetProfit) reasons.push("Estimated net USD profit is below the configured threshold");

  return {
    structurallyValid: true,
    rawReturnDelta: candidate.grossReturnDelta,
    profitability,
    eligible: profitability.eligible,
    reasons,
  };
}
