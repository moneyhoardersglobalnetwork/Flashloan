import { expect } from "chai";
import { ethers } from "hardhat";
import { describe, it } from "mocha";
import { time } from "@nomicfoundation/hardhat-network-helpers";
describe("AaveV3BaseFlashEngine", function () {
  async function fixture(extraReturn = 4n, premium = 1n) {
    const [owner, operator, outsider] = await ethers.getSigners();

    const Token = await ethers.getContractFactory("MockFlashToken");
    const token = await Token.deploy();
    const Pool = await ethers.getContractFactory("MockAavePool");
    const pool = await Pool.deploy(premium);
    const Provider = await ethers.getContractFactory("MockPoolAddressesProvider");
    const provider = await Provider.deploy(await pool.getAddress());
    const Executor = await ethers.getContractFactory("MockStrategyExecutor");
    const executor = await Executor.deploy(extraReturn);
    const Registry = await ethers.getContractFactory("FlashLoanPolicyRegistry");
    const registry = await Registry.deploy(owner.address);

    const Engine = await ethers.getContractFactory("AaveV3BaseFlashEngine");
    const engine = await Engine.deploy(
      owner.address,
      await provider.getAddress(),
      await registry.getAddress(),
      await executor.getAddress()
    );

    const strategyId = ethers.id("TEST_STRATEGY");
    await registry.setOperator(operator.address, true);
    await registry.setLender(await pool.getAddress(), true);
    await registry.setToken(await token.getAddress(), true);
    await registry.setStrategy(strategyId, true);

    const amount = ethers.parseEther("100");
    await token.mint(await pool.getAddress(), ethers.parseEther("1000"));
    await token.mint(await executor.getAddress(), ethers.parseEther("1000"));

    return { owner, operator, outsider, token, pool, provider, executor, registry, engine, strategyId, amount };
  }

  async function start(f: Awaited<ReturnType<typeof fixture>>, params = "0x1234") {
    const deadline = (await time.latest()) + 300;
    return (f.engine.connect(f.operator) as any).startFlashLoan(
      await f.token.getAddress(), f.amount, f.strategyId, params, 1n, 2n, deadline
    );
  }

  it("executes a policy-approved loan and preserves the minimum profit after repayment", async function () {
    const f = await fixture(4n, 1n);
    const deadline = (await time.latest()) + 300;
    await (f.engine.connect(f.operator) as any).startFlashLoan(
      await f.token.getAddress(), f.amount, f.strategyId, "0x1234", 2n, 1n, deadline
    );
    expect(await f.engine.operationActive()).to.equal(false);
    expect(await f.token.balanceOf(await f.engine.getAddress())).to.equal(3n);
  });

  it("rechecks the token allowlist immediately before requesting a loan", async function () {
    const f = await fixture();
    await f.registry.setToken(await f.token.getAddress(), false);
    await expect(start(f)).to.be.revertedWithCustomError(f.registry, "TokenNotApproved");
  });

  it("honors a paused policy registry even when the engine itself is not paused", async function () {
    const f = await fixture();
    await f.registry.pause();
    await expect(start(f)).to.be.revertedWithCustomError(f.registry, "EnforcedPause");
  });

  it("rejects token addresses without deployed contract code", async function () {
    const f = await fixture();
    await f.registry.setToken(f.outsider.address, true);
    const deadline = (await time.latest()) + 300;
    await expect((f.engine.connect(f.operator) as any).startFlashLoan(
      f.outsider.address, f.amount, f.strategyId, "0x", 1n, 1n, deadline
    )).to.be.revertedWithCustomError(f.engine, "InvalidConfiguration");
  });

  it("rejects direct callbacks when no loan is active", async function () {
    const f = await fixture();
    await expect(f.engine.executeOperation(
      await f.token.getAddress(), f.amount, 1n, await f.engine.getAddress(), "0x"
    )).to.be.revertedWithCustomError(f.engine, "NoActiveOperation");
  });

  it("rejects callers that are not approved operators", async function () {
    const f = await fixture();
    const deadline = (await time.latest()) + 300;
    await expect((f.engine.connect(f.outsider) as any).startFlashLoan(
      await f.token.getAddress(), f.amount, f.strategyId, "0x", 1n, 1n, deadline
    )).to.be.revertedWithCustomError(f.registry, "OperatorNotApproved");
  });

  it("rejects a lender premium above the caller's bound", async function () {
    const f = await fixture(4n, 2n);
    const deadline = (await time.latest()) + 300;
    await expect((f.engine.connect(f.operator) as any).startFlashLoan(
      await f.token.getAddress(), f.amount, f.strategyId, "0x", 2n, 1n, deadline
    )).to.be.revertedWithCustomError(f.engine, "PremiumTooHigh");
  });

  it("reverts when the strategy does not return the minimum net profit", async function () {
    const f = await fixture(2n, 1n);
    const deadline = (await time.latest()) + 300;
    await expect((f.engine.connect(f.operator) as any).startFlashLoan(
      await f.token.getAddress(), f.amount, f.strategyId, "0x", 2n, 1n, deadline
    )).to.be.revertedWithCustomError(f.engine, "InsufficientProfit");
  });

  it("blocks new loans while paused", async function () {
    const f = await fixture();
    await f.engine.pause();
    const deadline = (await time.latest()) + 300;
    await expect((f.engine.connect(f.operator) as any).startFlashLoan(
      await f.token.getAddress(), f.amount, f.strategyId, "0x", 1n, 1n, deadline
    )).to.be.revertedWithCustomError(f.engine, "EnforcedPause");
  });

  it("rejects expired deadlines before calling the lender", async function () {
    const f = await fixture();
    await expect((f.engine.connect(f.operator) as any).startFlashLoan(
      await f.token.getAddress(), f.amount, f.strategyId, "0x", 1n, 1n, 0
    )).to.be.revertedWithCustomError(f.engine, "InvalidDeadline");
  });

  it("preserves pre-existing engine funds and clears temporary allowances", async function () {
    const f = await fixture(4n, 1n);
    const initialFunds = 10n;
    await f.token.mint(await f.engine.getAddress(), initialFunds);
    const deadline = (await time.latest()) + 300;

    await (f.engine.connect(f.operator) as any).startFlashLoan(
      await f.token.getAddress(), f.amount, f.strategyId, "0x1234", 1n, 2n, deadline
    );

    const engineAddress = await f.engine.getAddress();
    const poolAddress = await f.pool.getAddress();
    const executorAddress = await f.executor.getAddress();
    expect(await f.token.balanceOf(engineAddress)).to.equal(initialFunds + 3n);
    expect(await f.token.allowance(engineAddress, poolAddress)).to.equal(0n);
    expect(await f.token.allowance(engineAddress, executorAddress)).to.equal(0n);
  });

  it("reverts if the lender does not pull the exact repayment", async function () {
    const f = await fixture(4n, 1n);
    await f.pool.setSkipRepayment(true);
    await expect(start(f)).to.be.revertedWithCustomError(f.engine, "RepaymentMismatch");
  });

  it("rejects a callback with a substituted initiator", async function () {
    const f = await fixture();
    await f.pool.setCallbackOverrides(ethers.ZeroAddress, 0, f.outsider.address, "0x", false);
    await expect(start(f)).to.be.revertedWithCustomError(f.engine, "InvalidInitiator");
  });

  it("rejects a callback with a substituted asset", async function () {
    const f = await fixture();
    const OtherToken = await ethers.getContractFactory("MockFlashToken");
    const otherToken = await OtherToken.deploy();
    await f.pool.setCallbackOverrides(await otherToken.getAddress(), 0, ethers.ZeroAddress, "0x", false);
    await expect(start(f)).to.be.revertedWithCustomError(f.engine, "CallbackMismatch");
  });

  it("rejects a callback with a substituted amount", async function () {
    const f = await fixture();
    await f.pool.setCallbackOverrides(ethers.ZeroAddress, f.amount + 1n, ethers.ZeroAddress, "0x", false);
    await expect(start(f)).to.be.revertedWithCustomError(f.engine, "CallbackMismatch");
  });


  it("blocks reentry during the lender repayment transfer", async function () {
    const f = await fixture(4n, 1n);
    const engineAddress = await f.engine.getAddress();
    const poolAddress = await f.pool.getAddress();
    const reentryData = f.engine.interface.encodeFunctionData("startFlashLoan", [
      await f.token.getAddress(), f.amount, f.strategyId, "0x1234", 1n, 2n,
      (await time.latest()) + 300
    ]);
    await f.token.setTransferFromCallback(engineAddress, poolAddress, engineAddress, reentryData);

    await start(f);

    expect(await f.token.callbackAttempted()).to.equal(true);
    expect(await f.token.callbackBlocked()).to.equal(true);
    expect(await f.engine.operationActive()).to.equal(false);
    expect(await f.token.balanceOf(engineAddress)).to.equal(3n);
  });

  it("rejects a callback with substituted strategy parameters", async function () {
    const f = await fixture();
    await f.pool.setCallbackOverrides(
      ethers.ZeroAddress, 0, ethers.ZeroAddress, "0xabcd", true
    );
    await expect(start(f)).to.be.revertedWithCustomError(f.engine, "CallbackMismatch");
  });


  it("blocks a nested flash-loan attempt from the strategy callback", async function () {
    const f = await fixture(4n, 1n);
    const engineAddress = await f.engine.getAddress();
    const reentryData = f.engine.interface.encodeFunctionData("startFlashLoan", [
      await f.token.getAddress(), f.amount, f.strategyId, "0x1234", 1n, 2n,
      (await time.latest()) + 300
    ]);
    await f.executor.setExecutionCallback(engineAddress, reentryData);

    await start(f);

    expect(await f.executor.callbackAttempted()).to.equal(true);
    expect(await f.executor.callbackBlocked()).to.equal(true);
    expect(await f.engine.operationActive()).to.equal(false);
    expect(await f.token.balanceOf(engineAddress)).to.equal(3n);
  });

  it("rejects executeOperation calls from a non-Pool contract during an active loan", async function () {
    const f = await fixture(4n, 1n);
    const forgedCallback = f.engine.interface.encodeFunctionData("executeOperation", [
      await f.token.getAddress(), f.amount, 1n, await f.engine.getAddress(), "0x1234"
    ]);
    await f.executor.setExecutionCallback(await f.engine.getAddress(), forgedCallback);

    await start(f);

    expect(await f.executor.callbackAttempted()).to.equal(true);
    expect(await f.executor.callbackBlocked()).to.equal(true);
    expect(await f.engine.operationActive()).to.equal(false);
    expect(await f.token.balanceOf(await f.engine.getAddress())).to.equal(3n);
  });

  it("atomically rolls back when the strategy executor reverts", async function () {
    const f = await fixture(4n, 1n);
    const engineAddress = await f.engine.getAddress();
    const poolAddress = await f.pool.getAddress();
    const executorAddress = await f.executor.getAddress();
    await f.executor.setShouldRevert(true);

    await expect(start(f)).to.be.revertedWith("MOCK_EXECUTOR_REVERT");

    expect(await f.engine.operationActive()).to.equal(false);
    expect(await f.token.balanceOf(engineAddress)).to.equal(0n);
    expect(await f.token.allowance(engineAddress, executorAddress)).to.equal(0n);
    expect(await f.token.allowance(engineAddress, poolAddress)).to.equal(0n);
  });
});
