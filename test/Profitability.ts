import { expect } from "chai";
import { evaluateProfitability, type ProfitabilityInput } from "../src/engine/profitability";

const baseInput: ProfitabilityInput = {
  quotedOutput: 1_020_000n,
  minimumOutput: 1_010_000n,
  repaymentAmount: 1_000_000n,
  gasUnits: 100_000n,
  maxFeePerGasWei: 10_000_000n,
  nativeTokenUsdE8: 300_000_000_000n,
  profitTokenUsdE8: 100_000_000n,
  profitTokenDecimals: 6,
  quoteBlockNumber: 100,
  currentBlockNumber: 102,
  maxQuoteAgeBlocks: 3,
  minimumNetProfitUsdE8: 1_000_000n,
};

describe("route profitability calculator", function () {
  it("includes repayment, gas, and quote freshness in the eligibility decision", function () {
    const result = evaluateProfitability(baseInput);
    expect(result.quoteFresh).to.equal(true);
    expect(result.outputMeetsMinimum).to.equal(true);
    expect(result.grossProfitToken).to.equal(20_000n);
    expect(result.estimatedGasCostWei).to.equal(1_000_000_000_000n);
    expect(result.netProfitUsdE8).to.equal(1_700_000n);
    expect(result.eligible).to.equal(true);
  });

  it("rejects a quote older than the configured block age", function () {
    const result = evaluateProfitability({ ...baseInput, currentBlockNumber: 104 });
    expect(result.quoteFresh).to.equal(false);
    expect(result.eligible).to.equal(false);
  });

  it("rejects a quote from a future block", function () {
    const result = evaluateProfitability({ ...baseInput, quoteBlockNumber: 103 });
    expect(result.quoteFresh).to.equal(false);
    expect(result.eligible).to.equal(false);
  });

  it("rejects output below the caller's minimum", function () {
    const result = evaluateProfitability({ ...baseInput, quotedOutput: 1_005_000n });
    expect(result.outputMeetsMinimum).to.equal(false);
    expect(result.eligible).to.equal(false);
  });

  it("rejects a route that cannot cover flash-loan repayment", function () {
    const result = evaluateProfitability({ ...baseInput, quotedOutput: 999_999n });
    expect(result.grossProfitToken).to.equal(-1n);
    expect(result.eligible).to.equal(false);
  });

  it("rejects a route whose gas cost erases its gross profit", function () {
    const result = evaluateProfitability({ ...baseInput, maxFeePerGasWei: 1_000_000_000_000n });
    expect(result.netProfitUsdE8 < 0n).to.equal(true);
    expect(result.eligible).to.equal(false);
  });

  it("rounds fractional gas-cost USD units up instead of understating cost", function () {
    const result = evaluateProfitability({
      ...baseInput,
      gasUnits: 1n,
      maxFeePerGasWei: 1n,
      nativeTokenUsdE8: 1n,
    });
    expect(result.estimatedGasCostUsdE8).to.equal(1n);
  });

  it("rejects unsupported token decimal precision", function () {
    expect(() => evaluateProfitability({ ...baseInput, profitTokenDecimals: 37 })).to.throw(RangeError);
  });

  it("rejects negative monetary inputs", function () {
    expect(() => evaluateProfitability({ ...baseInput, repaymentAmount: -1n })).to.throw(RangeError);
  });
});
