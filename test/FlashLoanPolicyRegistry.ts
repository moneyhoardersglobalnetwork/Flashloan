import { expect } from "chai";
import { describe, it } from "mocha";
import { ethers } from "hardhat";

describe("FlashLoanPolicyRegistry", function () {
  async function deployFixture() {
    const [owner, operator, lender, token, outsider] = await ethers.getSigners();
    const Registry = await ethers.getContractFactory("FlashLoanPolicyRegistry");
    const registry = await Registry.deploy(owner.address);
    const strategyId = ethers.id("DEX_ARBITRAGE");
    await registry.setOperator(operator.address, true);
    await registry.setLender(lender.address, true);
    await registry.setToken(token.address, true);
    await registry.setStrategy(strategyId, true);
    return { registry, owner, operator, lender, token, outsider, strategyId };
  }

  it("accepts a fully allowlisted operation", async function () {
    const { registry, operator, lender, token, strategyId } = await deployFixture();
    expect(await registry.validateOperation(operator.address, lender.address, token.address, strategyId)).to.equal(true);
  });

  it("rejects an unapproved operator", async function () {
    const { registry, outsider, lender, token, strategyId } = await deployFixture();
    await expect(registry.validateOperation(outsider.address, lender.address, token.address, strategyId))
      .to.be.revertedWithCustomError(registry, "OperatorNotApproved");
  });

  it("rejects an unapproved lender", async function () {
    const { registry, operator, outsider, token, strategyId } = await deployFixture();
    await expect(registry.validateOperation(operator.address, outsider.address, token.address, strategyId))
      .to.be.revertedWithCustomError(registry, "LenderNotApproved");
  });

  it("rejects an unapproved token", async function () {
    const { registry, operator, lender, outsider, strategyId } = await deployFixture();
    await expect(registry.validateOperation(operator.address, lender.address, outsider.address, strategyId))
      .to.be.revertedWithCustomError(registry, "TokenNotApproved");
  });

  it("rejects an unapproved strategy", async function () {
    const { registry, operator, lender, token } = await deployFixture();
    await expect(registry.validateOperation(operator.address, lender.address, token.address, ethers.id("UNKNOWN")))
      .to.be.revertedWithCustomError(registry, "StrategyNotApproved");
  });

  it("can be paused by the owner and rejects validation while paused", async function () {
    const { registry, operator, lender, token, strategyId } = await deployFixture();
    await registry.pause();
    await expect(registry.validateOperation(operator.address, lender.address, token.address, strategyId))
      .to.be.revertedWithCustomError(registry, "EnforcedPause");
  });

  it("does not allow non-owners to change policy", async function () {
    const { registry, outsider } = await deployFixture();
    await expect((registry.connect(outsider) as any).setOperator(outsider.address, true))
      .to.be.revertedWithCustomError(registry, "OwnableUnauthorizedAccount");
  });

  it("rejects zero addresses and empty strategy identifiers", async function () {
    const { registry } = await deployFixture();
    await expect(registry.setOperator(ethers.ZeroAddress, true)).to.be.revertedWithCustomError(registry, "ZeroAddress");
    await expect(registry.setStrategy(ethers.ZeroHash, true)).to.be.revertedWithCustomError(registry, "ZeroStrategyId");
  });
});
