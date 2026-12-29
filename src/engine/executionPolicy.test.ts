import { describe, expect, it } from "vitest";
import { canExecuteOnChain, FORK_EXECUTION_CHAIN_ID } from "./executionPolicy";

const ENGINE = "0x0000000000000000000000000000000000000001";

describe("fork execution policy", () => {
  it("allows a configured engine on the local mainnet fork", () => {
    expect(canExecuteOnChain(FORK_EXECUTION_CHAIN_ID, ENGINE)).toBe(true);
  });
  it("never allows mainnet transaction execution", () => {
    expect(canExecuteOnChain(1, ENGINE)).toBe(false);
  });
  it("rejects Base and every non-fork chain", () => {\n    expect(canExecuteOnChain(8453, ENGINE)).toBe(false);\n  });\n  it("rejects Sepolia until a separate testnet deployment is configured", () => {
    expect(canExecuteOnChain(11155111, ENGINE)).toBe(false);
  });
  it("rejects a missing or malformed engine address", () => {
    expect(canExecuteOnChain(FORK_EXECUTION_CHAIN_ID, "")).toBe(false);
    expect(canExecuteOnChain(FORK_EXECUTION_CHAIN_ID, "0x1234")).toBe(false);
  });
});
