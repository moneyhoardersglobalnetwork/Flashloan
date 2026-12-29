import type { BaseCrossVenueScanFailure } from "./baseCrossVenueScanner";

export type BaseScanFailureCategory = "rpc" | "venue" | "snapshot" | "other";

export function classifyBaseScanFailure(reason: string): BaseScanFailureCategory {
  const message = reason.toLowerCase();
  if (/snapshot|block hash|pinned block|round trip|block changed|quote snapshots/.test(message)) {
    return "snapshot";
  }
  if (/rpc|network|timeout|timed out|fetch|socket|connection|429|rate limit|server error|could not detect network/.test(message)) {
    return "rpc";
  }
  if (/pool|liquidity|quote|revert|call exception|insufficient output|no route|execution reverted/.test(message)) {
    return "venue";
  }
  return "other";
}

export function countBaseScanFailures(
  failures: BaseCrossVenueScanFailure[],
): Record<BaseScanFailureCategory, number> {
  return failures.reduce<Record<BaseScanFailureCategory, number>>((counts, failure) => {
    counts[classifyBaseScanFailure(failure.reason)] += 1;
    return counts;
  }, { rpc: 0, venue: 0, snapshot: 0, other: 0 });
}
