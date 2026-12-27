import { expect } from "chai";
import { ethers } from "hardhat";
import { describe, it } from "mocha";

describe("DexExecutionPolicy", function () {
  async function fixture() {
    const [owner, outsider] = await ethers.getSigners();
    const Token = await ethers.getContractFactory("MockFlashToken");
    const router = await Token.deploy();
    const pool = await Token.deploy();
    const tokenIn = await Token.deploy();
    const tokenOut = await Token.deploy();
    const Policy = await ethers.getContractFactory("DexExecutionPolicy");
    const policy = await Policy.deploy(owner.address);
    const selector = "0x12345678";
    await policy.setRouter(await router.getAddress(), true);
    await policy.setPool(await pool.getAddress(), true);
    await policy.setToken(await tokenIn.getAddress(), true);
    await policy.setToken(await tokenOut.getAddress(), true);
    await policy.setSelector(await router.getAddress(), selector, true);
    return { owner, outsider, router, pool, tokenIn, tokenOut, policy, selector };
  }

  async function validate(f: Awaited<ReturnType<typeof fixture>>, overrides: Partial<{ router: string; pool: string; tokenIn: string; tokenOut: string; amountIn: bigint; minAmountOut: bigint; data: string }> = {}) {
    return f.policy.validateSwap(
      overrides.router ?? await f.router.getAddress(),
      overrides.pool ?? await f.pool.getAddress(),
      overrides.tokenIn ?? await f.tokenIn.getAddress(),
      overrides.tokenOut ?? await f.tokenOut.getAddress(),
      overrides.amountIn ?? 100n,
      overrides.minAmountOut ?? 95n,
      overrides.data ?? (f.selector + "00".repeat(32))
    );
  }

  it("accepts a fully allowlisted venue envelope", async function () {
    const f = await fixture();
    expect(await validate(f)).to.equal(true);
  });

  it("rejects an unapproved router", async function () {
    const f = await fixture();
    await expect(validate(f, { router: await f.outsider.getAddress() }))
      .to.be.revertedWithCustomError(f.policy, "AddressHasNoCode");
  });

  it("rejects a router that has code but is not allowlisted", async function () {
    const f = await fixture();
    const otherRouter = await (await ethers.getContractFactory("MockFlashToken")).deploy();
    await expect(validate(f, { router: await otherRouter.getAddress() }))
      .to.be.revertedWithCustomError(f.policy, "RouterNotApproved");
  });

  it("rejects an unapproved pool", async function () {
    const f = await fixture();
    const otherPool = await (await ethers.getContractFactory("MockFlashToken")).deploy();
    await expect(validate(f, { pool: await otherPool.getAddress() }))
      .to.be.revertedWithCustomError(f.policy, "PoolNotApproved");
  });

  it("rejects unapproved tokens", async function () {
    const f = await fixture();
    const otherToken = await (await ethers.getContractFactory("MockFlashToken")).deploy();
    await expect(validate(f, { tokenOut: await otherToken.getAddress() }))
      .to.be.revertedWithCustomError(f.policy, "TokenNotApproved");
  });

  it("rejects a selector not approved for that router", async function () {
    const f = await fixture();
    await expect(validate(f, { data: "0x87654321" + "00".repeat(32) }))
      .to.be.revertedWithCustomError(f.policy, "SelectorNotApproved");
  });

  it("rejects empty calldata and oversized calldata", async function () {
    const f = await fixture();
    await expect(validate(f, { data: "0x" }))
      .to.be.revertedWithCustomError(f.policy, "InvalidCalldataLength");
    await expect(validate(f, { data: "0x12345678" + "00".repeat(4093) }))
      .to.be.revertedWithCustomError(f.policy, "InvalidCalldataLength");
  });

  it("rejects zero swap bounds and identical tokens", async function () {
    const f = await fixture();
    await expect(validate(f, { amountIn: 0n }))
      .to.be.revertedWithCustomError(f.policy, "InvalidSwapBounds");
    await expect(validate(f, { minAmountOut: 0n }))
      .to.be.revertedWithCustomError(f.policy, "InvalidSwapBounds");
    await expect(validate(f, { tokenOut: await f.tokenIn.getAddress() }))
      .to.be.revertedWithCustomError(f.policy, "IdenticalTokens");
  });

  it("rejects validation while paused", async function () {
    const f = await fixture();
    await f.policy.pause();
    await expect(validate(f)).to.be.revertedWithCustomError(f.policy, "EnforcedPause");
  });

  it("restricts policy changes to the owner", async function () {
    const f = await fixture();
    await expect((f.policy.connect(f.outsider) as any).setRouter(await f.router.getAddress(), false))
      .to.be.revertedWithCustomError(f.policy, "OwnableUnauthorizedAccount");
  });

  it("requires a router to be allowlisted before approving its selector", async function () {
    const f = await fixture();
    const otherRouter = await (await ethers.getContractFactory("MockFlashToken")).deploy();
    await expect(f.policy.setSelector(await otherRouter.getAddress(), "0x12345678", true))
      .to.be.revertedWithCustomError(f.policy, "RouterNotApproved");
  });
});
