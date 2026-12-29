import type { BaseCrossVenueScanResult } from "./baseCrossVenueScanner";

export type BaseSnapshotQualityStatus = "fresh" | "stale" | "invalid";

export interface BaseSnapshotQuality {
  status: BaseSnapshotQualityStatus;
  ageSeconds: number | null;
  reasons: string[];
}

const HASH_PATTERN = /^0x[0-9a-f]{64}$/i;

/**
 * Validate the scan's provenance and internal quote continuity before the UI
 * lets a candidate flow into a profitability estimate. Wall-clock freshness
 * is deliberately separate from block-pinned consistency.
 */
export function assessBaseCrossVenueSnapshotQuality(
  scan: BaseCrossVenueScanResult,
  nowSeconds: number,
  maxAgeSeconds = 30,
): BaseSnapshotQuality {
  const reasons: string[] = [];
  let ageSeconds: number | null = null;

  if (scan.chainId !== 8453) reasons.push("Snapshot is not from Base chain ID 8453");
  if (!Number.isSafeInteger(scan.blockNumber) || scan.blockNumber < 1) {
    reasons.push("Snapshot block number is invalid");
  }
  if (!HASH_PATTERN.test(scan.blockHash)) reasons.push("Snapshot block hash is malformed");
  if (!Number.isSafeInteger(scan.blockTimestamp) || scan.blockTimestamp <= 0) {
    reasons.push("Snapshot block timestamp is invalid");
  }
  if (!Number.isFinite(nowSeconds) || nowSeconds <= 0) {
    reasons.push("Current clock value is invalid");
  }
  if (!Number.isFinite(maxAgeSeconds) || maxAgeSeconds < 0) {
    reasons.push("Maximum snapshot age is invalid");
  }

  if (Number.isSafeInteger(scan.blockTimestamp) && scan.blockTimestamp > 0 &&
      Number.isFinite(nowSeconds) && nowSeconds > 0) {
    const rawAgeSeconds = Math.floor(nowSeconds - scan.blockTimestamp);
    if (rawAgeSeconds < -5) reasons.push("Snapshot timestamp is unexpectedly in the future");
    ageSeconds = Math.max(0, rawAgeSeconds);
  }

  if (!Number.isSafeInteger(scan.attemptedRoutes) || scan.attemptedRoutes < 1 ||
      scan.candidates.length + scan.failures.length !== scan.attemptedRoutes) {
    reasons.push("Route result counts do not match the number of attempted routes");
  }

  const ids = new Set<string>();
  for (const candidate of scan.candidates) {
    if (ids.has(candidate.id)) reasons.push(`Duplicate route result ID: ${candidate.id}`);
    ids.add(candidate.id);

    if (candidate.blockNumber !== scan.blockNumber ||
        candidate.blockHash.toLowerCase() !== scan.blockHash.toLowerCase()) {
      reasons.push(`Candidate ${candidate.id} does not match the pinned scan block`);
    }

    const first = candidate.firstLeg;
    const second = candidate.secondLeg;
    if (first.chainId !== 8453 || second.chainId !== 8453 ||
        first.blockNumber !== scan.blockNumber || second.blockNumber !== scan.blockNumber ||
        first.blockHash.toLowerCase() !== scan.blockHash.toLowerCase() ||
        second.blockHash.toLowerCase() !== scan.blockHash.toLowerCase()) {
      reasons.push(`Candidate ${candidate.id} contains a quote from a different chain or block`);
    }
    if (first.blockTimestamp !== scan.blockTimestamp || second.blockTimestamp !== scan.blockTimestamp) {
      reasons.push(`Candidate ${candidate.id} quote timestamps do not match the scan snapshot`);
    }
    if (first.tokenOut.toLowerCase() !== second.tokenIn.toLowerCase() ||
        first.amountOut !== second.amountIn ||
        first.tokenIn.toLowerCase() !== second.tokenOut.toLowerCase()) {
      reasons.push(`Candidate ${candidate.id} does not form a continuous round trip`);
    }
    if (candidate.intermediateToken.toLowerCase() !== first.tokenOut.toLowerCase() ||
        candidate.intermediateToken.toLowerCase() !== second.tokenIn.toLowerCase()) {
      reasons.push(`Candidate ${candidate.id} intermediate token does not match its quote path`);
    }
    const expectedSecondVenue =
      candidate.firstVenue === "uniswap-v3" ? "aerodrome-v2" : "uniswap-v3";
    const venueMetadataMatches =
      candidate.secondVenue === expectedSecondVenue &&
      (candidate.firstVenue === "uniswap-v3"
        ? "fee" in first && "venue" in second && second.venue === "aerodrome-v2"
        : "venue" in first && first.venue === "aerodrome-v2" && "fee" in second);
    if (!venueMetadataMatches) {
      reasons.push(`Candidate ${candidate.id} venue labels do not match the quote metadata`);
    }
    if (candidate.finalAmountOut !== second.amountOut) {
      reasons.push(`Candidate ${candidate.id} final output does not match its second-leg quote`);
    }
    if (candidate.grossReturnDelta !== candidate.finalAmountOut - first.amountIn) {
      reasons.push(`Candidate ${candidate.id} raw return delta does not match its input and final output`);
    }
  }

  for (const failure of scan.failures) {
    if (ids.has(failure.id)) reasons.push(`Duplicate route result ID: ${failure.id}`);
    ids.add(failure.id);
  }

  if (reasons.length > 0) return { status: "invalid", ageSeconds, reasons };
  if (ageSeconds !== null && ageSeconds > maxAgeSeconds) {
    return {
      status: "stale",
      ageSeconds,
      reasons: [`Snapshot is ${ageSeconds} seconds old; rescan before evaluating candidates`],
    };
  }
  return { status: "fresh", ageSeconds, reasons: [] };
}
