import { quoteBaseUniswapV3ExactInput, type BaseUniswapQuote } from "./baseUniswapQuote";
import { quoteBaseAerodromeExactInput, type BaseAerodromeQuote } from "./baseAerodromeQuote";
import { evaluateProfitability, type ProfitabilityResult } from "./profitability";

export type BaseRouteQuote = BaseUniswapQuote | BaseAerodromeQuote;

export interface FetchBaseRoundTripQuotesInput {
  rpcUrl: string;
  borrowedToken: string;
  intermediateToken: string;
  borrowedAmount: bigint;
  firstFee: 100 | 500 | 3000 | 10000;
  secondFee: 100 | 500 | 3000 | 10000;
}

export async function fetchBaseRoundTripQuotes(
  input: FetchBaseRoundTripQuotesInput,
): Promise<{ firstLeg: BaseUniswapQuote; secondLeg: BaseUniswapQuote }> {
  const firstLeg = await quoteBaseUniswapV3ExactInput({
    rpcUrl: input.rpcUrl,
    tokenIn: input.borrowedToken,
    tokenOut: input.intermediateToken,
    amountIn: input.borrowedAmount,
    fee: input.firstFee,
  });
  const secondLeg = await quoteBaseUniswapV3ExactInput({
    rpcUrl: input.rpcUrl,
    tokenIn: input.intermediateToken,
    tokenOut: input.borrowedToken,
    amountIn: firstLeg.amountOut,
    fee: input.secondFee,
    blockNumber: firstLeg.blockNumber,
  });
  if (secondLeg.blockHash.toLowerCase() !== firstLeg.blockHash.toLowerCase()) {
    throw new Error("Base chain reorganized between route quotes; discard and retry");
  }
  return { firstLeg, secondLeg };
}

export interface FetchBaseCrossVenueRoundTripQuotesInput {
  rpcUrl: string;
  borrowedToken: string;
  intermediateToken: string;
  borrowedAmount: bigint;
  uniswapFee: 100 | 500 | 3000 | 10000;
  aerodromeStable: boolean;
}

/**
 * Quotes WETH/asset/WETH across independent venues: Uniswap V3 first,
 * Aerodrome V2 second. Both legs are read-only and pinned to the same block.
 */
export async function fetchBaseCrossVenueRoundTripQuotes(
  input: FetchBaseCrossVenueRoundTripQuotesInput,
): Promise<{ firstLeg: BaseUniswapQuote; secondLeg: BaseAerodromeQuote }> {
  const firstLeg = await quoteBaseUniswapV3ExactInput({
    rpcUrl: input.rpcUrl,
    tokenIn: input.borrowedToken,
    tokenOut: input.intermediateToken,
    amountIn: input.borrowedAmount,
    fee: input.uniswapFee,
  });
  const secondLeg = await quoteBaseAerodromeExactInput({
    rpcUrl: input.rpcUrl,
    tokenIn: input.intermediateToken,
    tokenOut: input.borrowedToken,
    amountIn: firstLeg.amountOut,
    stable: input.aerodromeStable,
    blockNumber: firstLeg.blockNumber,
  });
  if (secondLeg.blockHash.toLowerCase() !== firstLeg.blockHash.toLowerCase()) {
    throw new Error("Base chain reorganized between cross-venue quotes; discard and retry");
  }
  return { firstLeg, secondLeg };
}

export interface BaseRoundTripInput {
  borrowedToken: string;
  borrowedAmount: bigint;
  repaymentAmount: bigint;
  firstLeg: BaseRouteQuote;
  secondLeg: BaseRouteQuote;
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
 * Evaluates a two-leg, block-coherent Base round trip. The legs may use
 * different supported venues. This is still a quote-based screen, not an
 * execution simulator or guarantee of executable profitability. The supplied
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
