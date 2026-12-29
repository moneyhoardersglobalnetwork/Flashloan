import { AbiCoder, Contract, JsonRpcProvider, ZeroAddress, formatUnits, keccak256, parseUnits } from "ethers";

export const ETHEREUM_CHAIN_ID = 1n;
export const ETHEREUM_RPC_FALLBACK = "https://ethereum-rpc.publicnode.com";
export const ETHEREUM_ADDRESSES = {
  aavePoolAddressesProvider: "0x2f39d218133AFaB8F2B819B1066c7E434Ad94E9e",
  uniswapV2Factory: "0x5C69bEe701ef814a2B6a3EDD4B1652CB9cc5aA6f",
  uniswapV2Router: "0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D",
  uniswapV3QuoterV2: "0x61fFE014bA17989E743c5F6cB21bF9697530B21e",
  pancakeV3QuoterV2: "0xB048Bbc1Ee6b733FFfCFb9e9CeF7375518e25997",
  uniswapV4PoolManager: "0x000000000004444c5dc75cB358380D2e3dE08A90",
  uniswapV4Quoter: "0x99bd42B2B22e531f283b7F8a86dFf631EB16A9D1",
  uniswapV4StateView: "0x7ffe42c4a5deea5b0fec41c94c136cf115597227",
  uniswapV4VolatileHook: "0x000022Ec4eBD6b12294396E852E4C3876b253Cc0",
  uniswapV4EthUsdcPoolId: "0x98316e8405502774a5d0a0761276b5d26505a8195c1905169864008d5e7a3eea",
  balancerV2Vault: "0xBA12222222228d8Ba445958a75a0704d566BF2C8",
  curveRouter: "0x45312ea0eFf7E09C83CBE249fa1d7598c4C8cd4e",
  pancakeV3Factory: "0x0BFbCF9fa4f9C56B0F40a671Ad40E0805A091865",
  pancakeV3Router: "0x1b81D678ffb9C0263b24A97847620C99d213eB14",
  weth: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
  link: "0x514910771AF9Ca656af840dff83E8264EcF986CA",
  usdc: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
} as const;

export type BorrowAsset = "WETH" | "LINK";
export type DexName = "Uniswap V2" | "Uniswap V3" | "Uniswap V4" | "PancakeSwap V3";

const PROVIDER_ABI = ["function getPool() view returns (address)"];
const AAVE_POOL_ABI = [
  "function FLASHLOAN_PREMIUM_TOTAL() view returns (uint128)",
  "function getConfiguration(address asset) view returns (uint256 data)",
];
const ERC20_ABI = ["function balanceOf(address owner) view returns (uint256)"];
const V2_ROUTER_ABI = [
  "function getAmountsOut(uint256 amountIn,address[] calldata path) view returns (uint256[] memory amounts)",
];
const V4_QUOTER_ABI = [
  "function quoteExactInputSingle(((address currency0,address currency1,uint24 fee,int24 tickSpacing,address hooks) poolKey,bool zeroForOne,uint128 exactAmount,bytes hookData) params) returns (uint256 amountOut,uint256 gasEstimate)",
];
const V4_STATE_VIEW_ABI = [
  "function getSlot0(bytes32 poolId) view returns (uint160 sqrtPriceX96,int24 tick,uint24 protocolFee,uint24 lpFee)",
  "function getLiquidity(bytes32 poolId) view returns (uint128 liquidity)",
];
const V3_QUOTER_ABI = [
  "function quoteExactInputSingle((address tokenIn,address tokenOut,uint256 amountIn,uint24 fee,uint160 sqrtPriceLimitX96) params) returns (uint256 amountOut,uint160 sqrtPriceX96After,uint32 initializedTicksCrossed,uint256 gasEstimate)",
];

export interface EthereumSnapshot {
  chainId: 1;
  blockNumber: number;
  blockHash: string;
  blockTimestamp: number;
  baseFeePerGas: bigint | null;
  maxFeePerGas: bigint;
  aavePool: string;
  aavePremiumBps: bigint;
  flashLoanEnabled: boolean;
  availableLiquidity: bigint;
}

