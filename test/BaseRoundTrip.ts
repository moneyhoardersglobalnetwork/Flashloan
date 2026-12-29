import { expect } from "chai";
import { evaluateBaseRoundTrip, type BaseRoundTripInput } from "../src/engine/baseRoundTrip";
import type { BaseUniswapQuote } from "../src/engine/baseUniswapQuote";

const WETH = "0x4200000000000000000000000000000000000006";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const BLOCK_HASH = "0x" + "ab".repeat(32);

const firstLeg: BaseUniswapQuote = {
  chainId: 8453, tokenIn: WETH, tokenOut: USDC, amountIn: 1_000_000_000_000_000n,
  amountOut: 2_000_000n, fee: 500, gasEstimate: 90_000n, blockNumber: 100,
  blockHash: BLOCK_HASH, blockTimestamp: 1_800_000_000, quoter: "0x0000000000000000000000000000000000000001",
};
const secondLeg: BaseUniswapQuote = {
  chainId: 8453, tokenIn: USDC, tokenOut: WETH, amountIn: firstLeg.amountOut,
  amountOut: 1_010_000_000_000_000n, fee: 500, gasEstimate: 95_000n, blockNumber: 100,
  blockHash: BLOCK_HASH, blockTimestamp: 1_800_000_000, quoter: "0x0000000000000000000000000000000000000001",
};
const baseInput: BaseRoundTripInput = {
  borrowedToken: WETH,
  borrowedAmount: firstLeg.amountIn,
  repaymentAmount: 1_001_000_000_000_000n,
  firstLeg,
  secondLeg,
  minimumReturnAmount: 1_005_000_000_000_000n,
  gasUnits: 220_000n,
  maxFeePerGasWei: 1_000_000n,
  nativeTokenUsdE8: 300_000_000_000n,
  borrowedTokenUsdE8: 300_000_000_000n,
  borrowedTokenDecimals: 18,
  quoteBlockNumber: 100,
  currentBlockNumber: 101,
  maxQuoteAgeBlocks: 2,
  minimumNetProfitUsdE8: 1n,
};

describe("Base two-leg round-trip evaluator", function () {
  it("validates a continuous same-token route at one block and evaluates repayment", function () {
    const result = evaluateBaseRoundTrip(baseInput);
    expect(result.structurallyValid).to.equal(true);
    expect(result.firstLegOutput).to.equal(2_000_000n);
    expect(result.finalOutput).to.equal(secondLeg.amountOut);
    expect(result.grossProfitToken).to.equal(9_000_000_000_000n);
  });

  it("rejects a second leg that does not consume the first leg output", function () {
    expect(() => evaluateBaseRoundTrip({
      ...baseInput,
      secondLeg: { ...secondLeg, amountIn: secondLeg.amountIn + 1n },
    })).to.throw("continuous Base route");
  });

  it("rejects quotes from different blocks even when token continuity matches", function () {
    expect(() => evaluateBaseRoundTrip({
      ...baseInput,
      secondLeg: { ...secondLeg, blockNumber: 101, blockHash: "0x" + "cd".repeat(32) },
    })).to.throw("same block");
  });

  it("rejects a route that does not return to the borrowed token", function () {
    expect(() => evaluateBaseRoundTrip({
      ...baseInput,
      secondLeg: { ...secondLeg, tokenOut: USDC },
    })).to.throw("continuous Base route");
  });

  it("passes the final return amount through minimum-output and freshness gates", function () {
    const result = evaluateBaseRoundTrip({
      ...baseInput,
      minimumReturnAmount: secondLeg.amountOut + 1n,
    });
    expect(result.profitability.outputMeetsMinimum).to.equal(false);
    expect(result.profitability.eligible).to.equal(false);
  });

  it("accepts an Aerodrome return leg as a distinct second venue", function () {
    const aerodromeReturn = {
      chainId: 8453 as const,
      venue: "aerodrome-v2" as const,
      tokenIn: USDC,
      tokenOut: WETH,
      amountIn: firstLeg.amountOut,
      amountOut: secondLeg.amountOut,
      stable: false,
      pool: "0x0000000000000000000000000000000000000002",
      factory: "0x0000000000000000000000000000000000000003",
      router: "0x0000000000000000000000000000000000000004",
      blockNumber: 100,
      blockHash: BLOCK_HASH,
      blockTimestamp: 1_800_000_000,
    };
    const result = evaluateBaseRoundTrip({ ...baseInput, secondLeg: aerodromeReturn });
    expect(result.structurallyValid).to.equal(true);
    expect(result.finalOutput).to.equal(secondLeg.amountOut);
  });

});
