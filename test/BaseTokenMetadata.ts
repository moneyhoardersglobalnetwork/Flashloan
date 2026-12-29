import { expect } from "chai";
import { formatBaseTokenAmount } from "../src/engine/baseTokenMetadata";

describe("Base token metadata formatting", function () {
  it("formats six-decimal stablecoin amounts in human-readable units", function () {
    expect(formatBaseTokenAmount(1_234_567n, { symbol: "USDC", decimals: 6 })).to.equal("1.234567 USDC");
  });

  it("formats eighteen-decimal token amounts without assuming every token has 18 decimals", function () {
    expect(formatBaseTokenAmount(1_250_000_000_000_000_000n, { symbol: "WETH", decimals: 18 })).to.equal("1.25 WETH");
  });

  it("supports zero-decimal tokens", function () {
    expect(formatBaseTokenAmount(42n, { symbol: "WHOLE", decimals: 0 })).to.equal("42 WHOLE");
  });

  it("rejects empty symbols and unsupported decimal values", function () {
    expect(() => formatBaseTokenAmount(1n, { symbol: " ", decimals: 18 })).to.throw("symbol");
    expect(() => formatBaseTokenAmount(1n, { symbol: "BAD", decimals: 37 })).to.throw("between 0 and 36");
  });
});
