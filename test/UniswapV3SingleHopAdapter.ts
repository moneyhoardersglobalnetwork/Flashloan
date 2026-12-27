import { expect } from "chai";
import { ethers } from "hardhat";
import { describe, it } from "mocha";

describe("UniswapV3SingleHopAdapter", function () {
  async function fixture() {
    const [owner, outsider] = await ethers.getSigners();
    const Token = await ethers.getContractFactory("MockFlashToken");
    const tokenIn = await Token.deploy();
    const tokenOut = await Token.deploy();
    const pool = await Token.deploy();
    const Factory = await ethers.getContractFactory("MockUniswapV3Factory");
    const factory = await Factory.deploy();
    const Router = await ethers.getContractFactory("MockUniswapV3SwapRouter02");
    const router = await Router.deploy();
    const Executor = await ethers.getContractFactory("MockDexExecutor");
    const executor = await Executor.deploy();
    const Policy = await ethers.getContractFactory("DexExecutionPolicy");
    const policy = await Policy.deploy(owner.address);
    const fee = 500;
    const selector = router.interface.getFunction("exactInputSingle")!.selector;
    await factory.setPool(await tokenIn.getAddress(), await tokenOut.getAddress(), fee, await pool.getAddress());
    await policy.setRouter(await router.getAddress(), true);
    await policy.setPool(await pool.getAddress(), true);
    await policy.setToken(await tokenIn.getAddress(), true);
    await policy.setToken(await tokenOut.getAddress(), true);
    await policy.setSelector(await router.getAddress(), selector, true);
    const Adapter = await ethers.getContractFactory("UniswapV3SingleHopAdapter");
    const adapter = await Adapter.deploy(
      await executor.getAddress(), await factory.getAddress(), await router.getAddress(), await policy.getAddress()
    );
    await tokenIn.mint(await executor.getAddress(), 1000n);
    await tokenOut.mint(await router.getAddress(), 2000n);
    await router.setAmountOut(120n);
    return { owner, outsider, tokenIn, tokenOut, pool, factory, router, executor, policy, adapter, fee };
  }

  it("executes an allowlisted exact-input swap and returns output to the executor", async function () {
    const f = await fixture();
    const amountOut = await f.executor.runSwap(
      await f.adapter.getAddress(), await f.tokenIn.getAddress(), await f.tokenOut.getAddress(),
      f.fee, 100n, 110n, (await ethers.provider.getBlock("latest"))!.timestamp + 60
    );
    expect(amountOut).to.equal(120n);
    expect(await f.tokenOut.balanceOf(await f.executor.getAddress())).to.equal(120n);
    expect(await f.tokenIn.balanceOf(await f.adapter.getAddress())).to.equal(0n);
    expect(await f.tokenOut.balanceOf(await f.adapter.getAddress())).to.equal(0n);
    expect(await f.tokenIn.allowance(await f.adapter.getAddress(), await f.router.getAddress())).to.equal(0n);
  });

  it("rejects callers other than the immutable executor", async function () {
    const f = await fixture();
    await expect(f.adapter.connect(f.outsider).swapExactInputSingle(
      await f.tokenIn.getAddress(), await f.tokenOut.getAddress(), f.fee, 100n, 100n,
      (await ethers.provider.getBlock("latest"))!.timestamp + 60
    )).to.be.revertedWithCustomError(f.adapter, "UnauthorizedExecutor");
  });

  it("rejects a missing factory pool", async function () {
    const f = await fixture();
    await expect(f.executor.runSwap(
      await f.adapter.getAddress(), await f.tokenIn.getAddress(), await f.tokenOut.getAddress(),
      3000, 100n, 100n, (await ethers.provider.getBlock("latest"))!.timestamp + 60
    )).to.be.revertedWithCustomError(f.adapter, "PoolNotFound");
  });

  it("rejects an expired deadline", async function () {
    const f = await fixture();
    await expect(f.executor.runSwap(
      await f.adapter.getAddress(), await f.tokenIn.getAddress(), await f.tokenOut.getAddress(),
      f.fee, 100n, 100n, 1
    )).to.be.revertedWithCustomError(f.adapter, "Expired");
  });

  it("rejects an unapproved pool even when the factory returns it", async function () {
    const f = await fixture();
    await f.policy.setPool(await f.pool.getAddress(), false);
    await expect(f.executor.runSwap(
      await f.adapter.getAddress(), await f.tokenIn.getAddress(), await f.tokenOut.getAddress(),
      f.fee, 100n, 100n, (await ethers.provider.getBlock("latest"))!.timestamp + 60
    )).to.be.revertedWithCustomError(f.policy, "PoolNotApproved");
  });

  it("rejects output below the caller's minimum", async function () {
    const f = await fixture();
    await expect(f.executor.runSwap(
      await f.adapter.getAddress(), await f.tokenIn.getAddress(), await f.tokenOut.getAddress(),
      f.fee, 100n, 121n, (await ethers.provider.getBlock("latest"))!.timestamp + 60
    )).to.be.revertedWith("TOO_LITTLE_RECEIVED");
  });

  it("rejects a router that does not spend the complete input amount", async function () {
    const f = await fixture();
    await f.router.setSpendInput(false);
    await expect(f.executor.runSwap(
      await f.adapter.getAddress(), await f.tokenIn.getAddress(), await f.tokenOut.getAddress(),
      f.fee, 100n, 100n, (await ethers.provider.getBlock("latest"))!.timestamp + 60
    )).to.be.revertedWithCustomError(f.adapter, "InputNotFullySpent");
  });
});
