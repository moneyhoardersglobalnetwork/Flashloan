import { expect } from "chai";
import { ethers } from "hardhat";
import { describe, it } from "mocha";
import { quoteBaseAerodromeExactInput } from "../src/engine/baseAerodromeQuote";
import { fetchBaseCrossVenueRoundTripQuotes } from "../src/engine/baseRoundTrip";
import { scanBaseCrossVenueRoutes } from "../src/engine/baseCrossVenueScanner";

const forkEnabled = Boolean(process.env.BASE_FORK_RPC_URL);
const run = forkEnabled ? describe : describe.skip;
const BASE_WETH = "0x4200000000000000000000000000000000000006";
const BASE_USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const AERODROME_ROUTER = "0xcF77a3Ba9A5CA399B7c97c74d54e5b1Beb874E43";

run("Aerodrome Base fork read-only smoke checks", function () {
  it("resolves the official router factory and quotes a live volatile pool at one block", async function () {
    expect((await ethers.provider.getNetwork()).chainId).to.equal(8453n);
    for (const address of [BASE_WETH, BASE_USDC, AERODROME_ROUTER]) {
      expect(await ethers.provider.getCode(address)).not.to.equal("0x");
    }

    const quote = await quoteBaseAerodromeExactInput({
      rpcUrl: process.env.BASE_FORK_RPC_URL!,
      tokenIn: BASE_WETH,
      tokenOut: BASE_USDC,
      amountIn: ethers.parseEther("0.0001"),
      stable: false,
    });
    expect(quote.chainId).to.equal(8453);
    expect(quote.venue).to.equal("aerodrome-v2");
    expect(quote.amountOut).to.be.greaterThan(0n);
    expect(quote.blockNumber).to.be.greaterThan(0);
    expect(quote.blockHash).to.match(/^0x[0-9a-fA-F]{64}$/);
    expect(await ethers.provider.getCode(quote.factory)).not.to.equal("0x");
    expect(await ethers.provider.getCode(quote.pool)).not.to.equal("0x");
  });

  it("quotes a Uniswap-to-Aerodrome round trip at one shared block", async function () {
    const route = await fetchBaseCrossVenueRoundTripQuotes({
      rpcUrl: process.env.BASE_FORK_RPC_URL!,
      borrowedToken: BASE_WETH,
      intermediateToken: BASE_USDC,
      borrowedAmount: ethers.parseEther("0.0001"),
      uniswapFee: 500,
      aerodromeStable: false,
    });
    expect(route.secondLeg.venue).to.equal("aerodrome-v2");
    expect(route.firstLeg.tokenOut.toLowerCase()).to.equal(route.secondLeg.tokenIn.toLowerCase());
    expect(route.secondLeg.amountIn).to.equal(route.firstLeg.amountOut);
    expect(route.firstLeg.blockNumber).to.equal(route.secondLeg.blockNumber);
    expect(route.firstLeg.blockHash).to.equal(route.secondLeg.blockHash);
    expect(route.secondLeg.amountOut).to.be.greaterThan(0n);
  });


  it("scans both venue directions with a shared pinned block and isolated pool failures", async function () {
    const result = await scanBaseCrossVenueRoutes({
      rpcUrl: process.env.BASE_FORK_RPC_URL!,
      borrowedToken: BASE_WETH,
      borrowedAmount: ethers.parseEther("0.0001"),
      intermediateTokens: [BASE_USDC],
      uniswapFeeTiers: [500],
      aerodromePoolTypes: [false],
      concurrency: 1,
    });
    expect(result.chainId).to.equal(8453);
    expect(result.attemptedRoutes).to.equal(2);
    expect(result.candidates.length + result.failures.length).to.equal(2);
    for (const candidate of result.candidates) {
      expect(candidate.blockNumber).to.equal(result.blockNumber);
      expect(candidate.blockHash).to.equal(result.blockHash);
      expect(candidate.firstLeg.blockNumber).to.equal(candidate.secondLeg.blockNumber);
      expect(candidate.firstLeg.blockHash).to.equal(candidate.secondLeg.blockHash);
    }
  });

});
