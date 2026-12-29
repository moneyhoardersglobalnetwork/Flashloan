import { Contract, JsonRpcProvider, formatUnits, parseUnits } from "ethers";

export const ETHEREUM_CHAIN_ID = 1n;
export const ETHEREUM_RPC_FALLBACK = "https://ethereum-rpc.publicnode.com";
export const ETHEREUM_ADDRESSES = {
  aavePoolAddressesProvider: "0x2f39d218133AFaB8F2B819B1066c7E434Ad94E9e",
  uniswapV2Router: "0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D",
  uniswapV3QuoterV2: "0x61fFE014bA17989E743c5F6cB21bF9697530B21e",
  weth: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
  usdc: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
} as const;

const PROVIDER_ABI = ["function getPool() view returns (address)"];
const AAVE_POOL_ABI = ["function FLASHLOAN_PREMIUM_TOTAL() view returns (uint128)"];
const V2_ROUTER_ABI = [
  "function getAmountsOut(uint256 amountIn,address[] calldata path) view returns (uint256[] memory amounts)",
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
}

export interface EthereumRouteCandidate {
  id: string;
  buyVenue: "Uniswap V2" | "Uniswap V3";
  sellVenue: "Uniswap V2" | "Uniswap V3";
  feeTier: number | null;
  amountIn: bigint;
  intermediateAmount: bigint;
  amountOut: bigint;
  grossDelta: bigint;
  flashLoanPremium: bigint;
  gasCost: bigint;
  estimatedNet: bigint;
  blockNumber: number;
}

