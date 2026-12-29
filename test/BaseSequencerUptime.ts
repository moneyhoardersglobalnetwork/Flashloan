import { expect } from "chai";
import {
  BASE_SEQUENCER_UPTIME_FEED,
  BASE_SEQUENCER_GRACE_PERIOD_SECONDS,
  validateBaseSequencerUptime,
  type BaseSequencerUptimeSnapshot,
} from "../src/engine/baseSequencerUptime";

const HASH = "0x" + "ab".repeat(32);
const BLOCK = 1_800_000_000;

function snapshot(overrides: Partial<BaseSequencerUptimeSnapshot> = {}): BaseSequencerUptimeSnapshot {
  return {
    chainId: 8453,
    feedAddress: BASE_SEQUENCER_UPTIME_FEED,
    blockNumber: 100,
    blockHash: HASH,
    blockTimestamp: BLOCK,
    roundId: 2n,
    answer: 0n,
    startedAt: BLOCK - BASE_SEQUENCER_GRACE_PERIOD_SECONDS - 1,
    answeredInRound: 2n,
    ...overrides,
  };
}

function expectRejected(action: () => void, message: string): void {
  expect(action).to.throw(message);
}

describe("Base sequencer uptime gate", function () {
  it("accepts an up sequencer after the full recovery grace period", function () {
    expect(() => validateBaseSequencerUptime(snapshot(), 100, HASH, BLOCK)).not.to.throw();
  });

  it("rejects a down sequencer", function () {
    expectRejected(
      () => validateBaseSequencerUptime(snapshot({ answer: 1n }), 100, HASH, BLOCK),
      "Base sequencer is down",
    );
  });

  it("rejects recovery at exactly the one-hour grace boundary", function () {
    expectRejected(
      () => validateBaseSequencerUptime(
        snapshot({ startedAt: BLOCK - BASE_SEQUENCER_GRACE_PERIOD_SECONDS }),
        100, HASH, BLOCK,
      ),
      "grace period has not elapsed",
    );
  });

  it("rejects an incomplete sequencer round", function () {
    expectRejected(
      () => validateBaseSequencerUptime(snapshot({ answeredInRound: 1n }), 100, HASH, BLOCK),
      "round is incomplete",
    );
  });

  it("rejects a different block hash or timestamp", function () {
    expectRejected(
      () => validateBaseSequencerUptime(snapshot(), 100, "0x" + "cd".repeat(32), BLOCK),
      "does not match the candidate quote block",
    );
    expectRejected(
      () => validateBaseSequencerUptime(snapshot(), 100, HASH, BLOCK + 1),
      "timestamp does not match",
    );
  });

  it("rejects a feed address other than the official Base uptime feed", function () {
    expectRejected(
      () => validateBaseSequencerUptime(
        snapshot({ feedAddress: "0x0000000000000000000000000000000000000001" }),
        100, HASH, BLOCK,
      ),
      "does not match the official Base feed",
    );
  });

  it("rejects an invalid recovery timestamp", function () {
    expectRejected(
      () => validateBaseSequencerUptime(snapshot({ startedAt: BLOCK + 1 }), 100, HASH, BLOCK),
      "recovery timestamp is invalid",
    );
  });
});
