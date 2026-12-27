import type { BaseUniswapQuote } from "./baseUniswapQuote";
import { evaluateProfitability, type ProfitabilityResult } from "./profitability";

export interface BaseRoundTripInput {
  borrowedToken: string;
  borrowedAmount: bigint;
  repaymentAmount: bigint;
  firstLeg: BaseUniswapQuote;
  secondLeg: BaseUniswapQuote;
  minimumReturnAmount: bigint;
  gasUnits: bigint;
  maxFeePerGasWei: bigint;
  nativeTokenUsdE8: bigint;
  borrowedTokenUsdE8: bigint;
  borrowedTokenDecimals: number;
  quoteBlockNumber: number;
  currentBlockNumber: number;
  maxQuoteAgeBlocks: number;
  minimumNetProfitUsdE8: bigint;
}

export interface BaseRoundTripResult {
  structurallyValid: boolean;
  firstLegOutput: bigint;
  finalOutput: bigint;
  grossProfitToken: bigint;
  profitability: ProfitabilityResult;
}

/**
 * Evaluates a two-leg same-token round trip using two block-coherent Base
 * Uniswap V3 quote snapshots. This is a route-screening primitive, not a
 * multi-venue arbitrage detector or transaction simulator. The supplied
 * repaymentAmount must include Aave principal plus premium.
 */
export function evaluateBaseRoundTrip(input: BaseRoundTripInput): BaseRoundTripResult {
  if (input.borrowedAmount <= 0n) throw new RangeError("borrowedAmount must be greater than zero");
  if (input.repaymentAmount < 0n) throw new RangeError("repaymentAmount cannot be negative");
  if (input.minimumReturnAmount < 0n) throw new RangeError("minimumReturnAmount cannot be negative");

  const normalize = (address: string) => address.toLowerCase();
  const borrowed = normalize(input.borrowedToken);
  const structurallyValid =
    input.firstLeg.chainId === 8453 &&
    input.secondLeg.chainId === 8453 &&
    normalize(input.firstLeg.tokenIn) === borrowed &&
    input.firstLeg.amountIn === input.borrowedAmount &&
    normalize(input.firstLeg.tokenOut) === normalize(input.secondLeg.tokenIn) &&
    input.secondLeg.amountIn === input.firstLeg.amountOut &&
    normalize(input.secondLeg.tokenOut) === borrowed &&
    input.firstLeg.blockNumber === input.secondLeg.blockNumber &&
    input.firstLeg.blockHash.toLowerCase() === input.secondLeg.blockHash.toLowerCase() &&
    input.firstLeg.blockNumber === input.quoteBlockNumber;

  if (!structurallyValid) {
    throw new Error("Round-trip quotes must form a continuous Base route at the same block and return to the borrowed token");
  }

  const profitability = evaluateProfitability({
    quotedOutput: input.secondLeg.amountOut,
    minimumOutput: input.minimumReturnAmount,
    repaymentAmount: input.repaymentAmount,
    gasUnits: input.gasUnits,
    maxFeePerGasWei: input.maxFeePerGasWei,
    nativeTokenUsdE8: input.nativeTokenUsdE8,
    profitTokenUsdE8: input.borrowedTokenUsdE8,
    profitTokenDecimals: input.borrowedTokenDecimals,
    quoteBlockNumber: input.quoteBlockNumber,
    currentBlockNumber: input.currentBlockNumber,
    maxQuoteAgeBlocks: input.maxQuoteAgeBlocks,
    minimumNetProfitUsdE8: input.minimumNetProfitUsdE8,
  });

  return {
    structurallyValid,
    firstLegOutput: input.firstLeg.amountOut,
    finalOutput: input.secondLeg.amountOut,
    grossProfitToken: profitability.grossProfitToken,
    profitability,
  };
}
