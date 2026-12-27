import { expect } from "chai";
import { validateBaseAerodromeQuoteRequest } from "../src/engine/baseAerodromeQuote";

const WETH = "0x4200000000000000000000000000000000000006";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

describe("Base Aerodrome quote request validation", function () {
  it("normalizes valid Base token addresses and accepts volatile pools", function () {
    expect(validateBaseAerodromeQuoteRequest({
      rpcUrl: "https://base.example/rpc",
      tokenIn: WETH.toLowerCase(),
      tokenOut: USDC,
      amountIn: 1n,
      stable: false,
    })).to.deep.equal({ tokenIn: WETH, tokenOut: USDC });
  });

  it("accepts stable pool selection as an explicit boolean", function () {
    expect(validateBaseAerodromeQuoteRequest({
      rpcUrl: "https://base.example/rpc",
      tokenIn: WETH,
      tokenOut: USDC,
      amountIn: 1n,
      stable: true,
    }).tokenIn).to.equal(WETH);
  });

  it("rejects missing RPC URL", function () {
    expect(() => validateBaseAerodromeQuoteRequest({
      rpcUrl: " ", tokenIn: WETH, tokenOut: USDC, amountIn: 1n, stable: false,
    })).to.throw("Base RPC URL");
  });

  it("rejects invalid or identical token addresses", function () {
    expect(() => validateBaseAerodromeQuoteRequest({
      rpcUrl: "rpc", tokenIn: "bad", tokenOut: USDC, amountIn: 1n, stable: false,
    })).to.throw("valid addresses");
    expect(() => validateBaseAerodromeQuoteRequest({
      rpcUrl: "rpc", tokenIn: WETH, tokenOut: WETH, amountIn: 1n, stable: false,
    })).to.throw("must differ");
  });

  it("rejects zero or negative input amounts", function () {
    for (const amountIn of [0n, -1n]) {
      expect(() => validateBaseAerodromeQuoteRequest({
        rpcUrl: "rpc", tokenIn: WETH, tokenOut: USDC, amountIn, stable: false,
      })).to.throw("greater than zero");
    }
  });

  it("rejects invalid pinned block numbers", function () {
    for (const blockNumber of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => validateBaseAerodromeQuoteRequest({
        rpcUrl: "rpc", tokenIn: WETH, tokenOut: USDC, amountIn: 1n, stable: false, blockNumber,
      })).to.throw("positive safe integer");
    }
  });
});
