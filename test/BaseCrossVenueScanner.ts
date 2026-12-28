import { expect } from "chai";
import {
  rankBaseCrossVenueCandidates,
  summarizeBaseScanError,
  validateBaseCrossVenueScanRequest,
  type BaseCrossVenueCandidate,
} from "../src/engine/baseCrossVenueScanner";
import type { BaseUniswapQuote } from "../src/engine/baseUniswapQuote";
import type { BaseAerodromeQuote } from "../src/engine/baseAerodromeQuote";

const WETH = "0x4200000000000000000000000000000000000006";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const HASH = "0x" + "ab".repeat(32);

function candidate(id: string, delta: bigint): BaseCrossVenueCandidate {
  const first: BaseUniswapQuote = {
    chainId: 8453, tokenIn: WETH, tokenOut: USDC, amountIn: 100n, amountOut: 200n,
    fee: 500, gasEstimate: 1n, blockNumber: 10, blockHash: HASH, blockTimestamp: 1,
    quoter: "0x0000000000000000000000000000000000000001",
  };
  const second: BaseAerodromeQuote = {
    chainId: 8453, venue: "aerodrome-v2", tokenIn: USDC, tokenOut: WETH, amountIn: 200n,
    amountOut: 100n + delta, stable: false, pool: "0x0000000000000000000000000000000000000002",
    factory: "0x0000000000000000000000000000000000000003",
    router: "0x0000000000000000000000000000000000000004",
    blockNumber: 10, blockHash: HASH, blockTimestamp: 1,
  };
  return {
    id, intermediateToken: USDC, firstVenue: "uniswap-v3", secondVenue: "aerodrome-v2",
    firstLeg: first, secondLeg: second, finalAmountOut: second.amountOut,
    grossReturnDelta: delta, blockNumber: 10, blockHash: HASH,
  };
}

describe("Base cross-venue scanner validation and ranking", function () {
  const base = {
    rpcUrl: "https://base.example/rpc",
    borrowedToken: WETH,
    borrowedAmount: 100n,
    intermediateTokens: [USDC],
  };

  it("normalizes the borrowed and intermediate tokens and applies bounded defaults", function () {
    const value = validateBaseCrossVenueScanRequest({
      ...base, borrowedToken: WETH.toLowerCase(), intermediateTokens: [USDC.toLowerCase()],
    });
    expect(value.borrowedToken).to.equal(WETH);
    expect(value.intermediateTokens).to.deep.equal([USDC]);
    expect(value.feeTiers).to.deep.equal([500, 3000]);
    expect(value.poolTypes).to.deep.equal([false, true]);
    expect(value.concurrency).to.equal(2);
  });

  it("rejects more than four intermediate tokens", function () {
    expect(() => validateBaseCrossVenueScanRequest({
      ...base, intermediateTokens: [USDC, WETH, USDC, WETH, USDC],
    })).to.throw("one and four");
  });

  it("rejects duplicate or borrowed-token intermediate addresses", function () {
    expect(() => validateBaseCrossVenueScanRequest({
      ...base, intermediateTokens: [USDC, USDC],
    })).to.throw("unique");
    expect(() => validateBaseCrossVenueScanRequest({
      ...base, intermediateTokens: [WETH],
    })).to.throw("cannot equal");
  });

  it("caps fee tiers, pool types, and concurrency", function () {
    expect(() => validateBaseCrossVenueScanRequest({ ...base, uniswapFeeTiers: [100, 500, 3000] })).to.throw("one or two");
    expect(() => validateBaseCrossVenueScanRequest({ ...base, aerodromePoolTypes: [false, true, false] })).to.throw("one or two");
    expect(() => validateBaseCrossVenueScanRequest({ ...base, concurrency: 4 })).to.throw("between one and three");
  });

  it("redacts RPC endpoint credentials and bounds displayed failure text", function () {
    const error = new Error("request failed at https://base.example/rpc?api-key=super-secret-token&project_id=private");
    const summary = summarizeBaseScanError(error);
    expect(summary).to.include("[RPC endpoint]");
    expect(summary).not.to.include("super-secret-token");
    expect(summary).not.to.include("private");
    expect(summarizeBaseScanError(new Error("api-key=standalone-secret Bearer abc.def.ghi"))).to.equal("api-key=[redacted] Bearer [redacted]");
    expect(summarizeBaseScanError(new Error("x".repeat(400)))).to.have.length(240);
    expect(summarizeBaseScanError("")).to.equal("Quote attempt failed");
  });

  it("ranks candidates by gross return delta without mutating the input", function () {
    const items = [candidate("b", 2n), candidate("a", 5n), candidate("c", -1n)];
    const ranked = rankBaseCrossVenueCandidates(items);
    expect(ranked.map((item) => item.id)).to.deep.equal(["a", "b", "c"]);
    expect(items.map((item) => item.id)).to.deep.equal(["b", "a", "c"]);
  });

  it("uses a deterministic id tie-break for equal return deltas", function () {
    expect(rankBaseCrossVenueCandidates([
      candidate("z-route", 0n), candidate("a-route", 0n),
    ]).map((item) => item.id)).to.deep.equal(["a-route", "z-route"]);
  });
});
