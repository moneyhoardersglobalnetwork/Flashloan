import {
  readBaseChainlinkUsdPrice,
  type BaseChainlinkUsdPrice,
  type PriceRoundingMode,
  type ReadBaseChainlinkUsdPriceRequest,
} from "./baseChainlinkPrice";
import {
  readBaseSequencerUptime,
  validateBaseSequencerUptime,
  type BaseSequencerUptimeReader,
} from "./baseSequencerUptime";
import {
  evaluateBaseCrossVenueCandidate,
  type BaseCrossVenueCandidateEvaluation,
  type EvaluateBaseCrossVenueCandidateInput,
} from "./baseCrossVenueProfitability";

export interface EvaluateBaseCrossVenueWithChainlinkInput
  extends Omit<EvaluateBaseCrossVenueCandidateInput, "nativeTokenUsdE8" | "profitTokenUsdE8"> {
  /** Explicitly verified Chainlink ETH/USD feed address for Base gas valuation. */
  nativeUsdFeedAddress: string;
  /** Explicitly verified Chainlink USD feed address for the borrowed/profit token. */
  profitTokenUsdFeedAddress: string;
  /** Feed-specific heartbeat bounds sourced from trusted official documentation. */
  nativeUsdMaxAgeSeconds: number;
  profitTokenUsdMaxAgeSeconds: number;
  /** Optional read-only RPC override; never use a signing-capable provider. */
  rpcUrl: string;
}

export type BaseUsdPriceReader = (
  request: ReadBaseChainlinkUsdPriceRequest,
) => Promise<BaseChainlinkUsdPrice>;

function assertPriceSnapshot(
  snapshot: BaseChainlinkUsdPrice,
  expectedFeedAddress: string,
  expectedRoundingMode: PriceRoundingMode,
  expectedBlockNumber: number,
  expectedBlockHash: string,
  label: string,
): void {
  if (snapshot.chainId !== 8453) throw new Error(`${label} price snapshot is not from Base`);
  if (snapshot.feedAddress.toLowerCase() !== expectedFeedAddress.toLowerCase()) {
    throw new Error(`${label} price snapshot does not match the configured feed`);
  }
  if (snapshot.roundingMode !== expectedRoundingMode) {
    throw new Error(`${label} price snapshot does not use conservative ${expectedRoundingMode} rounding`);
  }
  if (snapshot.blockNumber !== expectedBlockNumber ||
      snapshot.blockHash.toLowerCase() !== expectedBlockHash.toLowerCase()) {
    throw new Error(`${label} price snapshot does not match the candidate quote block`);
  }
  if (snapshot.priceUsdE8 <= 0n) throw new Error(`${label} USD price must be positive`);
}

/**
 * Applies Chainlink-derived USD prices to a scanner candidate. Both feeds are
 * read at the candidate's exact quote block. Native gas-token valuation rounds
 * up (cost-conservative); profit-token valuation rounds down (proceeds-conservative).
 * The official Base sequencer uptime feed is checked at that same block and
 * must be up beyond the one-hour recovery grace period. Price-feed identity and
 * heartbeat configuration remain caller-owned and must be verified officially.
 *
 * This is still an off-chain estimate. Aave premium and gas ceilings are
 * explicit inputs; this function does not sign, broadcast, or execute.
 */
export async function evaluateBaseCrossVenueCandidateWithChainlink(
  input: EvaluateBaseCrossVenueWithChainlinkInput,
  priceReader: BaseUsdPriceReader = readBaseChainlinkUsdPrice,
  sequencerReader: BaseSequencerUptimeReader = readBaseSequencerUptime,
): Promise<BaseCrossVenueCandidateEvaluation> {
  if (!input.rpcUrl.trim()) throw new Error("A read-only Base RPC URL is required");
  const blockNumber = input.candidate.blockNumber;
  const blockHash = input.candidate.blockHash;
  const [nativePrice, profitTokenPrice, sequencer] = await Promise.all([
    priceReader({
      rpcUrl: input.rpcUrl,
      feedAddress: input.nativeUsdFeedAddress,
      maxAgeSeconds: input.nativeUsdMaxAgeSeconds,
      blockNumber,
      roundingMode: "up",
    }),
    priceReader({
      rpcUrl: input.rpcUrl,
      feedAddress: input.profitTokenUsdFeedAddress,
      maxAgeSeconds: input.profitTokenUsdMaxAgeSeconds,
      blockNumber,
      roundingMode: "down",
    }),
    sequencerReader({
      rpcUrl: input.rpcUrl,
      blockNumber,
      expectedBlockHash: blockHash,
    }),
  ]);

  validateBaseSequencerUptime(
    sequencer,
    blockNumber,
    blockHash,
    input.candidate.firstLeg.blockTimestamp,
  );
  assertPriceSnapshot(
    nativePrice, input.nativeUsdFeedAddress, "up", blockNumber, blockHash, "Native gas token",
  );
  assertPriceSnapshot(
    profitTokenPrice, input.profitTokenUsdFeedAddress, "down", blockNumber, blockHash, "Profit token",
  );

  const {
    rpcUrl: _rpcUrl,
    nativeUsdFeedAddress: _nativeUsdFeedAddress,
    profitTokenUsdFeedAddress: _profitTokenUsdFeedAddress,
    nativeUsdMaxAgeSeconds: _nativeUsdMaxAgeSeconds,
    profitTokenUsdMaxAgeSeconds: _profitTokenUsdMaxAgeSeconds,
    ...evaluationInput
  } = input;

  return evaluateBaseCrossVenueCandidate({
    ...evaluationInput,
    nativeTokenUsdE8: nativePrice.priceUsdE8,
    profitTokenUsdE8: profitTokenPrice.priceUsdE8,
  });
}
