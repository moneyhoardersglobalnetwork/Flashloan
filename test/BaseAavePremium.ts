import { expect } from "chai";
import {
  calculateAaveFlashLoanPremium,
  calculateBaseAaveFlashLoanRepayment,
  type BaseAaveFlashLoanPremium,
  type ReadBaseAaveFlashLoanPremiumRequest,
} from "../src/engine/baseAavePremium";
import {
  evaluateBaseCrossVenueCandidateWithProtocolData,
  type BaseAavePremiumReader,
} from "../src/engine/baseCrossVenueMarketData";
import type { BaseUsdPriceReader } from "../src/engine/baseCrossVenueChainlink";
import { BASE_SEQUENCER_UPTIME_FEED, type BaseSequencerUptimeReader } from "../src/engine/baseSequencerUptime";

const WETH = "0x4200000000000000000000000000000000000006";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const HASH = "0x" + "ab".repeat(32);
const NATIVE_FEED = "0x0000000000000000000000000000000000000011";
const TOKEN_FEED = "0x0000000000000000000000000000000000000022";

function snapshot(premiumBps = 9n): BaseAaveFlashLoanPremium {
  return {
    chainId: 8453,
    addressesProviderAddress: "0xe20fCBdBfFC4Dd138cE8b2E6FBb6CB49777ad64D",
    poolAddress: "0xA238Dd80C259a72e81d7e4664a9801593F98d1c5",
    premiumBps,
    blockNumber: 100,
    blockHash: HASH,
    blockTimestamp: 1_800_000_000,
  };
}

describe("Base Aave flash-loan premium", function () {
  it("uses Aave percentage math with half-up rounding", function () {
    expect(calculateAaveFlashLoanPremium(1_000_000n, 9n)).to.equal(900n);
    expect(calculateAaveFlashLoanPremium(1n, 5_000n)).to.equal(1n);
    expect(calculateAaveFlashLoanPremium(1n, 4_999n)).to.equal(0n);
  });

  it("calculates the full principal plus premium repayment", function () {
    expect(calculateBaseAaveFlashLoanRepayment(1_000_000n, 9n)).to.deep.equal({
      premiumAmount: 900n,
      repaymentAmount: 1_000_900n,
    });
  });

  it("rejects invalid amount and premium bounds", function () {
    expect(() => calculateAaveFlashLoanPremium(0n, 9n)).to.throw("greater than zero");
    expect(() => calculateAaveFlashLoanPremium(10n, -1n)).to.throw("between 0 and 10000");
    expect(() => calculateAaveFlashLoanPremium(10n, 10_001n)).to.throw("between 0 and 10000");
  });
});

function expectFailure(promise: Promise<unknown>, message: string): Promise<void> {
  return promise.then(
    () => { throw new Error("Expected operation to reject"); },
    (error: unknown) => {
      const actual = error instanceof Error ? error.message : String(error);
      expect(actual).to.include(message);
    },
  );
}

const candidate = {
  id: "uni-to-aero",
  intermediateToken: USDC,
  firstVenue: "uniswap-v3" as const,
  secondVenue: "aerodrome-v2" as const,
  firstLeg: {
    chainId: 8453 as const, tokenIn: WETH, tokenOut: USDC,
    amountIn: 1_000_000_000_000_000n, amountOut: 2_000_000n,
    fee: 500 as const, gasEstimate: 90_000n, blockNumber: 100,
    blockHash: HASH, blockTimestamp: 1_800_000_000,
    quoter: "0x0000000000000000000000000000000000000001",
  },
  secondLeg: {
    chainId: 8453 as const, venue: "aerodrome-v2" as const,
    tokenIn: USDC, tokenOut: WETH, amountIn: 2_000_000n,
    amountOut: 1_020_000_000_000_000n, stable: false,
    pool: "0x0000000000000000000000000000000000000002",
    factory: "0x0000000000000000000000000000000000000003",
    router: "0x0000000000000000000000000000000000000004",
    blockNumber: 100, blockHash: HASH, blockTimestamp: 1_800_000_000,
  },
  finalAmountOut: 1_020_000_000_000_000n,
  grossReturnDelta: 20_000_000_000_000n,
  blockNumber: 100,
  blockHash: HASH,
};

