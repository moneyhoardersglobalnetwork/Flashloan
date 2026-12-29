import { Contract, JsonRpcProvider, getAddress, isAddress } from "ethers";

export const BASE_AERODROME_ROUTER = "0xcF77a3Ba9A5CA399B7c97c74d54e5b1Beb874E43";
export const BASE_CHAIN_ID = 8453;

const ROUTER_ABI = ["function defaultFactory() view returns (address)"];
const FACTORY_ABI = ["function getPool(address,address,bool) view returns (address)"];
const POOL_ABI = ["function getAmountOut(uint256,address) view returns (uint256)"];

export interface BaseAerodromeQuoteRequest {
  rpcUrl: string;
  tokenIn: string;
  tokenOut: string;
  amountIn: bigint;
  stable: boolean;
  blockNumber?: number;
}

export interface BaseAerodromeQuote {
  chainId: 8453;
  venue: "aerodrome-v2";
  tokenIn: string;
  tokenOut: string;
  amountIn: bigint;
  amountOut: bigint;
  stable: boolean;
  pool: string;
  factory: string;
  router: string;
  blockNumber: number;
  blockHash: string;
  blockTimestamp: number;
}

export function validateBaseAerodromeQuoteRequest(
  request: BaseAerodromeQuoteRequest,
): { tokenIn: string; tokenOut: string } {
  if (!request.rpcUrl.trim()) throw new Error("A Base RPC URL is required");
  if (!isAddress(request.tokenIn) || !isAddress(request.tokenOut)) {
    throw new Error("Input and output tokens must be valid addresses");
  }
  const tokenIn = getAddress(request.tokenIn);
  const tokenOut = getAddress(request.tokenOut);
  if (tokenIn === tokenOut) throw new Error("Input and output tokens must differ");
  if (request.amountIn <= 0n) throw new RangeError("amountIn must be greater than zero");
  if (typeof request.stable !== "boolean") throw new TypeError("stable must be a boolean pool type");
  if (request.blockNumber !== undefined && (!Number.isSafeInteger(request.blockNumber) || request.blockNumber < 1)) {
    throw new RangeError("blockNumber must be a positive safe integer");
  }
  return { tokenIn, tokenOut };
}

/**
 * Read-only Aerodrome V2 quote on Base. The router's default factory is
 * resolved on-chain; the factory locates the stable/volatile pool and the
 * pool computes output for the exact input token. All calls are pinned to
 * one block. No transaction is signed or broadcast.
 */
export async function quoteBaseAerodromeExactInput(
  request: BaseAerodromeQuoteRequest,
): Promise<BaseAerodromeQuote> {
  const { tokenIn, tokenOut } = validateBaseAerodromeQuoteRequest(request);
  const provider = new JsonRpcProvider(request.rpcUrl);
  try {
    const network = await provider.getNetwork();
    if (network.chainId !== BigInt(BASE_CHAIN_ID)) {
      throw new Error(`Expected Base chain ID ${BASE_CHAIN_ID}, received ${network.chainId}`);
    }

    const blockNumber = request.blockNumber ?? await provider.getBlockNumber();
    const block = await provider.getBlock(blockNumber);
    if (!block?.hash) throw new Error("Unable to resolve the quote block hash");

    const [inputCode, outputCode, routerCode] = await Promise.all([
      provider.getCode(tokenIn, blockNumber),
      provider.getCode(tokenOut, blockNumber),
      provider.getCode(BASE_AERODROME_ROUTER, blockNumber),
    ]);
    if (inputCode === "0x" || outputCode === "0x") throw new Error("A quote token has no contract code at the quote block");
    if (routerCode === "0x") throw new Error("Aerodrome Router has no contract code at the quote block");

    const router = new Contract(BASE_AERODROME_ROUTER, ROUTER_ABI, provider);
    const factoryAddress = getAddress(await router.defaultFactory({ blockTag: blockNumber }));
    if (factoryAddress === getAddress("0x0000000000000000000000000000000000000000")) {
      throw new Error("Aerodrome Router returned a zero default factory");
    }
    if (await provider.getCode(factoryAddress, blockNumber) === "0x") {
      throw new Error("Aerodrome default factory has no contract code at the quote block");
    }

    const factory = new Contract(factoryAddress, FACTORY_ABI, provider);
    const poolAddress = getAddress(await factory.getPool(tokenIn, tokenOut, request.stable, { blockTag: blockNumber }));
    if (poolAddress === getAddress("0x0000000000000000000000000000000000000000")) {
      throw new Error(`Aerodrome ${request.stable ? "stable" : "volatile"} pool does not exist for this pair`);
    }
    if (await provider.getCode(poolAddress, blockNumber) === "0x") {
      throw new Error("Aerodrome factory returned a pool without contract code");
    }

    const pool = new Contract(poolAddress, POOL_ABI, provider);
    const amountOut = await pool.getAmountOut.staticCall(request.amountIn, tokenIn, { blockTag: blockNumber });
    if (amountOut <= 0n) throw new Error("Aerodrome pool returned zero output");

    const confirmedBlock = await provider.getBlock(blockNumber);
    if (confirmedBlock?.hash !== block.hash) {
      throw new Error("Quote block changed during the request; retry against a stable block");
    }

    return {
      chainId: BASE_CHAIN_ID,
      venue: "aerodrome-v2",
      tokenIn,
      tokenOut,
      amountIn: request.amountIn,
      amountOut,
      stable: request.stable,
      pool: poolAddress,
      factory: factoryAddress,
      router: BASE_AERODROME_ROUTER,
      blockNumber,
      blockHash: block.hash,
      blockTimestamp: block.timestamp,
    };
  } finally {
    await provider.destroy();
  }
}
