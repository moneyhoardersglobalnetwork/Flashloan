import { JsonRpcProvider, getAddress, isAddress } from "ethers";
import {
  quoteBaseAerodromeExactInput,
  type BaseAerodromeQuote,
} from "./baseAerodromeQuote";
import {
  quoteBaseUniswapV3ExactInput,
  type BaseUniswapQuote,
} from "./baseUniswapQuote";

export type ScannableBaseQuote = BaseUniswapQuote | BaseAerodromeQuote;
export type BaseVenue = "uniswap-v3" | "aerodrome-v2";\n\nexport function summarizeBaseScanError(cause: unknown): string {
  const raw = cause instanceof Error ? cause.message : "Quote attempt failed";
  const sanitized = raw
    .replace(/https?:\\/\\/[^\\s"'<>]+/gi, "[RPC endpoint]")
    .replace(/((?:api[_-]?key|apikey|token|secret|project[_-]?id)=)[^&\\s]+/gi, "$1[redacted]")
    .replace(/Bearer\\s+[A-Za-z0-9._~-]+/gi, "Bearer [redacted]")
    .replace(/\\s+/g, " ")
    .trim();
  if (!sanitized) return "Quote attempt failed";
  return sanitized.length > 240 ? `${sanitized.slice(0, 237)}...` : sanitized;
}


export interface BaseCrossVenueScanRequest {
  rpcUrl: string;
  borrowedToken: string;
  borrowedAmount: bigint;
  intermediateTokens: string[];
  uniswapFeeTiers?: Array<100 | 500 | 3000 | 10000>;
  aerodromePoolTypes?: boolean[];
  blockNumber?: number;
  concurrency?: number;
}

export interface BaseCrossVenueCandidate {
  id: string;
  intermediateToken: string;
  firstVenue: BaseVenue;
  secondVenue: BaseVenue;
  firstLeg: ScannableBaseQuote;
  secondLeg: ScannableBaseQuote;
  finalAmountOut: bigint;
  /** Final borrowed-token amount minus starting amount, before Aave premium and gas. */
  grossReturnDelta: bigint;
  blockNumber: number;
  blockHash: string;
}

export interface BaseCrossVenueScanFailure {
  id: string;
  intermediateToken: string;
  reason: string;
}

export interface BaseCrossVenueScanResult {
  chainId: 8453;
  blockNumber: number;
  blockHash: string;
  blockTimestamp: number;
  candidates: BaseCrossVenueCandidate[];
  failures: BaseCrossVenueScanFailure[];
  attemptedRoutes: number;
}

/**
 * Validate and bound a scan before it makes RPC calls. A maximum of four
 * intermediate tokens, two Uniswap fee tiers, and two Aerodrome pool types
 * caps the scan at 32 route attempts.
 */
export function validateBaseCrossVenueScanRequest(
  request: BaseCrossVenueScanRequest,
): { borrowedToken: string; intermediateTokens: string[]; feeTiers: Array<100 | 500 | 3000 | 10000>; poolTypes: boolean[]; concurrency: number } {
  if (!request.rpcUrl.trim()) throw new Error("A Base RPC URL is required");
  if (!isAddress(request.borrowedToken)) throw new Error("Borrowed token must be a valid address");
  if (request.borrowedAmount <= 0n) throw new RangeError("borrowedAmount must be greater than zero");
  if (!Array.isArray(request.intermediateTokens) || request.intermediateTokens.length < 1 || request.intermediateTokens.length > 4) {
    throw new RangeError("Provide between one and four intermediate tokens per scan");
  }

  const borrowedToken = getAddress(request.borrowedToken);
  const intermediateTokens = request.intermediateTokens.map((token) => {
    if (!isAddress(token)) throw new Error("Every intermediate token must be a valid address");
    const normalized = getAddress(token);
    if (normalized === borrowedToken) throw new Error("Intermediate token cannot equal the borrowed token");
    return normalized;
  });
  if (new Set(intermediateTokens.map((token) => token.toLowerCase())).size !== intermediateTokens.length) {
    throw new Error("Intermediate tokens must be unique");
  }

  const feeTiers = request.uniswapFeeTiers ?? [500, 3000];
  if (feeTiers.length < 1 || feeTiers.length > 2 || feeTiers.some((fee) => ![100, 500, 3000, 10000].includes(fee))) {
    throw new RangeError("Select one or two supported Uniswap fee tiers");
  }
  if (new Set(feeTiers).size !== feeTiers.length) throw new Error("Uniswap fee tiers must be unique");

  const poolTypes = request.aerodromePoolTypes ?? [false, true];
  if (poolTypes.length < 1 || poolTypes.length > 2 || poolTypes.some((stable) => typeof stable !== "boolean")) {
    throw new RangeError("Select one or two Aerodrome pool types");
  }
  if (new Set(poolTypes).size !== poolTypes.length) throw new Error("Aerodrome pool types must be unique");

  const concurrency = request.concurrency ?? 2;
  if (!Number.isSafeInteger(concurrency) || concurrency < 1 || concurrency > 3) {
    throw new RangeError("Scan concurrency must be between one and three");
  }
  if (request.blockNumber !== undefined && (!Number.isSafeInteger(request.blockNumber) || request.blockNumber < 1)) {
    throw new RangeError("blockNumber must be a positive safe integer");
  }

  return { borrowedToken, intermediateTokens, feeTiers, poolTypes, concurrency };
}

export function rankBaseCrossVenueCandidates(
  candidates: BaseCrossVenueCandidate[],
): BaseCrossVenueCandidate[] {
  return [...candidates].sort((a, b) =>
    a.grossReturnDelta === b.grossReturnDelta
      ? a.id.localeCompare(b.id)
      : a.grossReturnDelta > b.grossReturnDelta ? -1 : 1,
  );
}

/**
 * Bounded, read-only Base route scanner. It evaluates both venue directions
 * at one pinned block. Results are ranked by raw borrowed-token return delta
 * only; this is NOT net profit and excludes Aave premium, gas, execution impact,
 * and the cost of any required on-chain transaction.
 */
export async function scanBaseCrossVenueRoutes(
  request: BaseCrossVenueScanRequest,
): Promise<BaseCrossVenueScanResult> {
  const validated = validateBaseCrossVenueScanRequest(request);
  const anchorProvider = new JsonRpcProvider(request.rpcUrl);
  let blockNumber: number;
  let blockHash: string;
  let blockTimestamp: number;
  try {
    const network = await anchorProvider.getNetwork();
    if (network.chainId !== 8453n) {
      throw new Error(`Expected Base chain ID 8453, received ${network.chainId}`);
    }
    blockNumber = request.blockNumber ?? await anchorProvider.getBlockNumber();
    const block = await anchorProvider.getBlock(blockNumber);
    if (!block?.hash) throw new Error("Unable to resolve the scan block hash");
    blockHash = block.hash;
    blockTimestamp = block.timestamp;
  } finally {
    try { await anchorProvider.destroy(); } catch { /* Cleanup must not mask the scan result or original error. */ }
  }

  const tasks: Array<{ id: string; intermediateToken: string; firstVenue: BaseVenue; fee: 100 | 500 | 3000 | 10000; stable: boolean }> = [];
  for (const intermediateToken of validated.intermediateTokens) {
    for (const fee of validated.feeTiers) {
      for (const stable of validated.poolTypes) {
        tasks.push({ id: `${intermediateToken}:uni-${fee}-to-aero-${stable ? "stable" : "volatile"}`, intermediateToken, firstVenue: "uniswap-v3", fee, stable });
        tasks.push({ id: `${intermediateToken}:aero-${stable ? "stable" : "volatile"}-to-uni-${fee}`, intermediateToken, firstVenue: "aerodrome-v2", fee, stable });
      }
    }
  }

  const candidates: BaseCrossVenueCandidate[] = [];
  const failures: BaseCrossVenueScanFailure[] = [];
  let nextTask = 0;
  const worker = async () => {
    while (nextTask < tasks.length) {
      const task = tasks[nextTask++];
      try {
        let firstLeg: ScannableBaseQuote;
        let secondLeg: ScannableBaseQuote;
        if (task.firstVenue === "uniswap-v3") {
          firstLeg = await quoteBaseUniswapV3ExactInput({
            rpcUrl: request.rpcUrl,
            tokenIn: validated.borrowedToken,
            tokenOut: task.intermediateToken,
            amountIn: request.borrowedAmount,
            fee: task.fee,
            blockNumber,
          });
          secondLeg = await quoteBaseAerodromeExactInput({
            rpcUrl: request.rpcUrl,
            tokenIn: task.intermediateToken,
            tokenOut: validated.borrowedToken,
            amountIn: firstLeg.amountOut,
            stable: task.stable,
            blockNumber,
          });
        } else {
          firstLeg = await quoteBaseAerodromeExactInput({
            rpcUrl: request.rpcUrl,
            tokenIn: validated.borrowedToken,
            tokenOut: task.intermediateToken,
            amountIn: request.borrowedAmount,
            stable: task.stable,
            blockNumber,
          });
          secondLeg = await quoteBaseUniswapV3ExactInput({
            rpcUrl: request.rpcUrl,
            tokenIn: task.intermediateToken,
            tokenOut: validated.borrowedToken,
            amountIn: firstLeg.amountOut,
            fee: task.fee,
            blockNumber,
          });
        }

        if (firstLeg.blockNumber !== blockNumber || secondLeg.blockNumber !== blockNumber ||
            firstLeg.blockHash.toLowerCase() !== blockHash.toLowerCase() ||
            secondLeg.blockHash.toLowerCase() !== blockHash.toLowerCase()) {
          throw new Error("Quote snapshots did not match the scan's pinned block");
        }
        if (firstLeg.tokenOut.toLowerCase() !== secondLeg.tokenIn.toLowerCase() ||
            firstLeg.amountOut !== secondLeg.amountIn ||
            secondLeg.tokenOut.toLowerCase() !== validated.borrowedToken.toLowerCase()) {
          throw new Error("Venue quotes did not form a continuous round trip");
        }

        candidates.push({
          id: task.id,
          intermediateToken: task.intermediateToken,
          firstVenue: task.firstVenue,
          secondVenue: task.firstVenue === "uniswap-v3" ? "aerodrome-v2" : "uniswap-v3",
          firstLeg,
          secondLeg,
          finalAmountOut: secondLeg.amountOut,
          grossReturnDelta: secondLeg.amountOut - request.borrowedAmount,
          blockNumber,
          blockHash,
        });
      } catch (cause) {
        failures.push({
          id: task.id,
          intermediateToken: task.intermediateToken,
          reason: summarizeBaseScanError(cause),
        });
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(validated.concurrency, tasks.length) }, () => worker()));
  const finalProvider = new JsonRpcProvider(request.rpcUrl);
  let confirmedBlock;
  try {
    confirmedBlock = await finalProvider.getBlock(blockNumber);
  } finally {
    try { await finalProvider.destroy(); } catch { /* Cleanup must not mask the pinned-block result. */ }
  }
  if (!confirmedBlock?.hash || confirmedBlock.hash.toLowerCase() !== blockHash.toLowerCase()) {
    throw new Error("Base scan block changed during route discovery; discard the scan and retry");
  }

  return {
    chainId: 8453,
    blockNumber,
    blockHash,
    blockTimestamp,
    candidates: rankBaseCrossVenueCandidates(candidates),
    failures,
    attemptedRoutes: tasks.length,
  };
}
