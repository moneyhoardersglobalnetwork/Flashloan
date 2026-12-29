import { expect } from "chai";
import { ethers } from "hardhat";
import {
  deployEthereumForkContracts,
  ETHEREUM_FORK_ADDRESSES,
  ETHEREUM_V3_STRATEGY_ID,
} from "../scripts/deploy-ethereum-fork-contracts";
import { ETHEREUM_ADDRESSES, getUniswapV4EthUsdcPoolId } from "../src/engine/ethereumResearch";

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

  it("discovers and quotes the direct WETH/LINK Uniswap V3 market", async function () {
    const factory = new ethers.Contract(
      "0x1F98431c8aD98523631AE4a59f267346ea31F984",
      ["function getPool(address,address,uint24) view returns (address)"],
      ethers.provider,
    );
    const poolAddress = await factory.getPool(
      ETHEREUM_FORK_ADDRESSES.weth,
      ETHEREUM_FORK_ADDRESSES.link,
      500,
    );
    if (poolAddress === ethers.ZeroAddress) this.skip();
    const pool = new ethers.Contract(poolAddress, ["function liquidity() view returns (uint128)"], ethers.provider);
    expect(await pool.liquidity()).to.be.greaterThan(0n);
    const quoter = new ethers.Contract(
      "0x61fFE014bA17989E743c5F6cB21bF9697530B21e",
      ["function quoteExactInputSingle((address tokenIn,address tokenOut,uint256 amountIn,uint24 fee,uint160 sqrtPriceLimitX96) params) returns (uint256 amountOut,uint160 sqrtPriceX96After,uint32 initializedTicksCrossed,uint256 gasEstimate)"],
      ethers.provider,
    );
    const quote = await quoter.quoteExactInputSingle.staticCall({
      tokenIn: ETHEREUM_FORK_ADDRESSES.weth,
      tokenOut: ETHEREUM_FORK_ADDRESSES.link,
      amountIn: ethers.parseEther("0.01"),
      fee: 500,
      sqrtPriceLimitX96: 0,
    });
    expect(quote.amountOut).to.be.greaterThan(0n);
    console.log(`WETH/LINK Uniswap V3 quote: ${quote.amountOut} LINK base units`);
  });

  it("reads and quotes the official Uniswap V4 ETH/USDC volatile-hook pool", async () => {
    const poolId = getUniswapV4EthUsdcPoolId();
    const stateView = new ethers.Contract(
      ETHEREUM_ADDRESSES.uniswapV4StateView,
      [
        "function getSlot0(bytes32 poolId) view returns (uint160 sqrtPriceX96,int24 tick,uint24 protocolFee,uint24 lpFee)",
        "function getLiquidity(bytes32 poolId) view returns (uint128 liquidity)",
      ],
      ethers.provider,
    );
    const [slot0, liquidity] = await Promise.all([
      stateView.getSlot0(poolId),
      stateView.getLiquidity(poolId),
    ]);
    expect(slot0.sqrtPriceX96).to.be.greaterThan(0n);
    expect(liquidity).to.be.greaterThan(0n);

    const quoter = new ethers.Contract(
      ETHEREUM_ADDRESSES.uniswapV4Quoter,
      ["function quoteExactInputSingle(((address currency0,address currency1,uint24 fee,int24 tickSpacing,address hooks) poolKey,bool zeroForOne,uint128 exactAmount,bytes hookData) params) returns (uint256 amountOut,uint256 gasEstimate)"],
      ethers.provider,
    );
    const quote = await quoter.quoteExactInputSingle.staticCall({
      poolKey: {
        currency0: ethers.ZeroAddress,
        currency1: ETHEREUM_ADDRESSES.usdc,
        fee: 0x800000,
        tickSpacing: 4,
        hooks: ETHEREUM_ADDRESSES.uniswapV4VolatileHook,
      },
      zeroForOne: true,
      exactAmount: ethers.parseEther("0.01"),
      hookData: "0x",
    });
    expect(quote.amountOut).to.be.greaterThan(0n);
    console.log(`Uniswap V4 ETH/USDC quote: ${quote.amountOut} USDC base units at pool ${poolId}`);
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
