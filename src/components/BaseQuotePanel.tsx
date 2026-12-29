import { useEffect, useState } from "react";
import "./BaseQuotePanel.css";
import { formatUnits, parseUnits } from "ethers";
import {
  quoteBaseUniswapV3ExactInput,
  type BaseUniswapQuote,
} from "../engine/baseUniswapQuote";

declare const __BASE_READ_RPC_URL__: string;

const DEFAULT_WETH = "0x4200000000000000000000000000000000000006";
const DEFAULT_USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

function decimalCount(value: string, label: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 36) {
    throw new Error(`${label} decimals must be a whole number from 0 to 36`);
  }
  return parsed;
}

export default function BaseQuotePanel() {
  const [rpcUrl, setRpcUrl] = useState(__BASE_READ_RPC_URL__ ?? "");
  const [tokenIn, setTokenIn] = useState(DEFAULT_WETH);
  const [tokenOut, setTokenOut] = useState(DEFAULT_USDC);
  const [amountIn, setAmountIn] = useState("0.01");
  const [inputDecimals, setInputDecimals] = useState("18");
  const [outputDecimals, setOutputDecimals] = useState("6");
  const [fee, setFee] = useState("500");
  const [quote, setQuote] = useState<BaseUniswapQuote | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const quoteAgeSeconds = quote ? Math.max(0, Math.floor(now / 1000 - quote.blockTimestamp)) : null;
  const quoteIsStale = quoteAgeSeconds !== null && quoteAgeSeconds > 30;

  async function requestQuote() {
    setError("");
    setQuote(null);
    setLoading(true);
    try {
      const inDecimals = decimalCount(inputDecimals, "Input token");
      const outDecimals = decimalCount(outputDecimals, "Output token");
      const parsedAmount = parseUnits(amountIn, inDecimals);
      const result = await quoteBaseUniswapV3ExactInput({
        rpcUrl,
        tokenIn,
        tokenOut,
        amountIn: parsedAmount,
        fee: Number(fee) as 100 | 500 | 3000 | 10000,
      });
      setQuote(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to retrieve the Base quote");
    } finally {
      setLoading(false);
    }
  }

  let formattedOutput = "";
  if (quote) {
    try {
      formattedOutput = formatUnits(quote.amountOut, decimalCount(outputDecimals, "Output token"));
    } catch {
      formattedOutput = "Invalid output decimals";
    }
  }

  return (
    <section className="panel base-quote-panel">
      <div className="panel-head">
        <div>
          <h2>Base read-only quote</h2>
          <p>Uniswap V3 QuoterV2 · block-pinned · no wallet required</p>
        </div>
        <span className="quote-readonly-tag">READ ONLY</span>
      </div>
      <div className="quote-fields">
        <label className="quote-field quote-field-wide">
          <span>Base RPC URL</span>
          <input value={rpcUrl} disabled={loading} onChange={(event) => { setRpcUrl(event.target.value); setQuote(null); setError(""); }} placeholder="Set VITE_BASE_READ_RPC_URL or paste a read-only endpoint" />
        </label>
        <label className="quote-field quote-field-wide">
          <span>Input token address</span>
          <input value={tokenIn} disabled={loading} onChange={(event) => { setTokenIn(event.target.value); setQuote(null); setError(""); }} spellCheck={false} />
        </label>
        <label className="quote-field quote-field-wide">
          <span>Output token address</span>
          <input value={tokenOut} disabled={loading} onChange={(event) => { setTokenOut(event.target.value); setQuote(null); setError(""); }} spellCheck={false} />
        </label>
        <label className="quote-field">
          <span>Input amount</span>
          <input value={amountIn} disabled={loading} onChange={(event) => { setAmountIn(event.target.value); setQuote(null); setError(""); }} inputMode="decimal" />
        </label>
        <label className="quote-field">
          <span>Input decimals</span>
          <input value={inputDecimals} disabled={loading} onChange={(event) => { setInputDecimals(event.target.value); setQuote(null); setError(""); }} inputMode="numeric" />
        </label>
        <label className="quote-field">
          <span>Output decimals</span>
          <input value={outputDecimals} disabled={loading} onChange={(event) => { setOutputDecimals(event.target.value); setQuote(null); setError(""); }} inputMode="numeric" />
        </label>
        <label className="quote-field">
          <span>Pool fee tier</span>
          <select value={fee} disabled={loading} onChange={(event) => { setFee(event.target.value); setQuote(null); setError(""); }}>
            <option value="100">0.01%</option>
            <option value="500">0.05%</option>
            <option value="3000">0.30%</option>
            <option value="10000">1.00%</option>
          </select>
        </label>
      </div>
      <div className="quote-actions">
        <button className="btn btn-primary" onClick={requestQuote} disabled={loading || !rpcUrl.trim()}>
          {loading ? "Fetching quote…" : "Get Base quote"}
        </button>
        <span>Calls the official Base QuoterV2 with eth_call only.</span>
      </div>
      {!rpcUrl.trim() && <p className="quote-disclaimer" role="status">Setup required: configure <code>VITE_BASE_READ_RPC_URL</code> in the deployment environment, or paste a public read-only Base RPC endpoint above. Never paste a private key or signing secret. The endpoint is browser-visible.</p>}
      {error && <p className="quote-error" role="alert">{error}</p>}
      {quote && (
        <div className="quote-result" aria-live="polite">
          <div className="quote-output">
            <small>INDICATIVE OUTPUT</small>
            <strong>{formattedOutput}</strong>
            <span>Output-token units · not a profit estimate</span>
          </div>
          <div className="quote-metadata">
            <span><b>Quote age</b> {quoteAgeSeconds}s {quoteIsStale ? "· STALE — refresh quote" : "· recent snapshot"}</span>
            <span><b>Block</b> {quote.blockNumber}</span>
            <span><b>Block time</b> {new Date(quote.blockTimestamp * 1000).toLocaleString()}</span>
            <span><b>Pool fee</b> {(quote.fee / 10_000).toFixed(2)}%</span>
            <span><b>Quoter gas estimate</b> {quote.gasEstimate.toString()}</span>
            <span><b>Block hash</b> {quote.blockHash.slice(0, 18)}…</span>
          </div>
        </div>
      )}
      <p className="quote-disclaimer">
        Quotes are indicative and can become stale immediately. Quoter gas is not a complete transaction gas estimate.
        This panel does not calculate flash-loan profitability, build calldata, connect a wallet, sign, or broadcast.
      </p>
    </section>
  );
}
