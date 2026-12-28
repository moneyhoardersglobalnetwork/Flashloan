import { formatUnits } from "ethers";
import type { ScannableBaseQuote } from "./baseCrossVenueScanner";

export interface BaseRouteLegPresentation {
  venue: string;
  pool: string;
  detail: string;
}

export function describeBaseRouteLeg(leg: ScannableBaseQuote): BaseRouteLegPresentation {
  if ("fee" in leg) {
    const feePercent = (leg.fee / 10_000).toFixed(2).replace(/0+$/, "").replace(/\\.$/, "");
    return {
      venue: "Uniswap V3",
      pool: `${feePercent}% fee tier`,
      detail: `Quoter gas estimate: ${leg.gasEstimate.toString()} units`,
    };
  }
  return {
    venue: "Aerodrome V2",
    pool: leg.stable ? "Stable pool" : "Volatile pool",
    detail: `Pool ${leg.pool}`,
  };
}

export function formatBaseRouteTokenAmount(
  amount: bigint,
  tokenAddress: string,
  metadataByAddress: Record<string, { symbol: string; decimals: number }>,
): string {
  const normalizedAddress = tokenAddress.toLowerCase();
  if (normalizedAddress === "0x4200000000000000000000000000000000000006") {
    return `${formatUnits(amount, 18)} WETH`;
  }
  const metadata = metadataByAddress[normalizedAddress];
  if (!metadata) return `${amount.toString()} raw units · ${tokenAddress}`;
  return `${formatUnits(amount, metadata.decimals)} ${metadata.symbol}`;
}
