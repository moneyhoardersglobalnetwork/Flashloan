import { useState } from "react";
import { formatEther, formatUnits, parseEther } from "ethers";
import { fetchBaseCrossVenueRoundTripQuotes } from "../engine/baseRoundTrip";
import type { BaseUniswapQuote } from "../engine/baseUniswapQuote";
import type { BaseAerodromeQuote } from "../engine/baseAerodromeQuote";

declare const __BASE_READ_RPC_URL__: string;

const WETH = "0x4200000000000000000000000000000000000006";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

type CrossVenueResult = { firstLeg: BaseUniswapQuote; secondLeg: BaseAerodromeQuote };

export default function BaseCrossVenuePanel() {
  const [rpcUrl, setRpcUrl] = useState(__BASE_READ_RPC_URL__ ?? "");
  const [amount, setAmount] = useState("0.01");
  const [stable, setStable] = useState("false");
  const [result, setResult] = useState<CrossVenueResult | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function quoteRoute() {
    setError("");
    setResult(null);
    setLoading(true);
    try {
      const route = await fetchBaseCrossVenueRoundTripQuotes({
        rpcUrl,
        borrowedToken: WETH,
        intermediateToken: USDC,
        borrowedAmount: parseEther(amount),
        uniswapFee: 500,
        aerodromeStable: stable === "true",
      });
      setResult(route);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to retrieve cross-venue quotes");
    } finally {
      setLoading(false);
    }
  }

  const delta = result ? result.secondLeg.amountOut - result.firstLeg.amountIn : 0n;

  return (
    <section className="panel cross-venue-panel">
      <div className="panel-head">
        <div>
          <h2>Base cross-venue route screen</h2>
          <p>Uniswap V3 → Aerodrome V2 · shared block · read-only</p>
        </div>
        <span className="quote-readonly-tag">READ ONLY</span>
      </div>
      <div className="quote-fields">
        <label className="quote-field">
          <span>Borrowed WETH amount</span>
          <input value={amount} onChange={event => setAmount(event.target.value)} inputMode="decimal" />
        </label>
        <label className="quote-field">
          <span>Aerodrome pool type</span>
          <select value={stable} onChange={event => setStable(event.target.value)}>
            <option value="false">Volatile</option>
            <option value="true">Stable</option>
          </select>
        </label>
        <label className="quote-field quote-field-wide">
          <span>Base read-only RPC URL</span>
          <input value={rpcUrl} onChange={event => setRpcUrl(event.target.value)} placeholder="Set VITE_BASE_READ_RPC_URL or paste a read-only endpoint" />
        </label>
      </div>
      <div className="quote-actions">
        <button className="btn btn-primary" onClick={quoteRoute} disabled={loading || !rpcUrl.trim()}>
          {loading ? "Comparing route…" : "Quote cross-venue route"}
        </button>
        <span>WETH → USDC on Uniswap, then USDC → WETH on Aerodrome.</span>
      </div>
      {error && <p className="quote-error" role="alert">{error}</p>}
      {result && (
        <div className="cross-venue-result" aria-live="polite">
          <div className="cross-venue-legs">
            <div><small>LEG 1 · UNISWAP V3</small><b>{formatUnits(result.firstLeg.amountOut, 6)} USDC</b><span>0.05% fee tier · block {result.firstLeg.blockNumber}</span></div>
            <div><small>LEG 2 · AERODROME V2</small><b>{formatEther(result.secondLeg.amountOut)} WETH</b><span>{result.secondLeg.stable ? "Stable" : "Volatile"} pool · {result.secondLeg.pool.slice(0, 10)}…</span></div>
          </div>
          <div className="cross-venue-return">
            <small>QUOTED RETURN DIFFERENCE BEFORE AAVE PREMIUM & GAS</small>
            <strong>{delta >= 0n ? "+" : "−"}{formatEther(delta >= 0n ? delta : -delta)} WETH</strong>
            <span>Block {result.firstLeg.blockNumber} · hash {result.firstLeg.blockHash.slice(0, 18)}…</span>
          </div>
        </div>
      )}
      <p className="quote-disclaimer">
        This is a two-quote screen, not a profitability or execution result. The displayed difference excludes Aave's flash-loan premium,
        transaction gas, price-source uncertainty, and execution-time slippage. It does not simulate the atomic transaction or broadcast anything.
      </p>
    </section>
  );
}
