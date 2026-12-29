import { ethers } from "hardhat";

export const ETHEREUM_FORK_ADDRESSES = {
  aavePoolAddressesProvider: "0x2f39d218133AFaB8F2B819B1066c7E434Ad94E9e",
  uniswapV3Factory: "0x1F98431c8aD98523631AE4a59f267346ea31F984",
  uniswapV3SwapRouter02: "0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45",
  weth: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
  link: "0x514910771AF9Ca656af840dff83E8264EcF986CA",
  usdc: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
} as const;

export const ETHEREUM_V3_STRATEGY_ID = ethers.keccak256(
  ethers.toUtf8Bytes("ethereum-uniswap-v3-round-trip-v1"),
);

export async function deployEthereumForkContracts() {
  const network = await ethers.provider.getNetwork();
  if (network.chainId !== 31337n || process.env.ETHEREUM_FORK_MODE !== "1" || !process.env.ETHEREUM_FORK_RPC_URL) {
    throw new Error("Refusing deployment: configure ETHEREUM_FORK_RPC_URL and run on local fork chain ID 31337.");
  }

  const [owner] = await ethers.getSigners();
  const Registry = await ethers.getContractFactory("FlashLoanPolicyRegistry");
  const registry = await Registry.deploy(owner.address);
  await registry.waitForDeployment();

  const DexPolicy = await ethers.getContractFactory("DexExecutionPolicy");
  const dexPolicy = await DexPolicy.deploy(owner.address);
  await dexPolicy.waitForDeployment();

  const Executor = await ethers.getContractFactory("EthereumForkUniswapV3RoundTripExecutor");
  const executor = await Executor.deploy();
  await executor.waitForDeployment();

  const Adapter = await ethers.getContractFactory("EthereumForkUniswapV3SingleHopAdapter");
  const adapter = await Adapter.deploy(
    await executor.getAddress(),
    ETHEREUM_FORK_ADDRESSES.uniswapV3Factory,
    ETHEREUM_FORK_ADDRESSES.uniswapV3SwapRouter02,
    await dexPolicy.getAddress(),
  );
  await adapter.waitForDeployment();
  await (await executor.setAdapter(await adapter.getAddress())).wait();

  const Engine = await ethers.getContractFactory("AaveV3EthereumForkFlashEngine");
  const engine = await Engine.deploy(
    owner.address,
    ETHEREUM_FORK_ADDRESSES.aavePoolAddressesProvider,
    await registry.getAddress(),
    await executor.getAddress(),
  );
  await engine.waitForDeployment();
  await (await executor.setEngine(await engine.getAddress())).wait();

  const provider = new ethers.Contract(
    ETHEREUM_FORK_ADDRESSES.aavePoolAddressesProvider,
    ["function getPool() view returns (address)"],
    ethers.provider,
  );
  const poolAddress = await provider.getPool();
  await (await registry.setOperator(owner.address, true)).wait();
  await (await registry.setLender(poolAddress, true)).wait();
  await (await registry.setToken(ETHEREUM_FORK_ADDRESSES.weth, true)).wait();
  await (await registry.setToken(ETHEREUM_FORK_ADDRESSES.link, true)).wait();
  await (await registry.setStrategy(ETHEREUM_V3_STRATEGY_ID, true)).wait();

  await (await dexPolicy.setRouter(ETHEREUM_FORK_ADDRESSES.uniswapV3SwapRouter02, true)).wait();
  for (const token of [ETHEREUM_FORK_ADDRESSES.weth, ETHEREUM_FORK_ADDRESSES.link, ETHEREUM_FORK_ADDRESSES.usdc]) {
    await (await dexPolicy.setToken(token, true)).wait();
  }
  const selector = ethers.id("exactInputSingle((address,address,uint24,address,uint256,uint256,uint160))").slice(0, 10);
  await (await dexPolicy.setSelector(ETHEREUM_FORK_ADDRESSES.uniswapV3SwapRouter02, selector, true)).wait();

  const factory = new ethers.Contract(
    ETHEREUM_FORK_ADDRESSES.uniswapV3Factory,
    ["function getPool(address,address,uint24) view returns (address)"],
    ethers.provider,
  );
  const approvedPools: string[] = [];
  for (const [tokenA, tokenB] of [
    [ETHEREUM_FORK_ADDRESSES.weth, ETHEREUM_FORK_ADDRESSES.usdc],
    [ETHEREUM_FORK_ADDRESSES.link, ETHEREUM_FORK_ADDRESSES.usdc],
    [ETHEREUM_FORK_ADDRESSES.weth, ETHEREUM_FORK_ADDRESSES.link],
  ]) {
    for (const fee of [100, 500, 3000, 10000]) {
      const pool = await factory.getPool(tokenA, tokenB, fee);
      if (pool !== ethers.ZeroAddress && !(await dexPolicy.approvedPools(pool))) {
        await (await dexPolicy.setPool(pool, true)).wait();
        approvedPools.push(pool);
      }
    }
  }

  return {
    owner: owner.address,
    poolAddress,
    registry: await registry.getAddress(),
    dexPolicy: await dexPolicy.getAddress(),
    executor: await executor.getAddress(),
    adapter: await adapter.getAddress(),
    engine: await engine.getAddress(),
    approvedPools,
    strategyId: ETHEREUM_V3_STRATEGY_ID,
  };
}