export interface EthereumScanResult {
  snapshot: EthereumSnapshot;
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
    .replace(/https?:\\/\\/[^\\s"'<>]+/gi, "[RPC endpoint]")
    .replace(/((?:api[_-]?key|apikey|token|secret|project[_-]?id)=)[^&\\s]+/gi, "$1[redacted]")
    .replace(/Bearer\\s+[A-Za-z0-9._~-]+/gi, "Bearer [redacted]")
    .replace(/\\s+/g, " ")
    .trim();
  return safe.length > 240 ? safe.slice(0, 237) + "..." : safe || "Ethereum read request failed";
}

async function readSnapshot(provider: JsonRpcProvider): Promise<EthereumSnapshot> {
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

  const providerContract = new Contract(
    ETHEREUM_ADDRESSES.aavePoolAddressesProvider,
    PROVIDER_ABI,
    provider,
  );
  const aavePool = await providerContract.getPool({ blockTag: blockNumber }) as string;
  if (!aavePool || aavePool.toLowerCase() === "0x0000000000000000000000000000000000000000") {
    throw new Error("Aave Ethereum PoolAddressesProvider returned an empty Pool address");
  }
  if (await provider.getCode(aavePool, blockNumber) === "0x") {
    throw new Error("The Aave Pool address has no contract code at the selected block");
  }
  const pool = new Contract(aavePool, AAVE_POOL_ABI, provider);
  const aavePremiumBps = BigInt(await pool.FLASHLOAN_PREMIUM_TOTAL({ blockTag: blockNumber }));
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
    aavePremiumBps,
  };
}

async function quoteV2(
  provider: JsonRpcProvider,
  tokenIn: string,
  tokenOut: string,
  amountIn: bigint,
  blockNumber: number,
): Promise<bigint> {
  const router = new Contract(ETHEREUM_ADDRESSES.uniswapV2Router, V2_ROUTER_ABI, provider);
  const amounts = await router.getAmountsOut.staticCall(
    amountIn,
    [tokenIn, tokenOut],
    { blockTag: blockNumber },
  ) as bigint[];
  const output = BigInt(amounts[amounts.length - 1]);
  if (output <= 0n) throw new Error("Uniswap V2 returned zero output");
  return output;
}

async function quoteV3(
  provider: JsonRpcProvider,
  tokenIn: string,
  tokenOut: string,
  amountIn: bigint,
  fee: number,
  blockNumber: number,
): Promise<bigint> {
  const quoter = new Contract(ETHEREUM_ADDRESSES.uniswapV3QuoterV2, V3_QUOTER_ABI, provider);
  const result = await quoter.quoteExactInputSingle.staticCall(
    { tokenIn, tokenOut, amountIn, fee, sqrtPriceLimitX96: 0 },
    { blockTag: blockNumber },
  );
  const output = BigInt(result.amountOut);
  if (output <= 0n) throw new Error("Uniswap V3 returned zero output");
  return output;
}

export async function scanEthereumV2V3Routes(args: {
  rpcUrl: string;
  amountWeth: string;
  gasUnits: string;
}): Promise<EthereumScanResult> {
  if (!args.rpcUrl.trim()) throw new Error("An Ethereum mainnet read-only RPC URL is required");
  const borrowedAmount = parseUnits(args.amountWeth, 18);
  if (borrowedAmount <= 0n) throw new Error("Borrowed WETH amount must be greater than zero");
  if (!/^\d+$/.test(args.gasUnits)) throw new Error("Gas units must be a whole positive number");
  const gasUnits = BigInt(args.gasUnits);
  if (gasUnits < 100_000n || gasUnits > 5_000_000n) {
    throw new Error("Gas units must be between 100,000 and 5,000,000");
  }

  const provider = new JsonRpcProvider(args.rpcUrl, 1, { staticNetwork: true });
  try {
    const snapshot = await readSnapshot(provider);
    const premium = premiumFor(borrowedAmount, snapshot.aavePremiumBps);
    const gasCost = gasUnits * snapshot.maxFeePerGas;
    const candidates: EthereumRouteCandidate[] = [];
    const unavailable: string[] = [];
    const feeTiers = [100, 500, 3_000, 10_000];

    const attempts: Array<{
      id: string;
      buyVenue: "Uniswap V2" | "Uniswap V3";
      sellVenue: "Uniswap V2" | "Uniswap V3";
      feeTier: number | null;
      first: () => Promise<bigint>;
      second: (intermediate: bigint) => Promise<bigint>;
    }> = [
      {
        id: "V2 → V3",
        buyVenue: "Uniswap V2",
        sellVenue: "Uniswap V3",
        feeTier: null,
        first: () => quoteV2(provider, ETHEREUM_ADDRESSES.weth, ETHEREUM_ADDRESSES.usdc, borrowedAmount, snapshot.blockNumber),
        second: (amount) => quoteV3(provider, ETHEREUM_ADDRESSES.usdc, ETHEREUM_ADDRESSES.weth, amount, 500, snapshot.blockNumber),
      },
      {
        id: "V3 → V2",
        buyVenue: "Uniswap V3",
        sellVenue: "Uniswap V2",
        feeTier: null,
        first: () => quoteV3(provider, ETHEREUM_ADDRESSES.weth, ETHEREUM_ADDRESSES.usdc, borrowedAmount, 500, snapshot.blockNumber),
        second: (amount) => quoteV2(provider, ETHEREUM_ADDRESSES.usdc, ETHEREUM_ADDRESSES.weth, amount, snapshot.blockNumber),
      },
    ];

    for (const attempt of attempts) {
      try {
        const intermediateAmount = await attempt.first();
        const amountOut = await attempt.second(intermediateAmount);
        candidates.push({
          id: attempt.id,
          buyVenue: attempt.buyVenue,
          sellVenue: attempt.sellVenue,
          feeTier: attempt.buyVenue === "Uniswap V3" ? 500 : 500,
          amountIn: borrowedAmount,
          intermediateAmount,
          amountOut,
          grossDelta: amountOut - borrowedAmount,
          flashLoanPremium: premium,
          gasCost,
          estimatedNet: amountOut - borrowedAmount - premium - gasCost,
          blockNumber: snapshot.blockNumber,
        });
      } catch (error) {
        unavailable.push(`${attempt.id}: ${error instanceof Error ? error.message : "quote unavailable"}`);
      }
    }

    for (const feeTier of feeTiers.filter(fee => fee !== 500)) {
      for (const direction of ["V2 → V3", "V3 → V2"] as const) {
        try {
          const first = direction === "V2 → V3"
            ? await quoteV2(provider, ETHEREUM_ADDRESSES.weth, ETHEREUM_ADDRESSES.usdc, borrowedAmount, snapshot.blockNumber)
            : await quoteV3(provider, ETHEREUM_ADDRESSES.weth, ETHEREUM_ADDRESSES.usdc, borrowedAmount, feeTier, snapshot.blockNumber);
          const second = direction === "V2 → V3"
            ? await quoteV3(provider, ETHEREUM_ADDRESSES.usdc, ETHEREUM_ADDRESSES.weth, first, feeTier, snapshot.blockNumber)
            : await quoteV2(provider, ETHEREUM_ADDRESSES.usdc, ETHEREUM_ADDRESSES.weth, first, snapshot.blockNumber);
          const buyVenue = direction === "V2 → V3" ? "Uniswap V2" : "Uniswap V3";
          const sellVenue = direction === "V2 → V3" ? "Uniswap V3" : "Uniswap V2";
          candidates.push({
            id: `${direction} · ${feeTier / 10_000}%`,
            buyVenue,
            sellVenue,
            feeTier,
            amountIn: borrowedAmount,
            intermediateAmount: first,
            amountOut: second,
            grossDelta: second - borrowedAmount,
            flashLoanPremium: premium,
            gasCost,
            estimatedNet: second - borrowedAmount - premium - gasCost,
            blockNumber: snapshot.blockNumber,
          });
        } catch (error) {
          unavailable.push(`${direction} · ${feeTier}: ${summarizeEthereumError(error)}`);
        }
      }
    }

    const confirmedBlock = await provider.getBlock(snapshot.blockNumber);
    if (confirmedBlock?.hash !== snapshot.blockHash) {
      throw new Error("The pinned Ethereum block changed during the scan; discard these quotes and rescan");
    }
    candidates.sort((a, b) => a.estimatedNet === b.estimatedNet ? 0 : a.estimatedNet > b.estimatedNet ? -1 : 1);
    return { snapshot, borrowedAmount, gasUnits, candidates, unavailable };
  } finally {
    await provider.destroy();
  }
}

export function formatWeth(value: bigint): string {
  return Number(formatUnits(value, 18)).toLocaleString("en-US", {
    minimumFractionDigits: 6,
    maximumFractionDigits: 8,
  });
}

export function formatUsdc(value: bigint): string {
  return Number(formatUnits(value, 6)).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
