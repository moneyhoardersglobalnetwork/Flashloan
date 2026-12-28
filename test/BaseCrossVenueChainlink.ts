import { expect } from "chai";
import {
  BASE_SEQUENCER_UPTIME_FEED,
  type BaseSequencerUptimeReader,
} from "../src/engine/baseSequencerUptime";
import {
  evaluateBaseCrossVenueCandidateWithChainlink,
  type BaseUsdPriceReader,
} from "../src/engine/baseCrossVenueChainlink";

const WETH = "0x4200000000000000000000000000000000000006";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const HASH = "0x" + "ab".repeat(32);
const NATIVE_FEED = "0x0000000000000000000000000000000000000011";
const TOKEN_FEED = "0x0000000000000000000000000000000000000022";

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

const input = {
  candidate,
  borrowedToken: WETH,
  borrowedAmount: 1_000_000_000_000_000n,
  repaymentAmount: 1_001_000_000_000_000n,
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

function price(feedAddress: string, priceUsdE8: bigint, roundingMode: "down" | "up" = "down") {
  return {
    chainId: 8453 as const,
    feedAddress,
    priceUsdE8,
    roundingMode,
    feedDecimals: 8,
    roundId: 1n,
    updatedAt: 1_800_000_000,
    ageSeconds: 0,
    blockNumber: 100,
    blockHash: HASH,
    blockTimestamp: 1_800_000_000,
  };
}

async function expectFailure(promise: Promise<unknown>, expectedMessage: string): Promise<void> {
  try {
    await promise;
    throw new Error("Expected promise to reject");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    expect(message).to.include(expectedMessage);
  }
}

function readerFor(
  native = price(NATIVE_FEED, 300_000_000_000n),
  token = price(TOKEN_FEED, 300_000_000_000n),
): BaseUsdPriceReader {
  return async (request) => {
    const snapshot = request.feedAddress === NATIVE_FEED ? native : token;
    return { ...snapshot, roundingMode: request.roundingMode ?? "down" };
  };
}


function sequencerReader(overrides: Partial<Awaited<ReturnType<BaseSequencerUptimeReader>>> = {}): BaseSequencerUptimeReader {
  return async () => ({
    chainId: 8453,
    feedAddress: BASE_SEQUENCER_UPTIME_FEED,
    blockNumber: 100,
    blockHash: HASH,
    blockTimestamp: 1_800_000_000,
    roundId: 2n,
    answer: 0n,
    startedAt: 1_799_996_000,
    answeredInRound: 2n,
    ...overrides,
  });
}

describe("Base cross-venue Chainlink profitability integration", function () {
  it("reads both USD feeds at the route block and applies their normalized prices", async function () {
    const requests: Array<{ feedAddress: string; blockNumber?: number; roundingMode?: "down" | "up" }> = [];
    const reader: BaseUsdPriceReader = async (request) => {
      requests.push({
        feedAddress: request.feedAddress,
        blockNumber: request.blockNumber,
        roundingMode: request.roundingMode,
      });
      return request.feedAddress === NATIVE_FEED
        ? price(NATIVE_FEED, 300_000_000_000n, request.roundingMode)
        : price(TOKEN_FEED, 300_000_000_000n, request.roundingMode);
    };
    const result = await evaluateBaseCrossVenueCandidateWithChainlink(input, reader, sequencerReader());
    expect(result.eligible).to.equal(true);
    expect(requests).to.have.length(2);
    expect(requests.every((request) => request.blockNumber === candidate.blockNumber)).to.equal(true);
    expect(requests.find((request) => request.feedAddress === NATIVE_FEED)?.roundingMode).to.equal("up");
    expect(requests.find((request) => request.feedAddress === TOKEN_FEED)?.roundingMode).to.equal("down");
  });

  it("rejects a price snapshot from a different block hash", async function () {
    const bad = { ...price(TOKEN_FEED, 300_000_000_000n), blockHash: "0x" + "cd".repeat(32) };
    await expectFailure(
      evaluateBaseCrossVenueCandidateWithChainlink(input, readerFor(undefined, bad), sequencerReader()),
      "does not match the candidate quote block",
    );
  });

  it("rejects a feed snapshot whose address differs from explicit configuration", async function () {
    const bad = price("0x0000000000000000000000000000000000000033", 300_000_000_000n);
    await expectFailure(
      evaluateBaseCrossVenueCandidateWithChainlink(input, readerFor(undefined, bad), sequencerReader()),
      "does not match the configured feed",
    );
  });

  it("rejects a non-positive feed price", async function () {
    await expectFailure(
      evaluateBaseCrossVenueCandidateWithChainlink(
        input,
        readerFor(price(NATIVE_FEED, 0n), price(TOKEN_FEED, 300_000_000_000n)),
        sequencerReader(),
      ),
      "must be positive",
    );
  });

  it("rejects feed snapshots from another chain", async function () {
    const bad = { ...price(NATIVE_FEED, 300_000_000_000n), chainId: 1 as 8453 };
    await expectFailure(
      evaluateBaseCrossVenueCandidateWithChainlink(input, readerFor(bad), sequencerReader()),
      "not from Base",
    );
  });
  it("rejects evaluation while the Base sequencer is down", async function () {
    await expectFailure(
      evaluateBaseCrossVenueCandidateWithChainlink(input, readerFor(), sequencerReader({ answer: 1n })),
      "Base sequencer is down",
    );
  });

  it("rejects evaluation during the one-hour sequencer recovery grace period", async function () {
    await expectFailure(
      evaluateBaseCrossVenueCandidateWithChainlink(
        input, readerFor(), sequencerReader({ startedAt: 1_799_996_401 }),
      ),
      "grace period has not elapsed",
    );
  });

  it("rejects sequencer data from a different block snapshot", async function () {
    await expectFailure(
      evaluateBaseCrossVenueCandidateWithChainlink(
        input, readerFor(), sequencerReader({ blockHash: "0x" + "cd".repeat(32) }),
      ),
      "does not match the candidate quote block",
    );
  });

  it("rejects an incomplete sequencer round", async function () {
    await expectFailure(
      evaluateBaseCrossVenueCandidateWithChainlink(
        input, readerFor(), sequencerReader({ answeredInRound: 1n }),
      ),
      "round is incomplete",
    );
  });

});
