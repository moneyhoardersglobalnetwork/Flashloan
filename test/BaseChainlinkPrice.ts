import { expect } from "chai";
import {
  normalizeChainlinkUsdAnswer,
  validateChainlinkFeedMetadata,
  validateChainlinkUsdRound,
  type ChainlinkRoundData,
} from "../src/engine/baseChainlinkPrice";

const freshRound: ChainlinkRoundData = {
  roundId: 25n,
  answer: 3_000_000_000_00n,
  updatedAt: 1_800_000_000n,
  answeredInRound: 25n,
};

describe("Base Chainlink feed metadata validation", function () {
  it("normalizes a non-empty feed description and supported decimal precision", function () {
    expect(validateChainlinkFeedMetadata("  ETH / USD  ", 8)).to.deep.equal({
      description: "ETH / USD",
      decimals: 8,
    });
    expect(validateChainlinkFeedMetadata("WETH / USD", 18).decimals).to.equal(18);
  });

  it("rejects empty descriptions and unsupported decimal precision", function () {
    expect(() => validateChainlinkFeedMetadata("", 8)).to.throw("description is empty");
    expect(() => validateChainlinkFeedMetadata("ETH / USD", -1)).to.throw("decimals");
    expect(() => validateChainlinkFeedMetadata("ETH / USD", 19)).to.throw("decimals");
    expect(() => validateChainlinkFeedMetadata("ETH / USD", Number.NaN)).to.throw("decimals");
  });
});

describe("Base Chainlink USD feed validation", function () {
  it("normalizes feed answers above and below eight decimals", function () {
    expect(normalizeChainlinkUsdAnswer(3_000_000_000_00n, 10)).to.equal(3_000_000_000n);
    expect(normalizeChainlinkUsdAnswer(3_000_000_000n, 8)).to.equal(3_000_000_000n);
    expect(normalizeChainlinkUsdAnswer(3_000n, 4)).to.equal(30_000_000n);
  });

  it("rounds normalized prices down for proceeds and up for costs", function () {
    expect(normalizeChainlinkUsdAnswer(123_456_789n, 10, "down")).to.equal(1_234_567n);
    expect(normalizeChainlinkUsdAnswer(123_456_789n, 10, "up")).to.equal(1_234_568n);
    expect(normalizeChainlinkUsdAnswer(123_456_700n, 10, "up")).to.equal(1_234_567n);
  });

  it("rejects zero/negative answers and unsupported decimal precision", function () {
    expect(() => normalizeChainlinkUsdAnswer(0n, 8)).to.throw("positive");
    expect(() => normalizeChainlinkUsdAnswer(-1n, 8)).to.throw("positive");
    expect(() => normalizeChainlinkUsdAnswer(1n, 19)).to.throw("between 0 and 18");
    expect(() => normalizeChainlinkUsdAnswer(1n, 10, "nearest" as never)).to.throw("roundingMode");
  });

  it("accepts a complete fresh round at the pinned block timestamp", function () {
    expect(validateChainlinkUsdRound(freshRound, 1_800_000_300, 600)).to.deep.equal({
      updatedAt: 1_800_000_000,
      ageSeconds: 300,
    });
  });

  it("rejects stale and future-dated rounds", function () {
    expect(() => validateChainlinkUsdRound(freshRound, 1_800_000_601, 600)).to.throw("stale");
    expect(() => validateChainlinkUsdRound(freshRound, 1_799_999_999, 600)).to.throw("ahead");
  });

  it("rejects incomplete rounds and invalid update timestamps", function () {
    expect(() => validateChainlinkUsdRound({
      ...freshRound, answeredInRound: 24n,
    }, 1_800_000_300, 600)).to.throw("incomplete");
    expect(() => validateChainlinkUsdRound({
      ...freshRound, updatedAt: 0n,
    }, 1_800_000_300, 600)).to.throw("timestamp");
  });

  it("rejects invalid freshness configuration", function () {
    expect(() => validateChainlinkUsdRound(freshRound, 1_800_000_300, 0)).to.throw("positive safe integer");
  });
});
