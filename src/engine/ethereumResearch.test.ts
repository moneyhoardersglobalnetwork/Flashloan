import { describe, expect, it } from "vitest";
import { ETHEREUM_ADDRESSES, getUniswapV4EthUsdcPoolId } from "./ethereumResearch";

describe("Uniswap V4 Ethereum pool identity", () => {
  it("reconstructs the published ETH/USDC VolatilePairHook pool ID", () => {
    expect(getUniswapV4EthUsdcPoolId().toLowerCase()).toBe(
      ETHEREUM_ADDRESSES.uniswapV4EthUsdcPoolId.toLowerCase(),
    );
  });
});
