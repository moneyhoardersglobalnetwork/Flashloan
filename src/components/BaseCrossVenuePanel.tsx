import { useEffect, useState } from "react";
import BaseCandidateEvaluationPanel from "./BaseCandidateEvaluationPanel";
import { formatEther, parseEther } from "ethers";
import {
  scanBaseCrossVenueRoutes,
  summarizeBaseScanError,
  type BaseCrossVenueScanResult,
} from "../engine/baseCrossVenueScanner";
import { assessBaseCrossVenueSnapshotQuality } from "../engine/baseSnapshotQuality";
import { readBaseTokenMetadata, type BaseTokenMetadata } from "../engine/baseTokenMetadata";
import { describeBaseRouteLeg, formatBaseRouteTokenAmount } from "../engine/baseRoutePresentation";
import { classifyBaseScanFailure, countBaseScanFailures } from "../engine/baseScanDiagnostics";

declare const __BASE_READ_RPC_URL__: string;

const WETH = "0x4200000000000000000000000000000000000006";
const DEFAULT_INTERMEDIATE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

export default function BaseCrossVenuePanel() {
  const [rpcUrl, setRpcUrl] = useState(__BASE_READ_RPC_URL__ ?? "");
  const [amount, setAmount] = useState("0.01");
  const [tokens, setTokens] = useState(DEFAULT_INTERMEDIATE);
  const [result, setResult] = useState<BaseCrossVenueScanResult | null>(null);
  const [scannedBorrowedAmount, setScannedBorrowedAmount] = useState<bigint | null>(null);
  const [selectedCandidateId, setSelectedCandidateId] = useState<string>("");
  const [metadataByAddress, setMetadataByAddress] = useState<Record<string, BaseTokenMetadata>>({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const snapshotQuality = result
    ? assessBaseCrossVenueSnapshotQuality(result, Math.floor(now / 1000), 30)
    : null;
  const scanAgeSeconds = snapshotQuality?.ageSeconds ?? null;
  const scanIsStale = snapshotQuality?.status === "stale";
  const scanIsUsable = snapshotQuality?.status === "fresh";
  const failureCounts = result ? countBaseScanFailures(result.failures) : null;
  const routeAccountingComplete = result !== null &&
    Number.isSafeInteger(result.attemptedRoutes) && result.attemptedRoutes >= 1 &&
    result.candidates.length + result.failures.length === result.attemptedRoutes;

  async function scanRoutes() {
    setError("");
    setResult(null);
    setMetadataByAddress({});
    setLoading(true);
    try {
      const intermediateTokens = tokens.split(",").map(token => token.trim()).filter(Boolean);
      const borrowedAmount = parseEther(amount);
      const scan = await scanBaseCrossVenueRoutes({
        rpcUrl,
        borrowedToken: WETH,
        borrowedAmount,
        intermediateTokens,
        uniswapFeeTiers: [500, 3000],
        aerodromePoolTypes: [false, true],
        concurrency: 2,
      });
      setResult(scan);
      const tokenAddresses = [...new Set(scan.candidates.map(candidate => candidate.intermediateToken.toLowerCase()))];
      const metadataResults = await Promise.allSettled(tokenAddresses.map(address =>
        readBaseTokenMetadata(rpcUrl, address, scan.blockNumber, scan.blockHash)
      ));
      const metadata: Record<string, BaseTokenMetadata> = {};
      metadataResults.forEach((item) => {
        if (item.status === "fulfilled") metadata[item.value.address.toLowerCase()] = item.value;
      });
      setMetadataByAddress(metadata);
      setScannedBorrowedAmount(borrowedAmount);
      setSelectedCandidateId(scan.candidates[0]?.id ?? "");
    } catch (cause) {
      setError(summarizeBaseScanError(cause));
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="panel cross-venue-panel">
      <div className="panel-head">
        <div>
          <h2>Base multi-venue opportunity scanner</h2>
          <p>Uniswap V3 ↔ Aerodrome V2 · pinned block · read-only</p>
        </div>
        <span className="quote-readonly-tag">READ ONLY</span>
      </div>
      <div className="quote-fields">
        <label className="quote-field">
          <span>Borrowed WETH amount</span>
          <input value={amount} disabled={loading} onChange={event => { setAmount(event.target.value); setResult(null); setMetadataByAddress({}); setScannedBorrowedAmount(null); setSelectedCandidateId(""); setError(""); }} inputMode="decimal" />
        </label>
        <label className="quote-field">
          <span>Intermediate token addresses (comma-separated, max 4)</span>
          <input value={tokens} disabled={loading} onChange={event => { setTokens(event.target.value); setResult(null); setMetadataByAddress({}); setScannedBorrowedAmount(null); setSelectedCandidateId(""); setError(""); }} />
        </label>
        <label className="quote-field quote-field-wide">
          <span>Base read-only RPC URL</span>
          <input value={rpcUrl} disabled={loading} onChange={event => { setRpcUrl(event.target.value); setResult(null); setMetadataByAddress({}); setScannedBorrowedAmount(null); setSelectedCandidateId(""); setError(""); }} placeholder="Set VITE_BASE_READ_RPC_URL or paste a read-only endpoint" />
        </label>
      </div>
      <div className="quote-actions">
        <button className="btn btn-primary" onClick={scanRoutes} disabled={loading || !rpcUrl.trim()}>
          {loading ? "Scanning Base venues…" : "Scan cross-venue routes"}
        </button>
        <span>Checks both venue directions, two fee tiers, and stable/volatile Aerodrome pools.</span>
      </div>
      {!rpcUrl.trim() && <p className="quote-disclaimer" role="status">Setup required: configure <code>VITE_BASE_READ_RPC_URL</code> in the deployment environment, or paste a public read-only Base RPC endpoint above. Never paste a private key or signing secret. The endpoint is browser-visible.</p>}
      {error && <p className="quote-error" role="alert">{error}</p>}
      {result && (
        <div className="cross-venue-result" aria-live="polite">
          <div className="cross-venue-summary">
            <span><b>{result.candidates.length}</b> routes quoted</span>
            <span><b>{result.failures.length}</b> unavailable / failed</span>
            <span><b>{result.attemptedRoutes}</b> attempted</span>
            <span><b>{result.candidates.length + result.failures.length}</b> accounted for</span>
            <span>Route accounting <b>{routeAccountingComplete ? "complete" : "MISMATCH"}</b></span>
            <span>Base block <b>{result.blockNumber}</b></span>
            <span>Scan age <b>{scanAgeSeconds === null ? "unknown" : scanAgeSeconds + "s"}</b> {scanIsStale ? "· STALE — rescan" : scanIsUsable ? "· fresh snapshot" : "· INVALID SNAPSHOT"}</span>
          </div>
          {!routeAccountingComplete && (
            <div className="snapshot-warning snapshot-invalid" role="alert">
              <b>Route accounting mismatch</b>
              <p>Quoted routes plus unavailable attempts do not equal the scanner's attempted-route total. Do not evaluate or compare this snapshot.</p>
            </div>
          )}
          {snapshotQuality?.status === "invalid" && (
            <div className="snapshot-warning snapshot-invalid" role="alert">
              <b>Snapshot rejected by data-quality checks</b>
              <ul>{snapshotQuality.reasons.map((reason, index) => <li key={index}>{reason}</li>)}</ul>
            </div>
          )}
          {scanIsStale && (
            <div className="snapshot-warning snapshot-stale" role="status">
              <span>This quote snapshot is older than the 30-second display window. Rescan before evaluating or comparing routes.</span>
              <button type="button" className="btn btn-quiet" onClick={scanRoutes} disabled={loading || !rpcUrl.trim()}>Rescan now</button>
            </div>
          )}
          {snapshotQuality?.status === "invalid" ? null : result.candidates.length > 0 ? (
            <div className="cross-venue-candidates">
              {result.candidates.map((candidate, index) => (
                <div className={`cross-venue-candidate${selectedCandidateId === candidate.id ? " selected" : ""}`} key={candidate.id}>
                  <div className="cross-venue-candidate-title">
                    <b>#{index + 1} {candidate.firstVenue === "uniswap-v3" ? "Uniswap → Aerodrome" : "Aerodrome → Uniswap"}</b>
                    <span>{candidate.id.includes("stable") ? "Aerodrome stable" : "Aerodrome volatile"}</span>
                  </div>
                  <small>Intermediate: {metadataByAddress[candidate.intermediateToken.toLowerCase()]?.symbol ?? "Token metadata unavailable"} · {candidate.intermediateToken}</small>
                  <div className="cross-venue-candidate-return">
                    <strong>{formatEther(candidate.finalAmountOut)} WETH</strong>
                    <span>{candidate.grossReturnDelta >= 0n ? "+" : ""}{formatEther(candidate.grossReturnDelta)} WETH raw return delta</span>
                  </div>
                  <div className="cross-venue-leg-breakdown" aria-label="Quoted route legs">
                    {[candidate.firstLeg, candidate.secondLeg].map((leg, legIndex) => {
                      const presentation = describeBaseRouteLeg(leg);
                      return (
                        <div className="cross-venue-leg" key={`${candidate.id}-leg-${legIndex + 1}`}>
                          <div className="cross-venue-leg-head">
                            <b>Leg {legIndex + 1} · {presentation.venue}</b>
                            <span>{presentation.pool}</span>
                          </div>
                          <small>{formatBaseRouteTokenAmount(leg.amountIn, leg.tokenIn, metadataByAddress)} <span aria-hidden="true">→</span> {formatBaseRouteTokenAmount(leg.amountOut, leg.tokenOut, metadataByAddress)}</small>
                          <small className="cross-venue-leg-detail">{presentation.detail}</small>
                        </div>
                      );
                    })}
                  </div>
                  <button type="button" className="cross-venue-select" aria-pressed={selectedCandidateId === candidate.id} disabled={!scanIsUsable} onClick={() => setSelectedCandidateId(candidate.id)}>{!scanIsUsable ? "Rescan to enable evaluation" : selectedCandidateId === candidate.id ? "Selected for evaluation" : "Evaluate this route"}</button>
                </div>
              ))}
            </div>
          ) : <p className="quote-disclaimer">No complete routes were quoted. Check token addresses and pool availability.</p>}
          {result.failures.length > 0 && (
            <details className="cross-venue-failures">
              <summary>{result.failures.length} route attempts unavailable or failed · {failureCounts?.rpc ?? 0} provider · {failureCounts?.venue ?? 0} venue · {failureCounts?.snapshot ?? 0} snapshot · {failureCounts?.other ?? 0} other</summary>
              <p className="quote-disclaimer">Categories are best-effort hints based on provider error text, not definitive diagnoses. “Venue” means a quote or pool attempt was unavailable; it does not establish why liquidity or routing failed.</p>
              {result.failures.map(failure => (
                <p key={failure.id}><b>{failure.id}</b> <span className="cross-venue-failure-category">[{classifyBaseScanFailure(failure.reason)}]</span>: {failure.reason}</p>
              ))}
            </details>
          )}
          <small className="cross-venue-block">Pinned block {result.blockNumber} · {result.blockHash}</small>
        </div>
      )}
      {result && scanIsUsable && result.candidates.length > 0 && scannedBorrowedAmount !== null && selectedCandidateId && (
        <BaseCandidateEvaluationPanel
          candidate={result.candidates.find(candidate => candidate.id === selectedCandidateId) ?? result.candidates[0]}
          candidates={result.candidates}
          borrowedAmount={scannedBorrowedAmount}
          rpcUrl={rpcUrl}
        />
      )}
      <p className="quote-disclaimer">
        Candidates are initially ordered by raw WETH return delta only—not net profit. Select each route to run its own Aave premium, Chainlink price, and gas-ceiling estimate. Results still exclude route-specific execution impact,
        and atomic transaction simulation. Intermediate-token symbols and decimals are read at the same pinned block; unavailable metadata falls back to raw base units.
        No wallet is connected and no transaction is signed or broadcast.
      </p>
    </section>
  );
}
