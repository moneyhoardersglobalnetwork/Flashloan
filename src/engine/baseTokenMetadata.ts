import { Contract, JsonRpcProvider, formatUnits, getAddress, isAddress } from "ethers";

export interface BaseTokenMetadata {
  address: string;
  symbol: string;
  decimals: number;
  blockNumber: number;
  blockHash: string;
}

const ERC20_METADATA_ABI = [
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
];

/** Read ERC-20 display metadata at a specific Base block; never signs or broadcasts. */
export async function readBaseTokenMetadata(
  rpcUrl: string,
  tokenAddress: string,
  blockNumber: number,
  expectedBlockHash: string,
): Promise<BaseTokenMetadata> {
  if (!rpcUrl.trim()) throw new Error("A Base RPC URL is required");
  if (!isAddress(tokenAddress)) throw new Error("Token address must be valid");
  if (!Number.isSafeInteger(blockNumber) || blockNumber < 1) throw new RangeError("Metadata block must be a positive safe integer");
  if (!/^0x[0-9a-fA-F]{64}$/.test(expectedBlockHash)) throw new Error("Expected block hash is malformed");

  const address = getAddress(tokenAddress);
  const provider = new JsonRpcProvider(rpcUrl);
  try {
    const network = await provider.getNetwork();
    if (network.chainId !== 8453n) throw new Error(`Expected Base chain ID 8453, received ${network.chainId}`);
    const block = await provider.getBlock(blockNumber);
    if (!block?.hash || block.hash.toLowerCase() !== expectedBlockHash.toLowerCase()) {
      throw new Error("Token metadata block does not match the scan snapshot");
    }
    if (await provider.getCode(address, blockNumber) === "0x") {
      throw new Error("Token address has no contract code at the scan block");
    }
    const token = new Contract(address, ERC20_METADATA_ABI, provider);
    const [rawSymbol, rawDecimals] = await Promise.all([
      token.symbol({ blockTag: blockNumber }),
      token.decimals({ blockTag: blockNumber }),
    ]);
    if (typeof rawSymbol !== "string" || !rawSymbol.trim() || rawSymbol.length > 32) {
      throw new Error("Token returned an invalid symbol");
    }
    const decimals = Number(rawDecimals);
    if (!Number.isSafeInteger(decimals) || decimals < 0 || decimals > 36) {
      throw new Error("Token decimals are outside the supported display range (0–36)");
    }
    const confirmed = await provider.getBlock(blockNumber);
    if (confirmed?.hash?.toLowerCase() !== expectedBlockHash.toLowerCase()) {
      throw new Error("Metadata block changed during the request; discard the metadata");
    }
    return { address, symbol: rawSymbol.trim(), decimals, blockNumber, blockHash: expectedBlockHash };
  } finally {
    try {
      await provider.destroy();
    } catch {
      // Provider cleanup must not hide valid metadata or the original read error.
    }
  }
}

/** Format an integer token amount using metadata read at the same snapshot. */
export function formatBaseTokenAmount(amount: bigint, metadata: Pick<BaseTokenMetadata, "symbol" | "decimals">): string {
  if (!metadata.symbol.trim()) throw new Error("A token symbol is required");
  if (!Number.isSafeInteger(metadata.decimals) || metadata.decimals < 0 || metadata.decimals > 36) {
    throw new RangeError("Token decimals must be between 0 and 36");
  }
  return `${formatUnits(amount, metadata.decimals)} ${metadata.symbol}`;
}
