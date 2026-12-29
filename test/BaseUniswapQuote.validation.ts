import { expect } from "chai";
import {
  validateBaseUniswapQuoteRequest,
  type BaseUniswapQuoteRequest,
} from "../src/engine/baseUniswapQuote";

const validRequest: BaseUniswapQuoteRequest = {
  rpcUrl: "https://example.invalid",
  tokenIn: "0x4200000000000000000000000000000000000006",
  tokenOut: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  amountIn: 1n,
  fee: 500,
};

describe("Base Uniswap quote request validation", function () {
  it("accepts a valid Base quote request and returns checksum addresses", function () {
    const normalized = validateBaseUniswapQuoteRequest(validRequest);
    expect(normalized.tokenIn).to.equal("0x4200000000000000000000000000000000000006");
    expect(normalized.tokenOut).to.equal("0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913");
  });

  it("requires an RPC URL", function () {
    expect(() => validateBaseUniswapQuoteRequest({ ...validRequest, rpcUrl: " " })).to.throw("Base RPC URL");
  });

  it("rejects malformed token addresses", function () {
    expect(() => validateBaseUniswapQuoteRequest({ ...validRequest, tokenIn: "not-an-address" })).to.throw("valid addresses");
  });

  it("rejects identical tokens after address normalization", function () {
    expect(() => validateBaseUniswapQuoteRequest({
      ...validRequest,
      tokenOut: validRequest.tokenIn.toLowerCase(),
    })).to.throw("must differ");
  });

  it("rejects zero-sized quotes", function () {
    expect(() => validateBaseUniswapQuoteRequest({ ...validRequest, amountIn: 0n })).to.throw(RangeError);
  });

  it("rejects an invalid pinned block number", function () {
    expect(() => validateBaseUniswapQuoteRequest({
      ...validRequest,
      blockNumber: -1,
    })).to.throw("blockNumber");
  });

  it("rejects unsupported fee tiers", function () {
    expect(() => validateBaseUniswapQuoteRequest({
      ...validRequest,
      fee: 2500 as BaseUniswapQuoteRequest["fee"],
    })).to.throw("Unsupported Uniswap V3 fee tier");
  });
});
