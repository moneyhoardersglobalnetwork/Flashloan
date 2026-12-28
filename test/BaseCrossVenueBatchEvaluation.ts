import { expect } from "chai";
import {
  evaluateBaseCrossVenueCandidateBatch,
  type BaseCandidateEvaluator,
} from "../src/engine/baseCrossVenueBatchEvaluation";
import type { BaseCrossVenueCandidate } from "../src/engine/baseCrossVenueScanner";
import type { BaseProtocolDataEvaluation } from "../src/engine/baseCrossVenueMarketData";
import type { BaseUniswapQuote } from "../src/engine/baseUniswapQuote";
import type { BaseAerodromeQuote } from "../src/engine/baseAerodromeQuote";

const WETH = "0x4200000000000000000000000000000000000006";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const HASH = "0x" + "ab".repeat(32);

function candidate(id: string, finalOutput: bigint, blockNumber = 100, blockHash = HASH): BaseCrossVenueCandidate {
  const firstLeg: BaseUniswapQuote = {
    chainId: 8453, tokenIn: WETH, tokenOut: USDC, amountIn: 1_000_000_000_000_000n,
    amountOut: 2_000_000n, fee: 500, gasEstimate: 90_000n, blockNumber,
    blockHash, blockTimestamp: 1_800_000_000,
    quoter: "0x0000000000000000000000000000000000000001",
  };
  const secondLeg: BaseAerodromeQuote = {
    chainId: 8453, venue: "aerodrome-v2", tokenIn: USDC, tokenOut: WETH,
    amountIn: firstLeg.amountOut, amountOut: finalOutput, stable: false,
    pool: "0x0000000000000000000000000000000000000002",
    factory: "0x0000000000000000000000000000000000000003",
    router: "0x0000000000000000000000000000000000000004",
    blockNumber, blockHash, blockTimestamp: 1_800_000_000,
  };
  return {
    id, intermediateToken: USDC, firstVenue: "uniswap-v3", secondVenue: "aerodrome-v2",
    firstLeg, secondLeg, finalAmountOut: finalOutput,
    grossReturnDelta: finalOutput - firstLeg.amountIn,
    blockNumber, blockHash,
  };
}

function evaluation(netUsd: bigint, eligible: boolean): BaseProtocolDataEvaluation {
  return {
    evaluation: {
      structurallyValid: true,
      rawReturnDelta: 1n,
      eligible,
      reasons: [],
      profitability: {
        quoteFresh: true, outputMeetsMinimum: true, grossProfitToken: 1n,
        grossProfitUsdE8: netUsd, estimatedGasCostWei: 1n,
        estimatedGasCostUsdE8: 0n, netProfitUsdE8: netUsd,
        meetsMinimumNetProfit: eligible, eligible,
      },
    },
    aave: {
      chainId: 8453, addressesProviderAddress: "0x0000000000000000000000000000000000000005",
      poolAddress: "0x0000000000000000000000000000000000000006",
      premiumBps: 9n, blockNumber: 100, blockHash: HASH, blockTimestamp: 1_800_000_000,
    },
    premiumAmount: 1n,
    repaymentAmount: 2n,
  };
}

const sharedInput = {
  rpcUrl: "https://base.example.invalid",
  borrowedToken: WETH,
  borrowedAmount: 1_000_000_000_000_000n,
  currentBlockNumber: 101,
  maxQuoteAgeBlocks: 3,
  minimumOutput: 1n,
  gasUnits: 100_000n,
  maxFeePerGasWei: 10n,
  profitTokenDecimals: 18,
  minimumNetProfitUsdE8: 1n,
  nativeUsdFeedAddress: "0x0000000000000000000000000000000000000007",
  profitTokenUsdFeedAddress: "0x0000000000000000000000000000000000000008",
  nativeUsdMaxAgeSeconds: 3600,
  profitTokenUsdMaxAgeSeconds: 3600,
};

