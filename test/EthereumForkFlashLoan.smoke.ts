import { expect } from "chai";
import { ethers } from "hardhat";
import {
  deployEthereumForkContracts,
  ETHEREUM_FORK_ADDRESSES,
  ETHEREUM_V3_STRATEGY_ID,
} from "../scripts/deploy-ethereum-fork-contracts";

const forkSuite = process.env.ETHEREUM_FORK_MODE === "1" && process.env.ETHEREUM_FORK_RPC_URL ? describe : describe.skip;

forkSuite("Ethereum mainnet fork flash-loan smoke", function () {
  this.timeout(180_000);
  let deployment: Awaited<ReturnType<typeof deployEthereumForkContracts>>;

  before(async () => {
    deployment = await deployEthereumForkContracts();
  });

  it("resolves Aave V3 and reads WETH/LINK reserve flash-loan configuration", async () => {
    const provider = new ethers.Contract(
      ETHEREUM_FORK_ADDRESSES.aavePoolAddressesProvider,
      ["function getPool() view returns (address)"],
      ethers.provider,
    );
    expect(await provider.getPool()).to.equal(deployment.poolAddress);
    expect(await ethers.provider.getCode(deployment.engine)).not.to.equal("0x");

    const pool = new ethers.Contract(
      deployment.poolAddress,
      [
        "function getConfiguration(address asset) view returns (uint256 data)",
        "function FLASHLOAN_PREMIUM_TOTAL() view returns (uint128)",
      ],
      ethers.provider,
    );
    const erc20Abi = ["function balanceOf(address owner) view returns (uint256)"];
    for (const asset of [ETHEREUM_FORK_ADDRESSES.weth, ETHEREUM_FORK_ADDRESSES.link]) {
      const config = BigInt(await pool.getConfiguration(asset));
      const enabled = (config & (1n << 63n)) !== 0n;
      const balance = await new ethers.Contract(asset, erc20Abi, ethers.provider).balanceOf(deployment.poolAddress);
      expect(balance).to.be.greaterThan(0n);
      console.log(`asset=${asset} flashLoanEnabled=${enabled} available=${balance}`);
    }
    expect(await pool.FLASHLOAN_PREMIUM_TOTAL()).to.be.greaterThan(0n);
  });

  it("executes a real Aave callback and Uniswap V3 two-leg swap, then atomically rejects an impossible profit floor", async function () {
    const factory = new ethers.Contract(
      ETHEREUM_FORK_ADDRESSES.uniswapV3Factory,
      ["function getPool(address,address,uint24) view returns (address)"],
      ethers.provider,
    );
    const poolAddress = await factory.getPool(ETHEREUM_FORK_ADDRESSES.weth, ETHEREUM_FORK_ADDRESSES.usdc, 500);
    if (poolAddress === ethers.ZeroAddress) this.skip();

    const aave = new ethers.Contract(
      deployment.poolAddress,
      ["function getConfiguration(address asset) view returns (uint256 data)"],
      ethers.provider,
    );
    const config = BigInt(await aave.getConfiguration(ETHEREUM_FORK_ADDRESSES.weth));
    if ((config & (1n << 63n)) === 0n) this.skip();

    const amount = ethers.parseEther("0.01");
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 120);
    const params = ethers.AbiCoder.defaultAbiCoder().encode(
      ["tuple(address intermediateToken,uint24 firstFee,uint24 secondFee,uint256 minIntermediateOut,uint256 minFinalOut,uint256 deadline)"],
      [[ETHEREUM_FORK_ADDRESSES.usdc, 500, 500, 1n, 1n, deadline]],
    );
    const engine = await ethers.getContractAt("AaveV3EthereumForkFlashEngine", deployment.engine);
    await expect(engine.startFlashLoan(
      ETHEREUM_FORK_ADDRESSES.weth,
      amount,
      ETHEREUM_V3_STRATEGY_ID,
      params,
      ethers.parseEther("100"),
      ethers.parseEther("1"),
      deadline,
    )).to.be.revertedWithCustomError(engine, "InsufficientProfit");
  });
});
