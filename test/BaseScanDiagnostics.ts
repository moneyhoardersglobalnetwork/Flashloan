import { expect } from "chai";
import {
  classifyBaseScanFailure,
  countBaseScanFailures,
} from "../src/engine/baseScanDiagnostics";

describe("Base scan failure diagnostics", function () {
  it("classifies provider failures separately from venue availability", function () {
    expect(classifyBaseScanFailure("RPC request timed out")).to.equal("rpc");
    expect(classifyBaseScanFailure("HTTP 429 rate limit")).to.equal("rpc");
    expect(classifyBaseScanFailure("Pool does not exist")).to.equal("venue");
    expect(classifyBaseScanFailure("execution reverted: insufficient output")).to.equal("venue");
  });

  it("identifies snapshot integrity failures and preserves an unknown category", function () {
    expect(classifyBaseScanFailure("Quote snapshots did not match the pinned block")).to.equal("snapshot");
    expect(classifyBaseScanFailure("Unexpected provider response")).to.equal("other");
  });

  it("counts each failure category without dropping attempts", function () {
    const counts = countBaseScanFailures([
      { id: "a", intermediateToken: "0x1", reason: "RPC timeout" },
      { id: "b", intermediateToken: "0x2", reason: "Pool unavailable" },
      { id: "c", intermediateToken: "0x3", reason: "Block hash changed" },
      { id: "d", intermediateToken: "0x4", reason: "Unknown issue" },
      { id: "e", intermediateToken: "0x5", reason: "Pool reverted" },
    ]);
    expect(counts).to.deep.equal({ rpc: 1, venue: 2, snapshot: 1, other: 1 });
    expect(Object.values(counts).reduce((sum, value) => sum + value, 0)).to.equal(5);
  });
});
