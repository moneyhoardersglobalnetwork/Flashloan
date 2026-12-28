import {
  evaluateBaseCrossVenueCandidateWithProtocolData,
  type BaseProtocolDataEvaluation,
  type EvaluateBaseCrossVenueWithProtocolDataInput,
} from "./baseCrossVenueMarketData";
import type { BaseCrossVenueCandidate } from "./baseCrossVenueScanner";

export interface EvaluateBaseCrossVenueBatchInput
  extends Omit<EvaluateBaseCrossVenueWithProtocolDataInput, "candidate"> {
  candidates: BaseCrossVenueCandidate[];
  /** Keep RPC pressure bounded; the public scanner returns at most 32 routes. */
  concurrency?: number;
}

export type BaseCandidateBatchItem =
  | { candidate: BaseCrossVenueCandidate; status: "evaluated"; result: BaseProtocolDataEvaluation }
  | { candidate: BaseCrossVenueCandidate; status: "failed"; reason: string };

export interface BaseCandidateBatchEvaluation {
  chainId: 8453;
  blockNumber: number;
  blockHash: string;
  evaluatedCount: number;
  failedCount: number;
  ranked: BaseCandidateBatchItem[];
}

export type BaseCandidateEvaluator = (
  input: EvaluateBaseCrossVenueWithProtocolDataInput,
) => Promise<BaseProtocolDataEvaluation>;

function compareRankedItems(a: BaseCandidateBatchItem, b: BaseCandidateBatchItem): number {
  if (a.status !== b.status) return a.status === "evaluated" ? -1 : 1;
  if (a.status === "failed" && b.status === "failed") {
    return a.candidate.id.localeCompare(b.candidate.id);
  }
  if (a.status === "evaluated" && b.status === "evaluated") {
    if (a.result.evaluation.eligible !== b.result.evaluation.eligible) {
      return a.result.evaluation.eligible ? -1 : 1;
    }
    const netA = a.result.evaluation.profitability.netProfitUsdE8;
    const netB = b.result.evaluation.profitability.netProfitUsdE8;
    if (netA !== netB) return netA > netB ? -1 : 1;
    if (a.candidate.grossReturnDelta !== b.candidate.grossReturnDelta) {
      return a.candidate.grossReturnDelta > b.candidate.grossReturnDelta ? -1 : 1;
    }
    return a.candidate.id.localeCompare(b.candidate.id);
  }
  return 0;
}

/**
 * Evaluate every candidate from one pinned scan with the same visible
 * assumptions. Each route fails independently; one unavailable feed/read
 * does not hide successful evaluations for the other routes.
 *
 * Results rank eligible routes first, then estimated net USD profit. This is
 * a research estimate only: it is not transaction simulation, an execution
 * authorization, or a guarantee that a route can be filled at the quoted price.
 */
export async function evaluateBaseCrossVenueCandidateBatch(
  input: EvaluateBaseCrossVenueBatchInput,
  dependencies: { evaluator?: BaseCandidateEvaluator } = {},
): Promise<BaseCandidateBatchEvaluation> {
  if (!Array.isArray(input.candidates) || input.candidates.length < 1 || input.candidates.length > 32) {
    throw new RangeError("Provide between one and 32 candidates for batch evaluation");
  }
  const concurrency = input.concurrency ?? 2;
  if (!Number.isSafeInteger(concurrency) || concurrency < 1 || concurrency > 3) {
    throw new RangeError("Batch evaluation concurrency must be between one and three");
  }

  const first = input.candidates[0];
  if (!Number.isSafeInteger(first.blockNumber) || first.blockNumber < 1 || !first.blockHash) {
    throw new Error("Candidates must include a valid pinned Base block snapshot");
  }
  for (const candidate of input.candidates) {
    if (candidate.blockNumber !== first.blockNumber ||
        candidate.blockHash.toLowerCase() !== first.blockHash.toLowerCase()) {
      throw new Error("All candidates must share one pinned block number and hash");
    }
  }

  const { candidates, concurrency: _concurrency, ...sharedInput } = input;
  const evaluator = dependencies.evaluator ?? evaluateBaseCrossVenueCandidateWithProtocolData;
  const ranked: BaseCandidateBatchItem[] = new Array(candidates.length);
  let nextIndex = 0;

  const worker = async () => {
    while (true) {
      const index = nextIndex++;
      if (index >= candidates.length) return;
      const candidate = candidates[index];
      try {
        const result = await evaluator({ ...sharedInput, candidate });
        ranked[index] = { candidate, status: "evaluated", result };
      } catch (cause) {
        ranked[index] = {
          candidate,
          status: "failed",
          reason: cause instanceof Error ? cause.message : "Candidate evaluation failed",
        };
      }
    }
  };

  await Promise.all(Array.from(
    { length: Math.min(concurrency, candidates.length) },
    () => worker(),
  ));

  ranked.sort(compareRankedItems);
  return {
    chainId: 8453,
    blockNumber: first.blockNumber,
    blockHash: first.blockHash,
    evaluatedCount: ranked.filter(item => item.status === "evaluated").length,
    failedCount: ranked.filter(item => item.status === "failed").length,
    ranked,
  };
}
