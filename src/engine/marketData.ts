import { ETHEREUM_ADDRESSES } from "./ethereumResearch";

export interface MarketPair {
  chainId?: string;
  dexId: string;
  pairAddress: string;
  baseToken: { address: string; name: string; symbol: string };
  quoteToken: { address: string; name: string; symbol: string };
  priceUsd?: string;
  priceNative?: string;
  liquidity?: { usd?: number; base?: number; quote?: number };
  volume?: { h24?: number; h6?: number; h1?: number; m5?: number };
  priceChange?: { h24?: number; h6?: number; h1?: number; m5?: number };
  txns?: { h24?: { buys?: number; sells?: number } };
  fdv?: number;
  marketCap?: number;
  url?: string;
  pairCreatedAt?: number;
}

export interface MarketSnapshot {
  token: "WETH" | "LINK";
  priceUsd: number | null;
  change24h: number | null;
  volume24h: number;
  liquidityUsd: number;
  marketCap: number | null;
  pairs: MarketPair[];
  updatedAt: number;
  source: "DexScreener";
}

const TOKEN_ADDRESSES = {
  WETH: ETHEREUM_ADDRESSES.weth.toLowerCase(),
  LINK: ETHEREUM_ADDRESSES.link.toLowerCase(),
};

function isEthereumPair(pair: MarketPair): boolean {
  return pair.chainId === "ethereum";
}

export async function fetchTokenMarket(token: "WETH" | "LINK"): Promise<MarketSnapshot> {
  const address = TOKEN_ADDRESSES[token];
  const response = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${address}`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`DexScreener returned HTTP ${response.status}`);
  const payload = await response.json() as { pairs?: MarketPair[] | null };
  const pairs = (payload.pairs ?? [])
    .filter(isEthereumPair)
    .filter(pair => pair.baseToken.address.toLowerCase() === address || pair.quoteToken.address.toLowerCase() === address)
    .sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))
    .slice(0, 12);
  const primary = pairs[0];
  const baseIsTarget = primary?.baseToken.address.toLowerCase() === address;
  const basePriceUsd = Number(primary?.priceUsd ?? 0);
  const basePriceInQuote = Number(primary?.priceNative ?? 0);
  const priceUsd = baseIsTarget ? basePriceUsd
    : basePriceInQuote > 0 ? basePriceUsd / basePriceInQuote : null;
  return {
    token,
    priceUsd: priceUsd && Number.isFinite(priceUsd) ? priceUsd : null,
    change24h: primary?.priceChange?.h24 ?? null,
    volume24h: pairs.reduce((sum, pair) => sum + (pair.volume?.h24 ?? 0), 0),
    liquidityUsd: pairs.reduce((sum, pair) => sum + (pair.liquidity?.usd ?? 0), 0),
    marketCap: primary?.marketCap ?? primary?.fdv ?? null,
    pairs,
    updatedAt: Date.now(),
    source: "DexScreener",
  };
}

export async function fetchEthereumMarket(): Promise<MarketSnapshot[]> {
  const results = await Promise.allSettled([
    fetchTokenMarket("WETH"),
    fetchTokenMarket("LINK"),
  ]);
  return results.flatMap(result => result.status === "fulfilled" ? [result.value] : []);
}
