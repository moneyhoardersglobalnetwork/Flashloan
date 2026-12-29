import { Contract, JsonRpcProvider, getAddress, isAddress } from "ethers";

export const BASE_CHAIN_ID = 8453;
export const BASE_UNISWAP_V3_QUOTER_V2 = "0x3d4e44Eb1374240CE5F1B871ab261CD16335B76a";

const QUOTER_ABI = [
  "function quoteExactInputSingle((address tokenIn,address tokenOut,uint256 amountIn,uint24 fee,uint160 sqrtPriceLimitX96)) returns (uint256 amountOut,uint160 sqrtPriceX96After,uint32 initializedTicksCrossed,uint256 gasEstimate)",
];

export interface BaseUniswapQuoteRequest {
  rpcUrl: string;
  tokenIn: string;
  tokenOut: string;
  amountIn: bigint;
  fee: 100 | 500 | 3000 | 10000;
  blockNumber?: number;
}

export interface BaseUniswapQuote {
  chainId: 8453;
  tokenIn: string;
  tokenOut: string;
  amountIn: bigint;
  amountOut: bigint;
  fee: number;
  gasEstimate: bigint;
  blockNumber: number;
  blockHash: string;
  blockTimestamp: number;
  quoter: string;
}

/**
 * Read-only quote against Uniswap V3 QuoterV2 on Base.
 * The eth_call is pinned to the block whose number/hash are returned.
 * This is an indicative quote, not a guarantee of execution or profitability.
 */
export function validateBaseUniswapQuoteRequest(request: BaseUniswapQuoteRequest): { tokenIn: string; tokenOut: string } {
  if (!request.rpcUrl.trim()) throw new Error("A Base RPC URL is required");
  if (!isAddress(request.tokenIn) || !isAddress(request.tokenOut)) {
    throw new Error("Input and output tokens must be valid addresses");
  }
  const tokenIn = getAddress(request.tokenIn);
  const tokenOut = getAddress(request.tokenOut);
  if (tokenIn === tokenOut) throw new Error("Input and output tokens must differ");
  if (request.amountIn <= 0n) throw new RangeError("amountIn must be greater than zero");
  if (request.blockNumber !== undefined && (!Number.isSafeInteger(request.blockNumber) || request.blockNumber < 1)) {
    throw new RangeError("blockNumber must be a positive safe integer");
  }
  if (![100, 500, 3000, 10000].includes(request.fee)) {
    throw new RangeError("Unsupported Uniswap V3 fee tier");
  }
  return { tokenIn, tokenOut };
}

export async function quoteBaseUniswapV3ExactInput(
  request: BaseUniswapQuoteRequest,
): Promise<BaseUniswapQuote> {
  const { tokenIn, tokenOut } = validateBaseUniswapQuoteRequest(request);

  const provider = new JsonRpcProvider(request.rpcUrl);
  try {
    const network = await provider.getNetwork();
    if (network.chainId !== BigInt(BASE_CHAIN_ID)) {
      throw new Error(`Expected Base chain ID ${BASE_CHAIN_ID}, received ${network.chainId}`);
    }

    const blockNumber = request.blockNumber ?? await provider.getBlockNumber();
    const block = await provider.getBlock(blockNumber);
    if (!block?.hash) throw new Error("Unable to resolve the quote block hash");

    const [inputCode, outputCode, quoterCode] = await Promise.all([
      provider.getCode(tokenIn, blockNumber),
      provider.getCode(tokenOut, blockNumber),
      provider.getCode(BASE_UNISWAP_V3_QUOTER_V2, blockNumber),
    ]);
    if (inputCode === "0x" || outputCode === "0x") throw new Error("A quote token has no contract code at the quote block");
    if (quoterCode === "0x") throw new Error("Uniswap QuoterV2 has no contract code at the quote block");

    const quoter = new Contract(BASE_UNISWAP_V3_QUOTER_V2, QUOTER_ABI, provider);
    const result = await quoter.quoteExactInputSingle.staticCall(
      { tokenIn, tokenOut, amountIn: request.amountIn, fee: request.fee, sqrtPriceLimitX96: 0n },
      { blockTag: blockNumber },
    );
    const confirmedBlock = await provider.getBlock(blockNumber);
    if (confirmedBlock?.hash !== block.hash) {
      throw new Error("Quote block changed during the request; retry against a stable block");
    }

    return {
      chainId: BASE_CHAIN_ID,
      tokenIn,
      tokenOut,
      amountIn: request.amountIn,
      amountOut: result.amountOut as bigint,
      fee: request.fee,
      gasEstimate: result.gasEstimate as bigint,
      blockNumber,
      blockHash: block.hash,
      blockTimestamp: block.timestamp,
      quoter: BASE_UNISWAP_V3_QUOTER_V2,
    };
  } finally {
    await provider.destroy();
  }
}
