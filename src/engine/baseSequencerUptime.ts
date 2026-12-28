import { Contract, JsonRpcProvider, getAddress, isAddress } from "ethers";

export const BASE_SEQUENCER_UPTIME_FEED =
  "0xBCF85224fc0756B9Fa45aA7892530B47e10b6433";
export const BASE_SEQUENCER_GRACE_PERIOD_SECONDS = 3_600;

const UPTIME_FEED_ABI = [
  "function latestRoundData() view returns (uint80 roundId,int256 answer,uint256 startedAt,uint256 updatedAt,uint80 answeredInRound)",
];

export interface BaseSequencerUptimeRequest {
  rpcUrl: string;
  blockNumber: number;
  expectedBlockHash: string;
}

export interface BaseSequencerUptimeSnapshot {
  chainId: 8453;
  feedAddress: string;
  blockNumber: number;
  blockHash: string;
  blockTimestamp: number;
  roundId: bigint;
  answer: bigint;
  startedAt: number;
  answeredInRound: bigint;
}

export type BaseSequencerUptimeReader = (
  request: BaseSequencerUptimeRequest,
) => Promise<BaseSequencerUptimeSnapshot>;

export function validateBaseSequencerUptime(
  snapshot: BaseSequencerUptimeSnapshot,
  expectedBlockNumber: number,
  expectedBlockHash: string,
  expectedBlockTimestamp: number,
  nowGracePeriodSeconds = BASE_SEQUENCER_GRACE_PERIOD_SECONDS,
): void {
  if (snapshot.chainId !== 8453) throw new Error("Sequencer uptime snapshot is not from Base");
  if (snapshot.feedAddress.toLowerCase() !== BASE_SEQUENCER_UPTIME_FEED.toLowerCase()) {
    throw new Error("Sequencer uptime snapshot does not match the official Base feed");
  }
  if (snapshot.blockNumber !== expectedBlockNumber ||
      snapshot.blockHash.toLowerCase() !== expectedBlockHash.toLowerCase()) {
    throw new Error("Sequencer uptime snapshot does not match the candidate quote block");
  }
  if (!Number.isSafeInteger(snapshot.blockTimestamp) ||
      snapshot.blockTimestamp !== expectedBlockTimestamp) {
    throw new Error("Sequencer uptime timestamp does not match the candidate quote block");
  }
  if (snapshot.roundId <= 0n || snapshot.answeredInRound < snapshot.roundId) {
    throw new Error("Sequencer uptime round is incomplete");
  }
  if (snapshot.answer !== 0n) {
    throw new Error("Base sequencer is down; price evaluation is paused");
  }
  if (!Number.isSafeInteger(snapshot.startedAt) || snapshot.startedAt < 1 ||
      snapshot.startedAt > snapshot.blockTimestamp) {
    throw new Error("Base sequencer recovery timestamp is invalid");
  }
  const elapsed = snapshot.blockTimestamp - snapshot.startedAt;
  if (elapsed <= nowGracePeriodSeconds) {
    throw new Error("Base sequencer recovery grace period has not elapsed; wait one hour after recovery");
  }
}

export async function readBaseSequencerUptime(
  request: BaseSequencerUptimeRequest,
): Promise<BaseSequencerUptimeSnapshot> {
  if (!request.rpcUrl.trim()) throw new Error("A read-only Base RPC URL is required");
  if (!Number.isSafeInteger(request.blockNumber) || request.blockNumber < 1) {
    throw new RangeError("Sequencer read block number must be a positive safe integer");
  }
  if (!/^0x[0-9a-fA-F]{64}$/.test(request.expectedBlockHash)) {
    throw new Error("Expected sequencer read block hash must be a 32-byte hash");
  }

  const feedAddress = getAddress(BASE_SEQUENCER_UPTIME_FEED);
  if (!isAddress(feedAddress)) throw new Error("Configured Base sequencer feed address is invalid");
  const provider = new JsonRpcProvider(request.rpcUrl);
  try {
    const network = await provider.getNetwork();
    if (network.chainId !== 8453n) {
      throw new Error(`Expected Base chain ID 8453, received ${network.chainId}`);
    }
    const block = await provider.getBlock(request.blockNumber);
    if (!block?.hash || block.hash.toLowerCase() !== request.expectedBlockHash.toLowerCase()) {
      throw new Error("Sequencer read block does not match the candidate quote block");
    }
    if (await provider.getCode(feedAddress, request.blockNumber) === "0x") {
      throw new Error("Base sequencer uptime feed has no contract code at the requested block");
    }
    const feed = new Contract(feedAddress, UPTIME_FEED_ABI, provider);
    const round = await feed.latestRoundData({ blockTag: request.blockNumber });
    const snapshot: BaseSequencerUptimeSnapshot = {
      chainId: 8453,
      feedAddress,
      blockNumber: request.blockNumber,
      blockHash: block.hash,
      blockTimestamp: block.timestamp,
      roundId: BigInt(round.roundId),
      answer: BigInt(round.answer),
      startedAt: Number(round.startedAt),
      answeredInRound: BigInt(round.answeredInRound),
    };
    const confirmedBlock = await provider.getBlock(request.blockNumber);
    if (!confirmedBlock?.hash || confirmedBlock.hash.toLowerCase() !== block.hash.toLowerCase()) {
      throw new Error("Sequencer read block changed during request; discard and retry");
    }
    return snapshot;
  } finally {
    try { await provider.destroy(); } catch { /* Do not mask the read result or original error. */ }
  }
}
