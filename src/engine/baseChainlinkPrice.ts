import { Contract, JsonRpcProvider, getAddress, isAddress } from "ethers";

export const BASE_CHAIN_ID = 8453;
const AGGREGATOR_V3_ABI = [
  "function decimals() view returns (uint8)",
  "function description() view returns (string)",
  "function latestRoundData() view returns (uint80 roundId,int256 answer,uint256 startedAt,uint256 updatedAt,uint80 answeredInRound)",
];

export type PriceRoundingMode = "down" | "up";

export interface ReadBaseChainlinkUsdPriceRequest {
  rpcUrl: string;
  /** Must be the official Chainlink USD feed address for the asset being valued. */
  feedAddress: string;
  /** Feed-specific heartbeat/staleness bound, supplied from trusted feed documentation. */
  maxAgeSeconds: number;
  blockNumber?: number;
  /**
   * "up" is conservative for costs (e.g. native-token gas valuation);
   * "down" is conservative for proceeds. Defaults to "down".
   */
  roundingMode?: PriceRoundingMode;
}

export interface BaseChainlinkUsdPrice {
  chainId: 8453;
  feedAddress: string;
  /** Price normalized to 8 decimal places using the declared rounding mode. */
  priceUsdE8: bigint;
  roundingMode: PriceRoundingMode;
  feedDecimals: number;
  roundId: bigint;
  updatedAt: number;
  ageSeconds: number;
  blockNumber: number;
  blockHash: string;
  blockTimestamp: number;
}

export interface BaseChainlinkFeedMetadata {
  chainId: 8453;
  feedAddress: string;
  description: string;
  decimals: number;
  blockNumber: number;
  blockHash: string;
}

/**
 * Validate the operator-facing metadata returned by an AggregatorV3 feed.
 * A description is a label for review, not cryptographic proof of asset identity.
 */
export function validateChainlinkFeedMetadata(
  descriptionValue: unknown,
  decimalsValue: unknown,
): { description: string; decimals: number } {
  const description = String(descriptionValue ?? "").trim();
  const decimals = Number(decimalsValue);
  if (!description) throw new Error("Chainlink feed description is empty");
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) {
    throw new Error("Chainlink feed decimals are outside the supported range");
  }
  return { description, decimals };
}

/**
 * Read on-chain Chainlink feed metadata at a pinned Base block.
 * The description is operator-review evidence only; it does not cryptographically
 * prove the underlying asset pair or replace official feed-directory verification.
 */
export async function readBaseChainlinkFeedMetadata(
  request: Pick<ReadBaseChainlinkUsdPriceRequest, "rpcUrl" | "feedAddress" | "blockNumber">,
): Promise<BaseChainlinkFeedMetadata> {
  if (!request.rpcUrl.trim()) throw new Error("A Base RPC URL is required");
  if (!isAddress(request.feedAddress)) throw new Error("Chainlink feed address must be valid");
  if (request.blockNumber !== undefined && (!Number.isSafeInteger(request.blockNumber) || request.blockNumber < 1)) {
    throw new RangeError("blockNumber must be a positive safe integer");
  }
  const feedAddress = getAddress(request.feedAddress);
  const provider = new JsonRpcProvider(request.rpcUrl);
  try {
    const network = await provider.getNetwork();
    if (network.chainId !== BigInt(BASE_CHAIN_ID)) {
      throw new Error(`Expected Base chain ID ${BASE_CHAIN_ID}, received ${network.chainId}`);
    }
    const blockNumber = request.blockNumber ?? await provider.getBlockNumber();
    const block = await provider.getBlock(blockNumber);
    if (!block?.hash) throw new Error("Unable to resolve the feed metadata block hash");
    if (await provider.getCode(feedAddress, blockNumber) === "0x") {
      throw new Error("Chainlink feed has no contract code at the requested block");
    }
    const feed = new Contract(feedAddress, AGGREGATOR_V3_ABI, provider);
    const [descriptionValue, decimalsValue] = await Promise.all([
      feed.description({ blockTag: blockNumber }),
      feed.decimals({ blockTag: blockNumber }),
    ]);
    const { description, decimals } = validateChainlinkFeedMetadata(descriptionValue, decimalsValue);
    const confirmedBlock = await provider.getBlock(blockNumber);
    if (confirmedBlock?.hash !== block.hash) throw new Error("Feed metadata block changed during request; discard and retry");
    return { chainId: BASE_CHAIN_ID, feedAddress, description, decimals, blockNumber, blockHash: block.hash };
  } finally {
    await provider.destroy();
  }
}

export interface ChainlinkRoundData {
  roundId: bigint;
  answer: bigint;
  updatedAt: bigint;
  answeredInRound: bigint;
}

/** Normalize a positive Chainlink answer to USD with exactly 8 decimals. */
export function normalizeChainlinkUsdAnswer(
  answer: bigint,
  feedDecimals: number,
  roundingMode: PriceRoundingMode = "down",
): bigint {
  if (answer <= 0n) throw new RangeError("Chainlink answer must be positive");
  if (!Number.isInteger(feedDecimals) || feedDecimals < 0 || feedDecimals > 18) {
    throw new RangeError("Chainlink feed decimals must be an integer between 0 and 18");
  }
  if (roundingMode !== "down" && roundingMode !== "up") {
    throw new RangeError("roundingMode must be down or up");
  }
  if (feedDecimals <= 8) {
    return answer * (10n ** BigInt(8 - feedDecimals));
  }
  const divisor = 10n ** BigInt(feedDecimals - 8);
  return roundingMode === "up"
    ? (answer + divisor - 1n) / divisor
    : answer / divisor;
}

