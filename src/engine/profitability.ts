export interface ProfitabilityInput {
  quotedOutput: bigint;
  minimumOutput: bigint;
  repaymentAmount: bigint;
  gasUnits: bigint;
  maxFeePerGasWei: bigint;
  nativeTokenUsdE8: bigint;
  profitTokenUsdE8: bigint;
  profitTokenDecimals: number;
  quoteBlockNumber: number;
  currentBlockNumber: number;
  maxQuoteAgeBlocks: number;
  minimumNetProfitUsdE8: bigint;
}

export interface ProfitabilityResult {
  quoteFresh: boolean;
  outputMeetsMinimum: boolean;
  grossProfitToken: bigint;
  grossProfitUsdE8: bigint;
  estimatedGasCostWei: bigint;
  estimatedGasCostUsdE8: bigint;
  netProfitUsdE8: bigint;
  meetsMinimumNetProfit: boolean;
  eligible: boolean;
}

const WEI_PER_ETH = 10n ** 18n;\n\nfunction divideRoundUp(numerator: bigint, denominator: bigint): bigint {\n  return numerator === 0n ? 0n : (numerator + denominator - 1n) / denominator;\n}

function assertNonNegative(name: string, value: bigint): void {
  if (value < 0n) throw new RangeError(`${name} cannot be negative`);
}

/**
 * Conservative single-route estimate only. The caller must supply a current,
 * independently sourced quote and a gas limit/fee ceiling. This function does
 * not discover routes, predict execution, or submit transactions.
 */
export function evaluateProfitability(input: ProfitabilityInput): ProfitabilityResult {
  assertNonNegative("quotedOutput", input.quotedOutput);
  assertNonNegative("minimumOutput", input.minimumOutput);
  assertNonNegative("repaymentAmount", input.repaymentAmount);
  assertNonNegative("gasUnits", input.gasUnits);
  assertNonNegative("maxFeePerGasWei", input.maxFeePerGasWei);
  assertNonNegative("nativeTokenUsdE8", input.nativeTokenUsdE8);
  assertNonNegative("profitTokenUsdE8", input.profitTokenUsdE8);
  assertNonNegative("minimumNetProfitUsdE8", input.minimumNetProfitUsdE8);

  if (!Number.isInteger(input.profitTokenDecimals) || input.profitTokenDecimals < 0 || input.profitTokenDecimals > 36) {
    throw new RangeError("profitTokenDecimals must be an integer between 0 and 36");
  }
  if (!Number.isSafeInteger(input.quoteBlockNumber) || !Number.isSafeInteger(input.currentBlockNumber)) {
    throw new RangeError("block numbers must be safe integers");
  }
  if (!Number.isSafeInteger(input.maxQuoteAgeBlocks) || input.maxQuoteAgeBlocks < 0) {
    throw new RangeError("maxQuoteAgeBlocks must be a non-negative safe integer");
  }

  const quoteAge = input.currentBlockNumber - input.quoteBlockNumber;
  const quoteFresh = quoteAge >= 0 && quoteAge <= input.maxQuoteAgeBlocks;
  const outputMeetsMinimum = input.quotedOutput >= input.minimumOutput;
  const grossProfitToken = input.quotedOutput - input.repaymentAmount;
  const tokenScale = 10n ** BigInt(input.profitTokenDecimals);
  const grossProfitUsdE8 = (grossProfitToken * input.profitTokenUsdE8) / tokenScale;
  const estimatedGasCostWei = input.gasUnits * input.maxFeePerGasWei;
  const estimatedGasCostUsdE8 = divideRoundUp(estimatedGasCostWei * input.nativeTokenUsdE8, WEI_PER_ETH);
  const netProfitUsdE8 = grossProfitUsdE8 - estimatedGasCostUsdE8;
  const meetsMinimumNetProfit = netProfitUsdE8 >= input.minimumNetProfitUsdE8;

  return {
    quoteFresh,
    outputMeetsMinimum,
    grossProfitToken,
    grossProfitUsdE8,
    estimatedGasCostWei,
    estimatedGasCostUsdE8,
    netProfitUsdE8,
    meetsMinimumNetProfit,
    eligible: quoteFresh && outputMeetsMinimum && grossProfitToken > 0n && meetsMinimumNetProfit,
  };
}
