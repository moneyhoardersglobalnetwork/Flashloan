import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";

describe("BaseUniswapV3RoundTripExecutor", function () {
  async function fixture() {
    const [owner, operator, outsider] = await ethers.getSigners();
    const Token = await ethers.getContractFactory("MockFlashToken");
    const asset = await Token.deploy();
    const intermediate = await Token.deploy();
    const pool500 = await Token.deploy();
    const pool3000 = await Token.deploy();

    const Factory = await ethers.getContractFactory("MockUniswapV3Factory");
    const factory = await Factory.deploy();
    const Router = await ethers.getContractFactory("MockUniswapV3SwapRouter02");
    const router = await Router.deploy();
    const Policy = await ethers.getContractFactory("DexExecutionPolicy");
    const policy = await Policy.deploy(owner.address);

    const Executor = await ethers.getContractFactory("BaseUniswapV3RoundTripExecutor");
    const executor = await Executor.deploy();
    const Adapter = await ethers.getContractFactory("UniswapV3SingleHopAdapter");
    const adapter = await Adapter.deploy(
      await executor.getAddress(), await factory.getAddress(), await router.getAddress(), await policy.getAddress()
    );
    await executor.setAdapter(await adapter.getAddress());

    const feeFirst = 500;
    const feeSecond = 3000;
    await factory.setPool(await asset.getAddress(), await intermediate.getAddress(), feeFirst, await pool500.getAddress());
    await factory.setPool(await asset.getAddress(), await intermediate.getAddress(), feeSecond, await pool3000.getAddress());

    await policy.setRouter(await router.getAddress(), true);
    await policy.setPool(await pool500.getAddress(), true);
    await policy.setPool(await pool3000.getAddress(), true);
    await policy.setToken(await asset.getAddress(), true);
    await policy.setToken(await intermediate.getAddress(), true);
    const selector = router.interface.getFunction("exactInputSingle")!.selector;
    await policy.setSelector(await router.getAddress(), selector, true);

    const AavePool = await ethers.getContractFactory("MockAavePool");
    const aavePool = await AavePool.deploy(1n);
    const Provider = await ethers.getContractFactory("MockPoolAddressesProvider");
    const provider = await Provider.deploy(await aavePool.getAddress());
    const Registry = await ethers.getContractFactory("FlashLoanPolicyRegistry");
    const registry = await Registry.deploy(owner.address);
    const Engine = await ethers.getContractFactory("AaveV3BaseFlashEngine");
    const engine = await Engine.deploy(
      owner.address, await provider.getAddress(), await registry.getAddress(), await executor.getAddress()
    );
    await executor.setEngine(await engine.getAddress());

    const strategyId = ethers.id("BASE_UNISWAP_V3_ROUND_TRIP");
    await registry.setOperator(operator.address, true);
    await registry.setLender(await aavePool.getAddress(), true);
    await registry.setToken(await asset.getAddress(), true);
    await registry.setStrategy(strategyId, true);

    await asset.mint(await aavePool.getAddress(), 10_000n);
    await intermediate.mint(await router.getAddress(), 10_000n);
    await asset.mint(await router.getAddress(), 10_000n);
    await router.setAmountOutForPair(await asset.getAddress(), await intermediate.getAddress(), 110n);
    await router.setAmountOutForPair(await intermediate.getAddress(), await asset.getAddress(), 103n);

    return {
      owner, operator, outsider, asset, intermediate, pool500, pool3000, factory,
      router, policy, executor, adapter, aavePool, provider, registry, engine, strategyId,
      feeFirst, feeSecond
    };
  }

  async function encodeRoute(
    intermediateToken: string,
    feeFirst: number,
    feeSecond: number,
    minFinalOut = 103n,
    deadline?: bigint
  ) {
    const routeDeadline = deadline ?? BigInt((await time.latest()) + 300);
    return ethers.AbiCoder.defaultAbiCoder().encode(
      ["tuple(address intermediateToken,uint24 firstFee,uint24 secondFee,uint256 minIntermediateOut,uint256 minFinalOut,uint256 deadline)"],
      [[intermediateToken, feeFirst, feeSecond, 110n, minFinalOut, routeDeadline]]
    );
  }

  it("executes both swaps inside the Aave callback and repays principal plus premium", async function () {
    const f = await fixture();
    const params = await encodeRoute(await f.intermediate.getAddress(), f.feeFirst, f.feeSecond);
    await (f.engine.connect(f.operator) as any).startFlashLoan(
      await f.asset.getAddress(), 100n, f.strategyId, params, 1n, 1n, (await time.latest()) + 300
    );

    expect(await f.asset.balanceOf(await f.engine.getAddress())).to.equal(2n);
    expect(await f.intermediate.balanceOf(await f.executor.getAddress())).to.equal(0n);
    expect(await f.asset.balanceOf(await f.executor.getAddress())).to.equal(0n);
    expect(await f.asset.allowance(await f.engine.getAddress(), await f.aavePool.getAddress())).to.equal(0n);
    expect(await f.asset.allowance(await f.executor.getAddress(), await f.adapter.getAddress())).to.equal(0n);
    expect(await f.intermediate.allowance(await f.executor.getAddress(), await f.adapter.getAddress())).to.equal(0n);
  });

  it("atomically reverts the complete flash loan when the return leg misses its minimum", async function () {
    const f = await fixture();
    const params = await encodeRoute(await f.intermediate.getAddress(), f.feeFirst, f.feeSecond, 104n);
    await expect((f.engine.connect(f.operator) as any).startFlashLoan(
      await f.asset.getAddress(), 100n, f.strategyId, params, 1n, 1n, (await time.latest()) + 300
    )).to.be.revertedWith("TOO_LITTLE_RECEIVED");

    expect(await f.asset.balanceOf(await f.engine.getAddress())).to.equal(0n);
    expect(await f.asset.balanceOf(await f.aavePool.getAddress())).to.equal(10_000n);
    expect(await f.engine.operationActive()).to.equal(false);
  });

  it("rejects attempts to configure the engine more than once", async function () {
    const f = await fixture();
    await expect(f.executor.setEngine(await f.engine.getAddress()))
      .to.be.revertedWithCustomError(f.executor, "EngineAlreadySet");
  });

  it("rejects binding an engine that does not point back to this executor", async function () {
    const f = await fixture();
    const Executor = await ethers.getContractFactory("BaseUniswapV3RoundTripExecutor");
    const unboundExecutor = await Executor.deploy();
    const Adapter = await ethers.getContractFactory("UniswapV3SingleHopAdapter");
    const adapter = await Adapter.deploy(
      await unboundExecutor.getAddress(), await f.factory.getAddress(),
      await f.router.getAddress(), await f.policy.getAddress()
    );
    await unboundExecutor.setAdapter(await adapter.getAddress());

    const MockExecutor = await ethers.getContractFactory("MockStrategyExecutor");
    const wrongStrategyExecutor = await MockExecutor.deploy(1n);
    const Engine = await ethers.getContractFactory("AaveV3BaseFlashEngine");
    const wrongEngine = await Engine.deploy(
      f.owner.address, await f.provider.getAddress(), await f.registry.getAddress(),
      await wrongStrategyExecutor.getAddress()
    );

    await expect(unboundExecutor.setEngine(await wrongEngine.getAddress()))
      .to.be.revertedWithCustomError(unboundExecutor, "InvalidConfiguration");
  });

  it("rejects calls from an address other than the configured engine", async function () {
    const f = await fixture();
    await expect((f.executor.connect(f.outsider) as any).execute(
      await f.asset.getAddress(), 100n, "0x"
    )).to.be.revertedWithCustomError(f.executor, "Unauthorized");
  });
  it("rejects an expired route before moving either token", async function () {
    const f = await fixture();
    const params = await encodeRoute(await f.intermediate.getAddress(), f.feeFirst, f.feeSecond, 103n, 0n);
    await expect((f.engine.connect(f.operator) as any).startFlashLoan(
      await f.asset.getAddress(), 100n, f.strategyId, params, 1n, 1n, (await time.latest()) + 300
    )).to.be.revertedWithCustomError(f.executor, "InvalidRoute");

    expect(await f.asset.balanceOf(await f.executor.getAddress())).to.equal(0n);
    expect(await f.intermediate.balanceOf(await f.executor.getAddress())).to.equal(0n);
    expect(await f.asset.allowance(await f.engine.getAddress(), await f.executor.getAddress())).to.equal(0n);
  });

  it("rejects a malformed route payload atomically", async function () {
    const f = await fixture();
    await expect((f.engine.connect(f.operator) as any).startFlashLoan(
      await f.asset.getAddress(), 100n, f.strategyId, "0x1234", 1n, 1n, (await time.latest()) + 300
    )).to.be.reverted;

    expect(await f.asset.balanceOf(await f.executor.getAddress())).to.equal(0n);
    expect(await f.intermediate.balanceOf(await f.executor.getAddress())).to.equal(0n);
    expect(await f.engine.operationActive()).to.equal(false);
  });

  it("rejects replacing the adapter after the one-time binding", async function () {
    const f = await fixture();
    await expect(f.executor.setAdapter(await f.adapter.getAddress()))
      .to.be.revertedWithCustomError(f.executor, "AdapterAlreadySet");
  });

  it("rejects an adapter that is bound to a different executor", async function () {
    const f = await fixture();
    const Executor = await ethers.getContractFactory("BaseUniswapV3RoundTripExecutor");
    const otherExecutor = await Executor.deploy();
    const Adapter = await ethers.getContractFactory("UniswapV3SingleHopAdapter");
    const wrongAdapter = await Adapter.deploy(
      await otherExecutor.getAddress(), await f.factory.getAddress(),
      await f.router.getAddress(), await f.policy.getAddress()
    );

    const unconfigured = await Executor.deploy();
    await expect(unconfigured.setAdapter(await wrongAdapter.getAddress()))
      .to.be.revertedWithCustomError(unconfigured, "InvalidConfiguration");
  });

  it("rejects route deadlines more than five minutes ahead", async function () {
    const f = await fixture();
    const latest = await time.latest();
    const params = await encodeRoute(
      await f.intermediate.getAddress(), f.feeFirst, f.feeSecond, 103n, BigInt(latest + 302)
    );
    await expect((f.engine.connect(f.operator) as any).startFlashLoan(
      await f.asset.getAddress(), 100n, f.strategyId, params, 1n, 1n, latest + 600
    )).to.be.revertedWithCustomError(f.executor, "InvalidRoute");

    expect(await f.engine.operationActive()).to.equal(false);
    expect(await f.asset.balanceOf(await f.executor.getAddress())).to.equal(0n);
  });

});