/** Validate round completeness and freshness against the pinned Base block time. */
export function validateChainlinkUsdRound(
  round: ChainlinkRoundData,
  blockTimestamp: number,
  maxAgeSeconds: number,
): { updatedAt: number; ageSeconds: number } {
  if (round.roundId <= 0n || round.answeredInRound < round.roundId) {
    throw new Error("Chainlink round is incomplete");
  }
  if (round.answer <= 0n) throw new Error("Chainlink answer is not positive");
  if (!Number.isSafeInteger(blockTimestamp) || blockTimestamp < 1) {
    throw new RangeError("blockTimestamp must be a positive safe integer");
  }
  if (!Number.isSafeInteger(maxAgeSeconds) || maxAgeSeconds < 1) {
    throw new RangeError("maxAgeSeconds must be a positive safe integer");
  }
  if (round.updatedAt <= 0n || round.updatedAt > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("Chainlink update timestamp is invalid");
  }
  const updatedAt = Number(round.updatedAt);
  const ageSeconds = blockTimestamp - updatedAt;
  if (ageSeconds < 0) throw new Error("Chainlink round timestamp is ahead of the quote block");
  if (ageSeconds > maxAgeSeconds) throw new Error("Chainlink USD feed is stale for the configured heartbeat");
  return { updatedAt, ageSeconds };
}

/**
 * Read-only Chainlink AggregatorV3 USD feed reader for Base. The caller must
 * configure the correct official feed address and its documented heartbeat.
 * All contract reads are pinned to one block and the block hash is rechecked.
 * This reader does not discover feed addresses or establish asset/feed identity.
 */
export async function readBaseChainlinkUsdPrice(
  request: ReadBaseChainlinkUsdPriceRequest,
): Promise<BaseChainlinkUsdPrice> {
  if (!request.rpcUrl.trim()) throw new Error("A Base RPC URL is required");
  if (!isAddress(request.feedAddress)) throw new Error("Chainlink feed address must be valid");
  if (!Number.isSafeInteger(request.maxAgeSeconds) || request.maxAgeSeconds < 1) {
    throw new RangeError("maxAgeSeconds must be a positive safe integer");
  }
  if (request.blockNumber !== undefined && (!Number.isSafeInteger(request.blockNumber) || request.blockNumber < 1)) {
    throw new RangeError("blockNumber must be a positive safe integer");
  }

  const roundingMode = request.roundingMode ?? "down";
  if (roundingMode !== "down" && roundingMode !== "up") {
    throw new RangeError("roundingMode must be down or up");
  }
  const feedAddress = getAddress(request.feedAddress);
  const provider = new JsonRpcProvider(request.rpcUrl);
  try {
    const network = await provider.getNetwork();
    if (network.chainId !== BigInt(BASE_CHAIN_ID)) {
      throw new Error(`Expected Base chain ID ${BASE_CHAIN_ID}, received ${network.chainId}`);
    }
    const blockNumber = request.blockNumber ?? await provider.getBlockNumber();
    const block = await provider.getBlock(blockNumber);
    if (!block?.hash) throw new Error("Unable to resolve the Chainlink read block hash");
    if (await provider.getCode(feedAddress, blockNumber) === "0x") {
      throw new Error("Chainlink feed has no contract code at the requested block");
    }

    const feed = new Contract(feedAddress, AGGREGATOR_V3_ABI, provider);
    const [decimalsValue, roundValue] = await Promise.all([
      feed.decimals({ blockTag: blockNumber }),
      feed.latestRoundData({ blockTag: blockNumber }),
    ]);
    const feedDecimals = Number(decimalsValue);
    const round: ChainlinkRoundData = {
      roundId: BigInt(roundValue.roundId),
      answer: BigInt(roundValue.answer),
      updatedAt: BigInt(roundValue.updatedAt),
      answeredInRound: BigInt(roundValue.answeredInRound),
    };
    const freshness = validateChainlinkUsdRound(round, block.timestamp, request.maxAgeSeconds);
    const priceUsdE8 = normalizeChainlinkUsdAnswer(round.answer, feedDecimals, roundingMode);

    const confirmedBlock = await provider.getBlock(blockNumber);
    if (confirmedBlock?.hash !== block.hash) {
      throw new Error("Chainlink read block changed during request; discard and retry");
    }

    return {
      chainId: BASE_CHAIN_ID,
      feedAddress,
      priceUsdE8,
      roundingMode,
      feedDecimals,
      roundId: round.roundId,
      updatedAt: freshness.updatedAt,
      ageSeconds: freshness.ageSeconds,
      blockNumber,
      blockHash: block.hash,
      blockTimestamp: block.timestamp,
    };
  } finally {
    await provider.destroy();
  }
}
