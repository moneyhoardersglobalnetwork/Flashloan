import { expect } from "chai";
import {
  readBaseAaveFlashLoanPremium,
  BASE_AAVE_POOL_ADDRESSES_PROVIDER,
} from "../src/engine/baseAavePremium";

describe("Base Aave premium reader input validation", function () {
  it("rejects an empty RPC URL", async function () {
    try {
      await readBaseAaveFlashLoanPremium({ rpcUrl: " " });
      throw new Error("Expected invalid RPC URL");
    } catch (error) {
      expect(error).to.be.instanceOf(Error);
      expect((error as Error).message).to.include("RPC URL");
    }
  });

  it("rejects an invalid addresses provider address", async function () {
    try {
      await readBaseAaveFlashLoanPremium({ rpcUrl: "https://base.example.invalid", addressesProviderAddress: "bad" });
      throw new Error("Expected invalid provider address");
    } catch (error) {
      expect((error as Error).message).to.include("must be valid");
    }
  });

  it("rejects an invalid pinned block number", async function () {
    try {
      await readBaseAaveFlashLoanPremium({ rpcUrl: "https://base.example.invalid", blockNumber: 0 });
      throw new Error("Expected invalid block");
    } catch (error) {
      expect((error as Error).message).to.include("positive safe integer");
    }
  });

  it("uses the documented Base Aave addresses provider by default", function () {
    expect(BASE_AAVE_POOL_ADDRESSES_PROVIDER).to.equal("0xe20fCBdBfFC4Dd138cE8b2E6FBb6CB49777ad64D");
  });
});
