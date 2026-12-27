import { expect } from "chai";
import { ethers } from "hardhat";
import { describe, it } from "mocha";
import { quoteBaseUniswapV3ExactInput } from "../src/engine/baseUniswapQuote";

const forkEnabled = Boolean(process.env.BASE_FORK_RPC_URL);
const run = forkEnabled ? describe : describe.skip;

const BASE_WETH = "0x4200000000000000000000000000000000000006";
const BASE_USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const UNISWAP_V3_FACTORY = "0x33128a8fC17869897dcE68Ed026d694621f6FDfD";
const UNISWAP_SWAP_ROUTER_02 = "0x2626664c2603336E57B271c5C0b26F421741e481";
const UNISWAP_QUOTER_V2 = "0x3d4e44Eb1374240CE5F1B871ab261CD16335B76a";

run("Uniswap V3 Base fork smoke checks", function () {
  it("retrieves a block-pinned quote through the application read-only quote client", async function () {
    const quote = await quoteBaseUniswapV3ExactInput({
      rpcUrl: process.env.BASE_FORK_RPC_URL!,
      tokenIn: BASE_WETH,
      tokenOut: BASE_USDC,
      amountIn: ethers.parseEther("0.0001"),
      fee: 500,
    });
    expect(quote.chainId).to.equal(8453);
    expect(quote.amountOut).to.be.greaterThan(0n);
    expect(quote.blockNumber).to.be.greaterThan(0);
    expect(quote.blockHash).to.match(/^0x[0-9a-fA-F]{64}$/);
    expect(quote.quoter).to.equal(UNISWAP_QUOTER_V2);
  });

  it("executes a quoted WETH-to-USDC swap through the official Base SwapRouter02 on the local fork", async function () {
    const network = await ethers.provider.getNetwork();
    expect(network.chainId).to.equal(8453n);
    for (const address of [BASE_WETH, BASE_USDC, UNISWAP_V3_FACTORY, UNISWAP_SWAP_ROUTER_02, UNISWAP_QUOTER_V2]) {
      expect(await ethers.provider.getCode(address)).not.to.equal("0x");
    }

    const factory = await ethers.getContractAt(
      ["function getPool(address,address,uint24) view returns (address)"],
      UNISWAP_V3_FACTORY
    );
    const poolAbi = ["function liquidity() view returns (uint128)"];
    const feeTiers = [500, 3000, 10000];
    let selectedPool = "";
    let selectedFee = 0;
    for (const fee of feeTiers) {
      const candidate = await factory.getPool(BASE_WETH, BASE_USDC, fee);
      if (candidate !== ethers.ZeroAddress && (await ethers.provider.getCode(candidate)) !== "0x") {
        const pool = await ethers.getContractAt(poolAbi, candidate);
        if ((await pool.liquidity()) > 0n) {
          selectedPool = candidate;
          selectedFee = fee;
          break;
        }
      }
    }
    expect(selectedPool).not.to.equal("");

    const routerAbi = [
      "function exactInputSingle((address tokenIn,address tokenOut,uint24 fee,address recipient,uint256 amountIn,uint256 amountOutMinimum,uint160 sqrtPriceLimitX96)) returns (uint256 amountOut)"
    ];
    const routerInterface = new ethers.Interface(routerAbi);
    const selector = routerInterface.getFunction("exactInputSingle")!.selector;

    const quoter = await ethers.getContractAt(
      [
        "function quoteExactInputSingle((address tokenIn,address tokenOut,uint256 amountIn,uint24 fee,uint160 sqrtPriceLimitX96)) returns (uint256 amountOut,uint160 sqrtPriceX96After,uint32 initializedTicksCrossed,uint256 gasEstimate)"
      ],
      UNISWAP_QUOTER_V2
    );

    const amountIn = ethers.parseEther("0.0001");
    const quote = await quoter.quoteExactInputSingle.staticCall({
      tokenIn: BASE_WETH,
      tokenOut: BASE_USDC,
      amountIn,
      fee: selectedFee,
      sqrtPriceLimitX96: 0
    });
    const quotedOut = quote.amountOut as bigint;
    expect(quotedOut).to.be.greaterThan(0n);
    const minimumOut = (quotedOut * 9900n) / 10000n;
    expect(minimumOut).to.be.greaterThan(0n);

    const [operator] = await ethers.getSigners();
    const Executor = await ethers.getContractFactory("MockDexExecutor");
    const executor = await Executor.deploy();
    const Policy = await ethers.getContractFactory("DexExecutionPolicy");
    const policy = await Policy.deploy(operator.address);
    await policy.setRouter(UNISWAP_SWAP_ROUTER_02, true);
    await policy.setPool(selectedPool, true);
    await policy.setToken(BASE_WETH, true);
    await policy.setToken(BASE_USDC, true);
    await policy.setSelector(UNISWAP_SWAP_ROUTER_02, selector, true);

    const Adapter = await ethers.getContractFactory("UniswapV3SingleHopAdapter");
    const adapter = await Adapter.deploy(
      await executor.getAddress(),
      UNISWAP_V3_FACTORY,
      UNISWAP_SWAP_ROUTER_02,
      await policy.getAddress()
    );

    const weth = await ethers.getContractAt(
      ["function deposit() payable", "function transfer(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)"],
      BASE_WETH
    );
    const usdc = await ethers.getContractAt(
      ["function balanceOf(address) view returns (uint256)"],
      BASE_USDC
    );
    await weth.deposit({ value: amountIn });
    await weth.transfer(await executor.getAddress(), amountIn);
    const executorWethBefore = await weth.balanceOf(await executor.getAddress());
    const executorUsdcBefore = await usdc.balanceOf(await executor.getAddress());
    const deadline = (await ethers.provider.getBlock("latest"))!.timestamp + 120;

    await expect(executor.runSwap(
      await adapter.getAddress(),
      BASE_WETH,
      BASE_USDC,
      selectedFee,
      amountIn,
      minimumOut,
      deadline
    )).to.emit(adapter, "SwapExecuted");

    const executorWethAfter = await weth.balanceOf(await executor.getAddress());
    const executorUsdcAfter = await usdc.balanceOf(await executor.getAddress());
    expect(executorWethBefore - executorWethAfter).to.equal(amountIn);
    expect(executorUsdcAfter - executorUsdcBefore).to.be.greaterThanOrEqual(minimumOut);
    expect(await weth.balanceOf(await adapter.getAddress())).to.equal(0n);
    expect(await usdc.balanceOf(await adapter.getAddress())).to.equal(0n);
  });
});