export interface EthereumRouteCandidate {
  id: string;
  buyVenue: DexName;
  sellVenue: DexName;
  buyFeeTier: number | null;
  sellFeeTier: number | null;
  amountIn: bigint;
  intermediateAmount: bigint;
  intermediateToken: string;
  intermediateSymbol: "USDC" | "WETH" | "LINK";
  amountOut: bigint;
  grossDelta: bigint;
  flashLoanPremium: bigint;
  gasCost: bigint;
  estimatedNet: bigint;
  blockNumber: number;
}

export interface EthereumScanResult {
  snapshot: EthereumSnapshot;
  borrowedAsset: BorrowAsset;
  borrowedAmount: bigint;
  gasUnits: bigint;
  candidates: EthereumRouteCandidate[];
  unavailable: string[];
}

function premiumFor(amount: bigint, premiumBps: bigint): bigint {
  return (amount * premiumBps + 5_000n) / 10_000n;
}

export function summarizeEthereumError(cause: unknown): string {
  const raw = cause instanceof Error ? cause.message : "Ethereum read request failed";
  const safe = raw
    .replace(/https?:\/\/[^\s"'<>]+/gi, "[RPC endpoint]")
    .replace(/((?:api[_-]?key|apikey|token|secret|project[_-]?id)=)[^&\s]+/gi, "$1[redacted]")
    .replace(/Bearer\s+[A-Za-z0-9._~-]+/gi, "Bearer [redacted]")
    .replace(/\s+/g, " ")
    .trim();
  return safe.length > 240 ? safe.slice(0, 237) + "..." : safe || "Ethereum read request failed";
}

async function readSnapshot(provider: JsonRpcProvider, asset: string): Promise<EthereumSnapshot> {
  const network = await provider.getNetwork();
  if (network.chainId !== ETHEREUM_CHAIN_ID) {
    throw new Error(`Wrong network: expected Ethereum mainnet (1), received chain ID ${network.chainId.toString()}`);
  }
  const blockNumber = await provider.getBlockNumber();
  const block = await provider.getBlock(blockNumber);
  if (!block?.hash) throw new Error("Could not resolve the current Ethereum block");
  const blockAgeSeconds = Math.floor(Date.now() / 1000) - block.timestamp;
  if (blockAgeSeconds > 60 || blockAgeSeconds < -15) {
    throw new Error(`Ethereum RPC returned a stale or future block timestamp (${blockAgeSeconds}s)`);
  }

  const providerContract = new Contract(ETHEREUM_ADDRESSES.aavePoolAddressesProvider, PROVIDER_ABI, provider);
  const aavePool = await providerContract.getPool({ blockTag: blockNumber }) as string;
  if (!aavePool || aavePool.toLowerCase() === "0x0000000000000000000000000000000000000000") {
    throw new Error("Aave Ethereum PoolAddressesProvider returned an empty Pool address");
  }
  if (await provider.getCode(aavePool, blockNumber) === "0x") {
    throw new Error("The Aave Pool address has no contract code at the selected block");
  }
  const pool = new Contract(aavePool, AAVE_POOL_ABI, provider);
  const [aavePremiumBps, reserveConfiguration, availableLiquidity] = await Promise.all([
    pool.FLASHLOAN_PREMIUM_TOTAL({ blockTag: blockNumber }),
    pool.getConfiguration(asset, { blockTag: blockNumber }),
    new Contract(asset, ERC20_ABI, provider).balanceOf(aavePool, { blockTag: blockNumber }),
  ]);
  const configBits = BigInt(reserveConfiguration);
  const flashLoanEnabled = (configBits & (1n << 63n)) !== 0n;
  const feeData = await provider.getFeeData();
  const maxFeePerGas = feeData.maxFeePerGas ?? feeData.gasPrice;
  if (maxFeePerGas === null) throw new Error("The RPC did not return an Ethereum gas-price estimate");

  return {
    chainId: 1,
    blockNumber,
    blockHash: block.hash,
    blockTimestamp: block.timestamp,
    baseFeePerGas: block.baseFeePerGas ?? null,
    maxFeePerGas,
    aavePool,
    aavePremiumBps: BigInt(aavePremiumBps),
    flashLoanEnabled,
    availableLiquidity: BigInt(availableLiquidity),
  };
}

async function quoteV2(
  provider: JsonRpcProvider, tokenIn: string, tokenOut: string, amountIn: bigint, blockNumber: number,
): Promise<bigint> {
  const router = new Contract(ETHEREUM_ADDRESSES.uniswapV2Router, V2_ROUTER_ABI, provider);
  const amounts = await router.getAmountsOut.staticCall(amountIn, [tokenIn, tokenOut], { blockTag: blockNumber }) as bigint[];
  const output = BigInt(amounts[amounts.length - 1]);
  if (output <= 0n) throw new Error("Uniswap V2 returned zero output");
  return output;
}

async function quoteV3(
  provider: JsonRpcProvider, quoterAddress: string, tokenIn: string, tokenOut: string,
  amountIn: bigint, fee: number, blockNumber: number,
): Promise<bigint> {
  const quoter = new Contract(quoterAddress, V3_QUOTER_ABI, provider);
  const result = await quoter.quoteExactInputSingle.staticCall(
    { tokenIn, tokenOut, amountIn, fee, sqrtPriceLimitX96: 0 },
    { blockTag: blockNumber },
  );
  const output = BigInt(result.amountOut);
  if (output <= 0n) throw new Error("V3 quoter returned zero output");
  return output;
}

interface Venue {
  name: DexName;
  fee: number | null;
  quote: (tokenIn: string, tokenOut: string, amount: bigint) => Promise<bigint>;
}

function getUniswapV4EthUsdcPoolKey() {
  return {
    currency0: ZeroAddress,
    currency1: ETHEREUM_ADDRESSES.usdc,
    fee: 0x800000,
    tickSpacing: 4,
    hooks: ETHEREUM_ADDRESSES.uniswapV4VolatileHook,
  };
}

export function getUniswapV4EthUsdcPoolId(): string {
  const poolKey = getUniswapV4EthUsdcPoolKey();
  return keccak256(AbiCoder.defaultAbiCoder().encode(
    ["address", "address", "uint24", "int24", "address"],
    [poolKey.currency0, poolKey.currency1, poolKey.fee, poolKey.tickSpacing, poolKey.hooks],
  ));
}

async function readUniswapV4EthUsdcPool(provider: JsonRpcProvider, blockNumber: number): Promise<void> {
  const computedPoolId = getUniswapV4EthUsdcPoolId();
  if (computedPoolId.toLowerCase() !== ETHEREUM_ADDRESSES.uniswapV4EthUsdcPoolId.toLowerCase()) {
    throw new Error("Uniswap V4 ETH/USDC pool key did not match the published pool ID");
  }
  const stateView = new Contract(ETHEREUM_ADDRESSES.uniswapV4StateView, V4_STATE_VIEW_ABI, provider);
  const [slot0, liquidity] = await Promise.all([
    stateView.getSlot0(computedPoolId, { blockTag: blockNumber }),
    stateView.getLiquidity(computedPoolId, { blockTag: blockNumber }),
  ]);
  if (BigInt(liquidity) <= 0n || BigInt(slot0.sqrtPriceX96) <= 0n) {
    throw new Error("Uniswap V4 ETH/USDC volatile pool is not initialized or has no active liquidity");
  }
}

async function quoteV4EthUsdc(
  provider: JsonRpcProvider, tokenIn: string, tokenOut: string, amountIn: bigint, blockNumber: number,
): Promise<bigint> {
  const wethToUsdc = tokenIn.toLowerCase() === ETHEREUM_ADDRESSES.weth.toLowerCase()
    && tokenOut.toLowerCase() === ETHEREUM_ADDRESSES.usdc.toLowerCase();
  const usdcToWeth = tokenIn.toLowerCase() === ETHEREUM_ADDRESSES.usdc.toLowerCase()
    && tokenOut.toLowerCase() === ETHEREUM_ADDRESSES.weth.toLowerCase();
  if (!wethToUsdc && !usdcToWeth) throw new Error("Uniswap V4 adapter currently supports the native ETH/USDC hook pool only");
  if (amountIn >= (1n << 128n)) throw new Error("Uniswap V4 quote amount exceeds uint128");
  const quoter = new Contract(ETHEREUM_ADDRESSES.uniswapV4Quoter, V4_QUOTER_ABI, provider);
  const result = await quoter.quoteExactInputSingle.staticCall({
    poolKey: getUniswapV4EthUsdcPoolKey(),
    zeroForOne: wethToUsdc,
    exactAmount: amountIn,
    hookData: "0x",
  }, { blockTag: blockNumber });
  const output = BigInt(result.amountOut);
  if (output <= 0n) throw new Error("Uniswap V4 Quoter returned zero output");
  return output;
}

async function quoteGasInAsset(
  provider: JsonRpcProvider,
  borrowedAsset: string,
  gasCostWeth: bigint,
  blockNumber: number,
  feeTiers: number[],
): Promise<bigint> {
  if (gasCostWeth === 0n) return 0n;
  const attempts: Array<() => Promise<bigint>> = [
    () => quoteV2(provider, ETHEREUM_ADDRESSES.weth, borrowedAsset, gasCostWeth, blockNumber),
    ...feeTiers.map(fee => () => quoteV3(provider, ETHEREUM_ADDRESSES.uniswapV3QuoterV2, ETHEREUM_ADDRESSES.weth, borrowedAsset, gasCostWeth, fee, blockNumber)),
    ...feeTiers.map(fee => () => quoteV3(provider, ETHEREUM_ADDRESSES.pancakeV3QuoterV2, ETHEREUM_ADDRESSES.weth, borrowedAsset, gasCostWeth, fee, blockNumber)),
  ];
  const results = await Promise.allSettled(attempts.map(quote => quote()));
  const outputs = results.flatMap(result => result.status === "fulfilled" ? [result.value] : []);
  if (outputs.length === 0) throw new Error("Unable to convert the ETH gas estimate into LINK at the pinned block; net LINK estimates are withheld.");
  // Use the highest LINK output for the same WETH gas amount as a conservative cost conversion.
  return outputs.reduce((highest, value) => value > highest ? value : highest, 0n);
}

export async function scanEthereumRoutes(args: {
  rpcUrl: string;
  borrowedAsset: BorrowAsset;
  amount: string;
  gasUnits: string;
}): Promise<EthereumScanResult> {
  if (!args.rpcUrl.trim()) throw new Error("An Ethereum mainnet read-only RPC URL is required");
  const tokenIn = args.borrowedAsset === "WETH" ? ETHEREUM_ADDRESSES.weth : ETHEREUM_ADDRESSES.link;
  const borrowedAmount = parseUnits(args.amount, 18);
  if (borrowedAmount <= 0n) throw new Error("Borrowed amount must be greater than zero");
  if (!/^\d+$/.test(args.gasUnits)) throw new Error("Gas units must be a whole positive number");
  const gasUnits = BigInt(args.gasUnits);
  if (gasUnits < 100_000n || gasUnits > 8_000_000n) {
    throw new Error("Gas units must be between 100,000 and 8,000,000");
  }

  const provider = new JsonRpcProvider(args.rpcUrl, 1, { staticNetwork: true });
  try {
    const snapshot = await readSnapshot(provider, tokenIn);
    const premium = premiumFor(borrowedAmount, snapshot.aavePremiumBps);
    const gasCost = gasUnits * snapshot.maxFeePerGas;
    const usdc = ETHEREUM_ADDRESSES.usdc;
    const uniFeeTiers = [100, 500, 3_000, 10_000];
    const pancakeFeeTiers = [100, 500, 2_500, 10_000];
    const gasCostInAsset = args.borrowedAsset === "WETH"
      ? gasCost
      : await quoteGasInAsset(provider, tokenIn, gasCost, snapshot.blockNumber, [...uniFeeTiers, ...pancakeFeeTiers]);
    const venues: Venue[] = [
      ...(args.borrowedAsset === "WETH" ? [{
        name: "Uniswap V4" as const,
        fee: null,
        quote: (a: string, b: string, n: bigint) => quoteV4EthUsdc(provider, a, b, n, snapshot.blockNumber),
      }] : []),

      { name: "Uniswap V2", fee: null, quote: (a, b, n) => quoteV2(provider, a, b, n, snapshot.blockNumber) },
      ...uniFeeTiers.map(fee => ({
        name: "Uniswap V3" as const, fee,
        quote: (a: string, b: string, n: bigint) => quoteV3(provider, ETHEREUM_ADDRESSES.uniswapV3QuoterV2, a, b, n, fee, snapshot.blockNumber),
      })),
      ...pancakeFeeTiers.map(fee => ({
        name: "PancakeSwap V3" as const, fee,
        quote: (a: string, b: string, n: bigint) => quoteV3(provider, ETHEREUM_ADDRESSES.pancakeV3QuoterV2, a, b, n, fee, snapshot.blockNumber),
      })),
    ];
    const candidates: EthereumRouteCandidate[] = [];
    const unavailable: string[] = [];
    if (args.borrowedAsset === "WETH") {
      try {
        await readUniswapV4EthUsdcPool(provider, snapshot.blockNumber);
      } catch (error) {
        unavailable.push(`Uniswap V4 ETH/USDC pool: ${summarizeEthereumError(error)}`);
      }
    }
    const attempts: Array<{ buy: Venue; sell: Venue }> = [];
    for (const buy of venues) for (const sell of venues) {
      if (buy.name !== sell.name || (buy.name === "Uniswap V3" && buy.fee !== sell.fee)) attempts.push({ buy, sell });
    }

    let nextAttempt = 0;
    const worker = async () => {
      while (nextAttempt < attempts.length) {
        const { buy, sell } = attempts[nextAttempt++];
        const routeName = `${buy.name}${buy.fee ? ` ${buy.fee}` : ""} → ${sell.name}${sell.fee ? ` ${sell.fee}` : ""}`;
        try {
          const intermediateAmount = await buy.quote(tokenIn, usdc, borrowedAmount);
          const amountOut = await sell.quote(usdc, tokenIn, intermediateAmount);
          candidates.push({
            id: routeName,
            buyVenue: buy.name,
            sellVenue: sell.name,
            buyFeeTier: buy.fee,
            sellFeeTier: sell.fee,
            amountIn: borrowedAmount,
            intermediateAmount,
            amountOut,
            grossDelta: amountOut - borrowedAmount,
            flashLoanPremium: premium,
            gasCost: gasCostInAsset,
            estimatedNet: amountOut - borrowedAmount - premium - gasCostInAsset,
            blockNumber: snapshot.blockNumber,
          });
        } catch (error) {
          unavailable.push(`${routeName}: ${summarizeEthereumError(error)}`);
        }
      }
    };
    await Promise.all(Array.from({ length: 3 }, () => worker()));

    const confirmedBlock = await provider.getBlock(snapshot.blockNumber);
    if (confirmedBlock?.hash !== snapshot.blockHash) {
      throw new Error("The pinned Ethereum block changed during the scan; discard these quotes and rescan");
    }
    candidates.sort((a, b) => a.estimatedNet === b.estimatedNet ? 0 : a.estimatedNet > b.estimatedNet ? -1 : 1);
    return { snapshot, borrowedAsset: args.borrowedAsset, borrowedAmount, gasUnits, candidates, unavailable };
  } finally {
    await provider.destroy();
  }
}

export function formatWeth(value: bigint): string {
  return Number(formatUnits(value, 18)).toLocaleString("en-US", { minimumFractionDigits: 6, maximumFractionDigits: 8 });
}

export function formatUsdc(value: bigint): string {
  return Number(formatUnits(value, 6)).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatAsset(value: bigint, asset: BorrowAsset): string {
  return Number(formatUnits(value, 18)).toLocaleString("en-US", { minimumFractionDigits: 6, maximumFractionDigits: 8 });
}