const evaluationInput = {
  candidate,
  borrowedToken: WETH,
  borrowedAmount: 1_000_000_000_000_000n,
  minimumOutput: 1_010_000_000_000_000n,
  gasUnits: 100_000n,
  maxFeePerGasWei: 10_000_000n,
  profitTokenDecimals: 18,
  currentBlockNumber: 101,
  maxQuoteAgeBlocks: 2,
  minimumNetProfitUsdE8: 1n,
  rpcUrl: "https://base.example.invalid",
  nativeUsdFeedAddress: NATIVE_FEED,
  profitTokenUsdFeedAddress: TOKEN_FEED,
  nativeUsdMaxAgeSeconds: 3_600,
  profitTokenUsdMaxAgeSeconds: 3_600,
};

function price(feedAddress: string, roundingMode: "down" | "up" = "down") {
  return {
    chainId: 8453 as const, feedAddress, priceUsdE8: 300_000_000_000n,
    roundingMode,
    feedDecimals: 8, roundId: 1n, updatedAt: 1_800_000_000, ageSeconds: 0,
    blockNumber: 100, blockHash: HASH, blockTimestamp: 1_800_000_000,
  };
}

const priceReader: BaseUsdPriceReader = async (request) =>
  price(request.feedAddress, request.roundingMode);

const sequencerReader: BaseSequencerUptimeReader = async () => ({
  chainId: 8453,
  feedAddress: BASE_SEQUENCER_UPTIME_FEED,
  blockNumber: 100,
  blockHash: HASH,
  blockTimestamp: 1_800_000_000,
  roundId: 2n,
  answer: 0n,
  startedAt: 1_799_996_000,
  answeredInRound: 2n,
});


describe("Base cross-venue protocol-data evaluation", function () {
  it("uses upward gas-price and downward proceeds-price rounding", async function () {
    const modes: Array<{ feedAddress: string; roundingMode?: "down" | "up" }> = [];
    const trackingReader: BaseUsdPriceReader = async (request) => {
      modes.push({ feedAddress: request.feedAddress, roundingMode: request.roundingMode });
      return price(request.feedAddress, request.roundingMode);
    };
    await evaluateBaseCrossVenueCandidateWithProtocolData(
      evaluationInput,
      { aavePremiumReader: async () => snapshot(), priceReader: trackingReader, sequencerReader },
    );
    expect(modes).to.deep.equal([
      { feedAddress: NATIVE_FEED, roundingMode: "up" },
      { feedAddress: TOKEN_FEED, roundingMode: "down" },
    ]);
  });

  it("uses the same-block Aave premium to derive full repayment before evaluation", async function () {
    const calls: ReadBaseAaveFlashLoanPremiumRequest[] = [];
    const aaveReader: BaseAavePremiumReader = async (request) => {
      calls.push(request);
      return snapshot(9n);
    };
    const result = await evaluateBaseCrossVenueCandidateWithProtocolData(
      evaluationInput, { aavePremiumReader: aaveReader, priceReader, sequencerReader },
    );
    expect(calls).to.have.length(1);
    expect(calls[0].blockNumber).to.equal(candidate.blockNumber);
    expect(result.premiumAmount).to.equal(900_000_000_000n);
    expect(result.repaymentAmount).to.equal(1_000_900_000_000_000n);
    expect(result.evaluation.profitability.grossProfitToken).to.equal(candidate.finalAmountOut - result.repaymentAmount);
  });

  it("rejects an Aave premium snapshot from a different block", async function () {
    const bad = { ...snapshot(), blockHash: "0x" + "cd".repeat(32) };
    await expectFailure(
      evaluateBaseCrossVenueCandidateWithProtocolData(
        evaluationInput, {
          aavePremiumReader: async () => bad,
          priceReader,
        },
      ),
      "does not match the candidate quote block",
    );
  });


  it("rejects an Aave premium snapshot from a different PoolAddressesProvider", async function () {
    const bad = { ...snapshot(), addressesProviderAddress: "0x0000000000000000000000000000000000000099" };
    await expectFailure(
      evaluateBaseCrossVenueCandidateWithProtocolData(
        evaluationInput, {
          aavePremiumReader: async () => bad,
          priceReader,
        },
      ),
      "does not match the configured PoolAddressesProvider",
    );
  });

  it("rejects an Aave premium snapshot from another chain", async function () {
    const bad = { ...snapshot(), chainId: 1 as 8453 };
    await expectFailure(
      evaluateBaseCrossVenueCandidateWithProtocolData(
        evaluationInput, {
          aavePremiumReader: async () => bad,
          priceReader,
        },
      ),
      "does not match the candidate quote block",
    );
  });
});
