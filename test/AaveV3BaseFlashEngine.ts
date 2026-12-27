import { expect } from "chai";
import { ethers } from "hardhat";
import { describe, it } from "mocha";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { ERC20 } from "@openzeppelin/contracts/token/ERC20/ERC20";

import { FlashLoanPolicyRegistry } from "../typechain-types";

const ENGINE_ABI = [
  "function executeOperation(address asset,uint256 amount,uint256 premium,address initiator,bytes params) returns (bool)"
];

class MockContracts {
  // Marker type only; test contracts are deployed through Hardhat factories below.
}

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

  it("executes a policy-approved loan and preserves the minimum profit after repayment", async function () {
    const f = await fixture(4n, 1n);
    const deadline = (await time.latest()) + 300;
    await f.engine.connect(f.operator).startFlashLoan(
      await f.token.getAddress(), f.amount, f.strategyId, "0x1234", 2n, 1n, deadline
    );
    expect(await f.engine.operationActive()).to.equal(false);
    expect(await f.token.balanceOf(await f.engine.getAddress())).to.equal(3n);
  });

  it("rejects callers that are not approved operators", async function () {
    const f = await fixture();
    const deadline = (await time.latest()) + 300;
    await expect(f.engine.connect(f.outsider).startFlashLoan(
      await f.token.getAddress(), f.amount, f.strategyId, "0x", 1n, 1n, deadline
    )).to.be.revertedWithCustomError(f.registry, "OperatorNotApproved");
  });

  it("rejects a lender premium above the caller's bound", async function () {
    const f = await fixture(4n, 2n);
    const deadline = (await time.latest()) + 300;
    await expect(f.engine.connect(f.operator).startFlashLoan(
      await f.token.getAddress(), f.amount, f.strategyId, "0x", 2n, 1n, deadline
    )).to.be.revertedWithCustomError(f.engine, "PremiumTooHigh");
  });

  it("reverts when the strategy does not return the minimum net profit", async function () {
    const f = await fixture(2n, 1n);
    const deadline = (await time.latest()) + 300;
    await expect(f.engine.connect(f.operator).startFlashLoan(
      await f.token.getAddress(), f.amount, f.strategyId, "0x", 2n, 1n, deadline
    )).to.be.revertedWithCustomError(f.engine, "InsufficientProfit");
  });

  it("blocks new loans while paused", async function () {
    const f = await fixture();
    await f.engine.pause();
    const deadline = (await time.latest()) + 300;
    await expect(f.engine.connect(f.operator).startFlashLoan(
      await f.token.getAddress(), f.amount, f.strategyId, "0x", 1n, 1n, deadline
    )).to.be.revertedWithCustomError(f.engine, "EnforcedPause");
  });

  it("rejects expired deadlines before calling the lender", async function () {
    const f = await fixture();
    await expect(f.engine.connect(f.operator).startFlashLoan(
      await f.token.getAddress(), f.amount, f.strategyId, "0x", 1n, 1n, 0
    )).to.be.revertedWithCustomError(f.engine, "InvalidDeadline");
  });
});