describe("Base cross-venue batch profitability evaluation", function () {
  it("ranks eligible routes by estimated net USD profit, not raw spread", async function () {
    const candidates = [candidate("raw-best", 1_090n), candidate("net-best", 1_050n), candidate("ineligible", 1_200n)];
    const evaluator: BaseCandidateEvaluator = async ({ candidate: item }) => {
      if (item.id === "raw-best") return evaluation(400n, true);
      if (item.id === "net-best") return evaluation(700n, true);
      return evaluation(9_000n, false);
    };
    const result = await evaluateBaseCrossVenueCandidateBatch(
      { ...sharedInput, candidates }, { evaluator },
    );
    expect(result.evaluatedCount).to.equal(3);
    expect(result.failedCount).to.equal(0);
    expect(result.ranked.map(item => item.candidate.id)).to.deep.equal([
      "net-best", "raw-best", "ineligible",
    ]);
  });

  it("isolates one candidate read failure and retains the other evaluations", async function () {
    const evaluator: BaseCandidateEvaluator = async ({ candidate: item }) => {
      if (item.id === "rpc-failure") throw new Error("feed read failed");
      return evaluation(10n, true);
    };
    const result = await evaluateBaseCrossVenueCandidateBatch(
      { ...sharedInput, candidates: [candidate("rpc-failure", 1_020n), candidate("good", 1_030n)] },
      { evaluator },
    );
    expect(result.evaluatedCount).to.equal(1);
    expect(result.failedCount).to.equal(1);
    expect(result.ranked[0].candidate.id).to.equal("good");
    expect(result.ranked[1].status).to.equal("failed");
    if (result.ranked[1].status === "failed") expect(result.ranked[1].reason).to.equal("feed read failed");
  });

  it("rejects candidates from different block snapshots", async function () {
    const evaluator: BaseCandidateEvaluator = async () => evaluation(1n, true);
    let error: unknown;
    try {
      await evaluateBaseCrossVenueCandidateBatch({
        ...sharedInput,
        candidates: [candidate("block-a", 1_020n), candidate("block-b", 1_030n, 101)],
      }, { evaluator });
    } catch (cause) {
      error = cause;
    }
    expect(error).to.be.instanceOf(Error);
    expect((error as Error).message).to.contain("share one pinned block");
  });

  it("never exceeds the configured concurrent route-evaluation limit", async function () {
    let active = 0;
    let maximumActive = 0;
    const evaluator: BaseCandidateEvaluator = async () => {
      active += 1;
      maximumActive = Math.max(maximumActive, active);
      await new Promise(resolve => setTimeout(resolve, 2));
      active -= 1;
      return evaluation(10n, true);
    };
    const candidates = Array.from({ length: 7 }, (_, index) => candidate("route-" + index, 1_020n));
    const result = await evaluateBaseCrossVenueCandidateBatch(
      { ...sharedInput, candidates, concurrency: 2 }, { evaluator },
    );
    expect(result.evaluatedCount).to.equal(7);
    expect(maximumActive).to.equal(2);
  });

  it("rejects more than 32 candidates and invalid concurrency", async function () {
    const evaluator: BaseCandidateEvaluator = async () => evaluation(1n, true);
    const tooMany = Array.from({ length: 33 }, (_, index) => candidate(String(index), 1_020n));
    let countError: unknown;
    try {
      await evaluateBaseCrossVenueCandidateBatch({ ...sharedInput, candidates: tooMany }, { evaluator });
    } catch (cause) {
      countError = cause;
    }
    expect((countError as Error).message).to.contain("one and 32");

    let concurrencyError: unknown;
    try {
      await evaluateBaseCrossVenueCandidateBatch({
        ...sharedInput, candidates: [candidate("one", 1_020n)], concurrency: 4,
      }, { evaluator });
    } catch (cause) {
      concurrencyError = cause;
    }
    expect((concurrencyError as Error).message).to.contain("between one and three");
  });
});
