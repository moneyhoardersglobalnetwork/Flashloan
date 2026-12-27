import { expect } from "chai";
import { evaluateBaseCrossVenueCandidate } from "../src/engine/baseCrossVenueProfitability";
import type { BaseCrossVenueCandidate } from "../src/engine/baseCrossVenueScanner";
import type { BaseUniswapQuote } from "../src/engine/baseUniswapQuote";
import type { BaseAerodromeQuote } from "../src/engine/baseAerodromeQuote";

const WETH = "0x4200000000000000000000000000000000000006";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const HASH = "0x" + "ab".repeat(32);

function makeCandidate(finalOutput: bigint): BaseCrossVenueCandidate {
  const firstLeg: BaseUniswapQuote = {
    chainId: 8453, tokenIn: WETH, tokenOut: USDC, amountIn: 1_000_000_000_000_000n,
    amountOut: 2_000_000n, fee: 500, gasEstimate: 90_000n, blockNumber: 100,
    blockHash: HASH, blockTimestamp: 1_800_000_000,
    quoter: "0x0000000000000000000000000000000000000001",
  };
  const secondLeg: BaseAerodromeQuote = {
    chainId: 8453, venue: "aerodrome-v2", tokenIn: USDC, tokenOut: WETH,
    amountIn: firstLeg.amountOut, amountOut: finalOutput, stable: false,
    pool: "0x0000000000000000000000000000000000000002",
    factory: "0x0000000000000000000000000000000000000003",
    router: "0x0000000000000000000000000000000000000004",
    blockNumber: 100, blockHash: HASH, blockTimestamp: 1_800_000_000,
  };
  return {
    id: "uni-to-aero", intermediateToken: USDC,
    firstVenue: "uniswap-v3", secondVenue: "aerodrome-v2",
    firstLeg, secondLeg, finalAmountOut: finalOutput,
    grossReturnDelta: finalOutput - firstLeg.amountIn,
    blockNumber: 100, blockHash: HASH,
  };
}

const base = {
  candidate: makeCandidate(1_020_000_000_000_000n),
  borrowedToken: WETH,
  borrowedAmount: 1_000_000_000_000_000n,
  repaymentAmount: 1_001_000_000_000_000n,
  minimumOutput: 1_010_000_000_000_000n,
  gasUnits: 100_000n,
  maxFeePerGasWei: 10_000_000n,
  nativeTokenUsdE8: 300_000_000_000n,
  profitTokenUsdE8: 300_000_000_000n,
  profitTokenDecimals: 18,
  currentBlockNumber: 101,
  maxQuoteAgeBlocks: 2,
  minimumNetProfitUsdE8: 1n,
};

describe("Base cross-venue candidate profitability gate", function () {
  it("evaluates a structurally valid candidate after full repayment and gas", function () {
    const result = evaluateBaseCrossVenueCandidate(base);
    expect(result.structurallyValid).to.equal(true);
    expect(result.rawReturnDelta).to.equal(20_000_000_000_000n);
    expect(result.profitability.grossProfitToken).to.equal(19_000_000_000_000n);
    expect(result.eligible).to.equal(true);
    expect(result.reasons).to.deep.equal([]);
  });

  it("rejects a raw positive spread when the Aave repayment consumes it", function () {
    const result = evaluateBaseCrossVenueCandidate({
      ...base,
      candidate: makeCandidate(1_000_500_000_000_000n),
      repaymentAmount: 1_001_000_000_000_000n,
    });
    expect(result.rawReturnDelta > 0n).to.equal(true);
    expect(result.profitability.grossProfitToken < 0n).to.equal(true);
    expect(result.eligible).to.equal(false);
    expect(result.reasons).to.include("Final output does not cover full Aave repayment");
  });

  it("rejects a candidate whose estimated gas erases net profit", function () {
    const result = evaluateBaseCrossVenueCandidate({
      ...base,
      maxFeePerGasWei: 1_000_000_000_000n,
    });
    expect(result.profitability.netProfitUsdE8 < 0n).to.equal(true);
    expect(result.eligible).to.equal(false);
  });

  it("rejects stale snapshots and output below the minimum", function () {
    const stale = evaluateBaseCrossVenueCandidate({ ...base, currentBlockNumber: 104 });
    expect(stale.eligible).to.equal(false);
    expect(stale.reasons).to.include("Quote snapshot is stale or from a future block");

    const belowMinimum = evaluateBaseCrossVenueCandidate({
      ...base,
      minimumOutput: 1_021_000_000_000_000n,
    });
    expect(belowMinimum.eligible).to.equal(false);
    expect(belowMinimum.reasons).to.include("Final output is below the configured minimum");
  });

  it("rejects inconsistent candidate metadata instead of trusting scanner fields", function () {
    expect(() => evaluateBaseCrossVenueCandidate({
      ...base,
      candidate: { ...base.candidate, grossReturnDelta: 99n },
    })).to.throw("continuous Base round trip");
  });

  it("requires repayment to include at least the borrowed principal", function () {
    expect(() => evaluateBaseCrossVenueCandidate({
      ...base,
      repaymentAmount: base.borrowedAmount - 1n,
    })).to.throw("at least the borrowed principal");
  });

  it("rejects a candidate whose declared intermediate token differs from the quoted route", function () {
    expect(() => evaluateBaseCrossVenueCandidate({
      ...base,
      candidate: { ...base.candidate, intermediateToken: WETH },
    })).to.throw("continuous Base round trip");
  });

  it("rejects venue labels that do not match the underlying quote snapshots", function () {
    expect(() => evaluateBaseCrossVenueCandidate({
      ...base,
      candidate: { ...base.candidate, firstVenue: "aerodrome-v2" },
    })).to.throw("continuous Base round trip");

    expect(() => evaluateBaseCrossVenueCandidate({
      ...base,
      candidate: { ...base.candidate, secondVenue: "uniswap-v3" },
    })).to.throw("continuous Base round trip");
  });
});
