import { expect } from "chai";
import { describeBaseRouteLeg, formatBaseRouteTokenAmount } from "../src/engine/baseRoutePresentation";
import type { BaseAerodromeQuote } from "../src/engine/baseAerodromeQuote";
import type { BaseUniswapQuote } from "../src/engine/baseUniswapQuote";

const WETH = "0x4200000000000000000000000000000000000006";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

const uniswap: BaseUniswapQuote = {
  chainId: 8453, tokenIn: WETH, tokenOut: USDC, amountIn: 10n ** 18n,
  amountOut: 2_500_000n, fee: 500, gasEstimate: 123_456n, blockNumber: 10,
  blockHash: "0x" + "ab".repeat(32), blockTimestamp: 100,
  quoter: "0x0000000000000000000000000000000000000001",
};
const aerodrome: BaseAerodromeQuote = {
  chainId: 8453, venue: "aerodrome-v2", tokenIn: USDC, tokenOut: WETH,
  amountIn: 2_500_000n, amountOut: 10n ** 18n, stable: true,
  pool: "0x0000000000000000000000000000000000000002",
  factory: "0x0000000000000000000000000000000000000003",
  router: "0x0000000000000000000000000000000000000004",
  blockNumber: 10, blockHash: "0x" + "ab".repeat(32), blockTimestamp: 100,
};

describe("Base route presentation", function () {
  it("describes Uniswap fee tier and keeps its gas figure labeled as a quoter estimate", function () {
    expect(describeBaseRouteLeg(uniswap)).to.deep.equal({
      venue: "Uniswap V3", pool: "0.05% fee tier", detail: "Quoter gas estimate: 123456 units",
    });
  });

  it("describes Aerodrome stable and volatile pool types with the resolved pool address", function () {
    expect(describeBaseRouteLeg(aerodrome)).to.deep.equal({
      venue: "Aerodrome V2", pool: "Stable pool",
      detail: "Pool 0x0000000000000000000000000000000000000002",
    });
    expect(describeBaseRouteLeg({ ...aerodrome, stable: false }).pool).to.equal("Volatile pool");
  });

  it("formats WETH, metadata-backed tokens, and safe raw-unit fallbacks", function () {
    const metadata = { [USDC.toLowerCase()]: { symbol: "USDC", decimals: 6 } };
    expect(formatBaseRouteTokenAmount(10n ** 18n, WETH, metadata)).to.equal("1.0 WETH");
    expect(formatBaseRouteTokenAmount(2_500_000n, USDC, metadata)).to.equal("2.5 USDC");
    expect(formatBaseRouteTokenAmount(123n, "0x0000000000000000000000000000000000000009", {}))
      .to.equal("123 raw units · 0x0000000000000000000000000000000000000009");
  });
});
