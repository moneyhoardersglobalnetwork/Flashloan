import { expect } from "chai";
import { ethers } from "hardhat";
import { Contract, JsonRpcProvider } from "ethers";
import { describe, it } from "mocha";
import {
  calculateBaseAaveFlashLoanRepayment,
  readBaseAaveFlashLoanPremium,
} from "../src/engine/baseAavePremium";

const forkEnabled = Boolean(process.env.BASE_FORK_RPC_URL);
const run = forkEnabled ? describe : describe.skip;

const BASE_POOL_ADDRESSES_PROVIDER = "0xe20fCBdBfFC4Dd138cE8b2E6FBb6CB49777ad64D";
const EXPECTED_BASE_POOL = "0xA238Dd80C259a72e81d7e4664a9801593F98d1c5";
const BASE_USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const BASE_WETH = "0x4200000000000000000000000000000000000006";

run("Aave V3 Base fork smoke checks", function () {
  it("resolves the current Pool from the official Base addresses provider", async function () {
    const network = await ethers.provider.getNetwork();
    expect(network.chainId).to.equal(8453n);

    const provider = await ethers.getContractAt(
      ["function getPool() view returns (address)"],
      BASE_POOL_ADDRESSES_PROVIDER
    );
    const poolAddress = await provider.getPool();
    expect(poolAddress.toLowerCase()).to.equal(EXPECTED_BASE_POOL.toLowerCase());
    expect(await ethers.provider.getCode(poolAddress)).not.to.equal("0x");

    const pool = await ethers.getContractAt(
      [
        "function FLASHLOAN_PREMIUM_TOTAL() view returns (uint128)",
        "function getReservesList() view returns (address[])"
      ],
      poolAddress
    );
    const premium = await pool.FLASHLOAN_PREMIUM_TOTAL();
    const reserves: string[] = await pool.getReservesList();
    expect(premium > 0n).to.equal(true);
    expect(reserves.map((address) => address.toLowerCase())).to.include(BASE_USDC.toLowerCase());
    expect(reserves.map((address) => address.toLowerCase())).to.include(BASE_WETH.toLowerCase());
  });


  it("reads the Aave premium through the read-only client at one canonical Base RPC block", async function () {
    const rpcUrl = process.env.BASE_FORK_RPC_URL!;
    const rpc = new JsonRpcProvider(rpcUrl);
    try {
      const blockNumber = await rpc.getBlockNumber();
      const canonicalBlock = await rpc.getBlock(blockNumber);
      expect(canonicalBlock?.hash).to.match(/^0x[0-9a-fA-F]{64}$/);

      const snapshot = await readBaseAaveFlashLoanPremium({
        rpcUrl,
        addressesProviderAddress: BASE_POOL_ADDRESSES_PROVIDER,
        blockNumber,
      });
      const addressesProvider = new Contract(
        BASE_POOL_ADDRESSES_PROVIDER,
        ["function getPool() view returns (address)"],
        rpc,
      );
      const activePool = await addressesProvider.getPool({ blockTag: blockNumber });
      const pool = new Contract(
        activePool,
        ["function FLASHLOAN_PREMIUM_TOTAL() view returns (uint128)"],
        rpc,
      );
      const onChainPremium = await pool.FLASHLOAN_PREMIUM_TOTAL({ blockTag: blockNumber });

      expect(snapshot.chainId).to.equal(8453);
      expect(snapshot.addressesProviderAddress).to.equal(ethers.getAddress(BASE_POOL_ADDRESSES_PROVIDER));
      expect(snapshot.poolAddress).to.equal(ethers.getAddress(activePool));
      expect(snapshot.premiumBps).to.equal(onChainPremium);
      expect(snapshot.blockNumber).to.equal(blockNumber);
      expect(snapshot.blockHash).to.equal(canonicalBlock!.hash);

      const repayment = calculateBaseAaveFlashLoanRepayment(ethers.parseEther("1"), snapshot.premiumBps);
      expect(repayment.repaymentAmount).to.equal(ethers.parseEther("1") + repayment.premiumAmount);
    } finally {
      await rpc.destroy();
    }
  });

  it("executes and repays a real Aave V3 WETH flash loan on the local Base fork", async function () {
    const [operator] = await ethers.getSigners();
    const poolAddress = EXPECTED_BASE_POOL;
    const strategyId = ethers.id("BASE_FORK_REPAYMENT_TEST");
    const simulatedProfit = ethers.parseEther("0.001");

    const weth = await ethers.getContractAt(
      [
        "function deposit() payable",
        "function balanceOf(address) view returns (uint256)",
        "function transfer(address,uint256) returns (bool)",
        "function allowance(address,address) view returns (uint256)"
      ],
      BASE_WETH
    );

    const pool = await ethers.getContractAt(
      [
        "function FLASHLOAN_PREMIUM_TOTAL() view returns (uint128)",
        "function flashLoanSimple(address,address,uint256,bytes,uint16)"
      ],
      poolAddress
    );
    // Size the smoke-test loan from current fork liquidity instead of
    // assuming the Base WETH reserve always holds a fixed amount.
    const availableWeth = await weth.balanceOf(poolAddress);
    expect(availableWeth > 0n).to.equal(true);
    const amount = availableWeth / 2n;
    expect(amount > 0n).to.equal(true);

    const Registry = await ethers.getContractFactory("FlashLoanPolicyRegistry");
    const registry = await Registry.deploy(operator.address);
    const Executor = await ethers.getContractFactory("MockStrategyExecutor");
    const executor = await Executor.deploy(simulatedProfit);
    const Engine = await ethers.getContractFactory("AaveV3BaseFlashEngine");
    const engine = await Engine.deploy(
      operator.address,
      BASE_POOL_ADDRESSES_PROVIDER,
      await registry.getAddress(),
      await executor.getAddress()
    );

    // The mock executor is pre-funded with the simulated strategy output. This
    // validates Aave's real callback/repayment path, not a DEX trading strategy.
    const wrapped = await (await ethers.getContractAt(
      ["function deposit() payable", "function transfer(address,uint256) returns (bool)"],
      BASE_WETH
    )).deposit({ value: simulatedProfit });
    await wrapped.wait();
    await (await weth.transfer(await executor.getAddress(), simulatedProfit)).wait();

    await registry.setOperator(operator.address, true);
    await registry.setLender(poolAddress, true);
    await registry.setToken(BASE_WETH, true);
    await registry.setStrategy(strategyId, true);

    const premiumBps = await pool.FLASHLOAN_PREMIUM_TOTAL();
    const maxPremium = (amount * BigInt(premiumBps)) / 10_000n + 1n;
    const deadline = (await ethers.provider.getBlock("latest"))!.timestamp + 300;

    await expect(engine.startFlashLoan(
      BASE_WETH,
      amount,
      strategyId,
      "0x",
      1n,
      maxPremium,
      deadline
    )).to.emit(engine, "FlashLoanSettled");

    expect(await engine.operationActive()).to.equal(false);
    expect((await weth.balanceOf(await engine.getAddress())) >= 1n).to.equal(true);
    expect(await weth.allowance(await engine.getAddress(), poolAddress)).to.equal(0n);
    expect(await weth.allowance(await engine.getAddress(), await executor.getAddress())).to.equal(0n);
  });
});
