import { expect } from "chai";
import { assessBaseCrossVenueSnapshotQuality } from "../src/engine/baseSnapshotQuality";
import type { BaseCrossVenueCandidate, BaseCrossVenueScanResult } from "../src/engine/baseCrossVenueScanner";
import type { BaseUniswapQuote } from "../src/engine/baseUniswapQuote";
import type { BaseAerodromeQuote } from "../src/engine/baseAerodromeQuote";

const WETH = "0x4200000000000000000000000000000000000006";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const HASH = "0x" + "ab".repeat(32);

function makeCandidate(): BaseCrossVenueCandidate {
  const first: BaseUniswapQuote = {
    chainId: 8453, tokenIn: WETH, tokenOut: USDC, amountIn: 100n, amountOut: 200n,
    fee: 500, gasEstimate: 1n, blockNumber: 10, blockHash: HASH, blockTimestamp: 100,
    quoter: "0x0000000000000000000000000000000000000001",
  };
  const second: BaseAerodromeQuote = {
    chainId: 8453, venue: "aerodrome-v2", tokenIn: USDC, tokenOut: WETH,
    amountIn: 200n, amountOut: 105n, stable: false,
    pool: "0x0000000000000000000000000000000000000002",
    factory: "0x0000000000000000000000000000000000000003",
    router: "0x0000000000000000000000000000000000000004",
    blockNumber: 10, blockHash: HASH, blockTimestamp: 100,
  };
  return {
    id: "route-1", intermediateToken: USDC, firstVenue: "uniswap-v3",
    secondVenue: "aerodrome-v2", firstLeg: first, secondLeg: second,
    finalAmountOut: 105n, grossReturnDelta: 5n, blockNumber: 10, blockHash: HASH,
  };
}

function makeScan(): BaseCrossVenueScanResult {
  return {
    chainId: 8453, blockNumber: 10, blockHash: HASH, blockTimestamp: 100,
    candidates: [makeCandidate()], failures: [], attemptedRoutes: 1,
  };
}

describe("Base cross-venue snapshot quality", function () {
  it("accepts a fresh, internally consistent pinned snapshot", function () {
    const result = assessBaseCrossVenueSnapshotQuality(makeScan(), 120);
    expect(result.status).to.equal("fresh");
    expect(result.ageSeconds).to.equal(20);
    expect(result.reasons).to.deep.equal([]);
  });

  it("marks an otherwise valid snapshot stale after the age limit", function () {
    const result = assessBaseCrossVenueSnapshotQuality(makeScan(), 131, 30);
    expect(result.status).to.equal("stale");
    expect(result.ageSeconds).to.equal(31);
    expect(result.reasons[0]).to.contain("rescan");
  });

  it("rejects a candidate whose pinned block differs from the scan", function () {
    const scan = makeScan();
    scan.candidates[0].blockHash = "0x" + "cd".repeat(32);
    const result = assessBaseCrossVenueSnapshotQuality(scan, 120);
    expect(result.status).to.equal("invalid");
    expect(result.reasons.some(reason => reason.includes("pinned scan block"))).to.equal(true);
  });

  it("rejects discontinuous leg amounts and token paths", function () {
    const scan = makeScan();
    (scan.candidates[0].secondLeg as BaseAerodromeQuote).amountIn = 201n;
    const result = assessBaseCrossVenueSnapshotQuality(scan, 120);
    expect(result.status).to.equal("invalid");
    expect(result.reasons.some(reason => reason.includes("continuous round trip"))).to.equal(true);
  });

  it("rejects mismatched route counts and duplicate result IDs", function () {
    const scan = makeScan();
    scan.failures.push({ id: "route-1", intermediateToken: USDC, reason: "unavailable" });
    scan.attemptedRoutes = 2;
    const result = assessBaseCrossVenueSnapshotQuality(scan, 120);
    expect(result.status).to.equal("invalid");
    expect(result.reasons.some(reason => reason.includes("Duplicate route result ID"))).to.equal(true);
  });

  it("rejects an intermediate token that disagrees with both quote legs", function () {
    const scan = makeScan();
    scan.candidates[0].intermediateToken = WETH;
    const result = assessBaseCrossVenueSnapshotQuality(scan, 120);
    expect(result.status).to.equal("invalid");
    expect(result.reasons.some(reason => reason.includes("intermediate token"))).to.equal(true);
  });

  it("rejects inconsistent raw return metadata", function () {
    const scan = makeScan();
    scan.candidates[0].grossReturnDelta = 999n;
    const result = assessBaseCrossVenueSnapshotQuality(scan, 120);
    expect(result.status).to.equal("invalid");
    expect(result.reasons.some(reason => reason.includes("raw return delta"))).to.equal(true);
  });

  it("rejects venue labels that do not match the quote types", function () {
    const scan = makeScan();
    scan.candidates[0].firstVenue = "aerodrome-v2";
    const result = assessBaseCrossVenueSnapshotQuality(scan, 120);
    expect(result.status).to.equal("invalid");
    expect(result.reasons.some(reason => reason.includes("venue labels"))).to.equal(true);
  });

  it("tolerates a small clock skew without producing a negative age", function () {
    const result = assessBaseCrossVenueSnapshotQuality(makeScan(), 97);
    expect(result.status).to.equal("fresh");
    expect(result.ageSeconds).to.equal(0);
  });

  it("rejects a non-Base chain identifier and malformed block hash", function () {
    const scan = makeScan();
    scan.chainId = 1 as unknown as 8453;
    scan.blockHash = "0x1234";
    const result = assessBaseCrossVenueSnapshotQuality(scan, 120);
    expect(result.status).to.equal("invalid");
    expect(result.reasons.some(reason => reason.includes("Base chain ID"))).to.equal(true);
    expect(result.reasons.some(reason => reason.includes("block hash is malformed"))).to.equal(true);
  });

  it("rejects a mismatched declared second venue", function () {
    const scan = makeScan();
    scan.candidates[0].secondVenue = "uniswap-v3";
    const result = assessBaseCrossVenueSnapshotQuality(scan, 120);
    expect(result.status).to.equal("invalid");
    expect(result.reasons.some(reason => reason.includes("venue labels"))).to.equal(true);
  });

  it("rejects implausibly future-dated snapshots", function () {
    const scan = makeScan();
    scan.blockTimestamp = 200;
    const result = assessBaseCrossVenueSnapshotQuality(scan, 120);
    expect(result.status).to.equal("invalid");
    expect(result.reasons.some(reason => reason.includes("future"))).to.equal(true);
  });
});
