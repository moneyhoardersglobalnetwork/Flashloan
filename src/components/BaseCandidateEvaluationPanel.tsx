import { useEffect, useRef, useState } from "react";
import { formatUnits, parseEther, parseUnits, JsonRpcProvider } from "ethers";
import { readBaseChainlinkFeedMetadata, type BaseChainlinkFeedMetadata } from "../engine/baseChainlinkPrice";
import {
  evaluateBaseCrossVenueCandidateWithProtocolData,
  type BaseProtocolDataEvaluation,
} from "../engine/baseCrossVenueMarketData";
import type { BaseCrossVenueCandidate } from "../engine/baseCrossVenueScanner";
import { evaluateBaseCrossVenueCandidateBatch, type BaseCandidateBatchEvaluation } from "../engine/baseCrossVenueBatchEvaluation";

interface Props {
  candidate: BaseCrossVenueCandidate;
  borrowedAmount: bigint;
  rpcUrl: string;
  candidates?: BaseCrossVenueCandidate[];
}

function requiredPositiveInteger(value: string, label: string): number {
  if (!/^\d+$/.test(value.trim())) throw new Error(`${label} must be a whole number`);
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) throw new Error(`${label} must be a positive safe integer`);
  return parsed;
}

function requiredDecimal(value: string, label: string, allowZero = false): string {
  const normalized = value.trim();
  if (!/^\d+(?:\.\d+)?$/.test(normalized)) {
    throw new Error(`${label} must be a plain non-negative decimal`);
  }
  if (!allowZero && /^0+(?:\.0+)?$/.test(normalized)) {
    throw new Error(`${label} must be greater than zero`);
  }
  return normalized;
}

export default function BaseCandidateEvaluationPanel({ candidate, borrowedAmount, rpcUrl, candidates = [candidate] }: Props) {
  const [nativeFeed, setNativeFeed] = useState("");
  const [profitFeed, setProfitFeed] = useState("");
  const [nativeHeartbeat, setNativeHeartbeat] = useState("");
  const [profitHeartbeat, setProfitHeartbeat] = useState("");
  const [gasUnits, setGasUnits] = useState("");
  const [maxFeeGwei, setMaxFeeGwei] = useState("");
  const [minimumOutput, setMinimumOutput] = useState("");
  const [minimumNetUsd, setMinimumNetUsd] = useState("0");
  const [maxQuoteAge, setMaxQuoteAge] = useState("3");
  const [result, setResult] = useState<BaseProtocolDataEvaluation | null>(null);
  const [batchResult, setBatchResult] = useState<BaseCandidateBatchEvaluation | null>(null);
  const [feedMetadata, setFeedMetadata] = useState<{ native: BaseChainlinkFeedMetadata; profit: BaseChainlinkFeedMetadata } | null>(null);
  const [inspectingFeeds, setInspectingFeeds] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const evaluationVersion = useRef(0);
  const batchVersion = useRef(0);

  useEffect(() => {
    evaluationVersion.current += 1;
    setResult(null);
    setFeedMetadata(null);
    setError("");
  }, [candidate.id, candidate.blockHash]);

  async function inspectFeeds() {
    setError("");
    setFeedMetadata(null);
    setInspectingFeeds(true);
    try {
      if (!rpcUrl.trim()) throw new Error("A read-only Base RPC URL is required");
      if (!nativeFeed.trim() || !profitFeed.trim()) throw new Error("Enter both feed addresses before inspecting metadata");
      const [native, profit] = await Promise.all([
        readBaseChainlinkFeedMetadata({ rpcUrl, feedAddress: nativeFeed.trim(), blockNumber: candidate.blockNumber }),
        readBaseChainlinkFeedMetadata({ rpcUrl, feedAddress: profitFeed.trim(), blockNumber: candidate.blockNumber }),
      ]);
      if (native.blockHash.toLowerCase() !== candidate.blockHash.toLowerCase() ||
          profit.blockHash.toLowerCase() !== candidate.blockHash.toLowerCase()) {
        throw new Error("Feed metadata does not match the candidate quote block; rescan and inspect again");
      }
      setFeedMetadata({ native, profit });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to inspect Chainlink feed metadata");
    } finally {
      setInspectingFeeds(false);
    }
  }

  async function evaluate() {
    const version = evaluationVersion.current;
    setError("");
    setResult(null);
    setLoading(true);
    let provider: JsonRpcProvider | undefined;
    try {
      if (!rpcUrl.trim()) throw new Error("A read-only Base RPC URL is required");
      const nativeMaxAge = requiredPositiveInteger(nativeHeartbeat, "Native feed heartbeat");
      const profitMaxAge = requiredPositiveInteger(profitHeartbeat, "Profit-token feed heartbeat");
      const gasLimit = BigInt(requiredPositiveInteger(gasUnits, "Conservative gas units"));
      const feeCeiling = parseUnits(requiredDecimal(maxFeeGwei, "Maximum fee"), 9);
      const minOutput = parseEther(requiredDecimal(minimumOutput, "Minimum final output"));
      const minNetUsdE8 = parseUnits(requiredDecimal(minimumNetUsd, "Minimum net USD threshold", true), 8);
      const quoteAgeBlocks = Number(maxQuoteAge);
      if (!Number.isSafeInteger(quoteAgeBlocks) || quoteAgeBlocks < 0) {
        throw new Error("Maximum quote age must be a non-negative whole number of blocks");
      }
      if (feeCeiling <= 0n) throw new Error("Maximum fee must be greater than zero");
      if (minOutput <= 0n) throw new Error("Minimum final output must be greater than zero");
      if (minNetUsdE8 < 0n) throw new Error("Minimum net USD threshold cannot be negative");

      provider = new JsonRpcProvider(rpcUrl);
      const network = await provider.getNetwork();
      if (network.chainId !== 8453n) throw new Error(`Expected Base chain ID 8453, received ${network.chainId}`);
      const currentBlockNumber = await provider.getBlockNumber();
      const evaluated = await evaluateBaseCrossVenueCandidateWithProtocolData({
        rpcUrl,
        candidate,
        borrowedToken: "0x4200000000000000000000000000000000000006",
        borrowedAmount,
        currentBlockNumber,
        maxQuoteAgeBlocks: quoteAgeBlocks,
        minimumOutput: minOutput,
        gasUnits: gasLimit,
        maxFeePerGasWei: feeCeiling,
        profitTokenDecimals: 18,
        minimumNetProfitUsdE8: minNetUsdE8,
        nativeUsdFeedAddress: nativeFeed.trim(),
        profitTokenUsdFeedAddress: profitFeed.trim(),
        nativeUsdMaxAgeSeconds: nativeMaxAge,
        profitTokenUsdMaxAgeSeconds: profitMaxAge,
      });

      // Re-check the pinned hash and current height after every protocol read.
      // This prevents a slow evaluation from displaying a stale quote as eligible.
      const [confirmedQuoteBlock, finalCurrentBlock] = await Promise.all([
        provider.getBlock(candidate.blockNumber),
        provider.getBlockNumber(),
      ]);
      if (!confirmedQuoteBlock?.hash ||
          confirmedQuoteBlock.hash.toLowerCase() !== candidate.blockHash.toLowerCase()) {
        throw new Error("Candidate quote block changed during evaluation; discard this result and rescan");
      }
      const finalQuoteAge = finalCurrentBlock - candidate.blockNumber;
      const quoteStillFresh = finalQuoteAge >= 0 && finalQuoteAge <= quoteAgeBlocks;
      if (!quoteStillFresh) {
        const reasons = [...evaluated.evaluation.reasons, "Quote became stale while protocol data was being read; rescan before relying on this estimate"];
        evaluated.evaluation = {
          ...evaluated.evaluation,
          eligible: false,
          reasons,
          profitability: {
            ...evaluated.evaluation.profitability,
            quoteFresh: false,
            eligible: false,
          },
        };
      }
      if (version === evaluationVersion.current) setResult(evaluated);
    } catch (cause) {
      if (version === evaluationVersion.current) setError(cause instanceof Error ? cause.message : "Unable to evaluate this Base route");
    } finally {
      if (provider) {
        try {
          await provider.destroy();
        } catch {
          // Cleanup failure must not mask the evaluation result or strand the loading state.
        }
      }
      // Route selection invalidates the displayed single-route result, but the
      // in-flight request still owns the shared loading flag until it settles.
      setLoading(false);
    }
  }

  async function evaluateAllCandidates() {
    const version = batchVersion.current;
    setError("");
    setBatchResult(null);
    setLoading(true);
    let provider: JsonRpcProvider | undefined;
    try {
      if (candidates.length < 1 || candidates.length > 32) throw new Error("Batch evaluation requires between one and 32 scanned candidates");
      if (!rpcUrl.trim()) throw new Error("A read-only Base RPC URL is required");
      const nativeMaxAge = requiredPositiveInteger(nativeHeartbeat, "Native feed heartbeat");
      const profitMaxAge = requiredPositiveInteger(profitHeartbeat, "Profit-token feed heartbeat");
      const gasLimit = BigInt(requiredPositiveInteger(gasUnits, "Conservative gas units"));
      const feeCeiling = parseUnits(requiredDecimal(maxFeeGwei, "Maximum fee"), 9);
      const minOutput = parseEther(requiredDecimal(minimumOutput, "Minimum final output"));
      const minNetUsdE8 = parseUnits(requiredDecimal(minimumNetUsd, "Minimum net USD threshold", true), 8);
      const quoteAgeBlocks = Number(maxQuoteAge);
      if (!Number.isSafeInteger(quoteAgeBlocks) || quoteAgeBlocks < 0) throw new Error("Maximum quote age must be a non-negative whole number of blocks");
      if (feeCeiling <= 0n) throw new Error("Maximum fee must be greater than zero");
      if (minOutput <= 0n) throw new Error("Minimum final output must be greater than zero");
      if (minNetUsdE8 < 0n) throw new Error("Minimum net USD threshold cannot be negative");

      provider = new JsonRpcProvider(rpcUrl);
      const network = await provider.getNetwork();
      if (network.chainId !== 8453n) throw new Error("Expected Base chain ID 8453, received " + network.chainId);
      const currentBlockNumber = await provider.getBlockNumber();
      const evaluatedBatch = await evaluateBaseCrossVenueCandidateBatch({
        rpcUrl, candidates, borrowedToken: "0x4200000000000000000000000000000000000006",
        borrowedAmount, currentBlockNumber, maxQuoteAgeBlocks: quoteAgeBlocks,
        minimumOutput: minOutput, gasUnits: gasLimit, maxFeePerGasWei: feeCeiling,
        profitTokenDecimals: 18, minimumNetProfitUsdE8: minNetUsdE8,
        nativeUsdFeedAddress: nativeFeed.trim(), profitTokenUsdFeedAddress: profitFeed.trim(),
        nativeUsdMaxAgeSeconds: nativeMaxAge, profitTokenUsdMaxAgeSeconds: profitMaxAge,
        concurrency: 2,
      });
      const [confirmedQuoteBlock, finalCurrentBlock] = await Promise.all([
        provider.getBlock(evaluatedBatch.blockNumber), provider.getBlockNumber(),
      ]);
      if (!confirmedQuoteBlock?.hash || confirmedQuoteBlock.hash.toLowerCase() !== evaluatedBatch.blockHash.toLowerCase()) {
        throw new Error("Candidate quote block changed during batch evaluation; discard these results and rescan");
      }
      const finalQuoteAge = finalCurrentBlock - evaluatedBatch.blockNumber;
      const quoteStillFresh = finalQuoteAge >= 0 && finalQuoteAge <= quoteAgeBlocks;
      const safeBatch = quoteStillFresh ? evaluatedBatch : {
        ...evaluatedBatch,
        ranked: evaluatedBatch.ranked.map(item => item.status === "failed" ? item : ({
          ...item,
          result: {
            ...item.result,
            evaluation: {
              ...item.result.evaluation,
              eligible: false,
              reasons: [...item.result.evaluation.reasons, "Quote became stale during batch evaluation; rescan before relying on this estimate"],
              profitability: { ...item.result.evaluation.profitability, quoteFresh: false, eligible: false },
            },
          },
        })),
      };
      if (version === batchVersion.current) setBatchResult(safeBatch);
    } catch (cause) {
      if (version === batchVersion.current) setError(cause instanceof Error ? cause.message : "Unable to rank Base route candidates");
    } finally {
      if (provider) {
        try { await provider.destroy(); } catch { /* Do not mask evaluation results during cleanup. */ }
      }
      // Batch evaluation is the only operation that can start while this
      // component is mounted; always release the shared loading state on settle.
      setLoading(false);
    }
  }

  return (
    <div className="panel candidate-evaluation">
      <div className="panel-head">
        <div>
          <h3>Conservative net-profit estimate</h3>
          <p>Selected route · Aave premium + Chainlink + gas ceiling</p>
        </div>
        <span className="quote-readonly-tag">READ ONLY</span>
      </div>
      <div className="quote-fields">
        <label className="quote-field quote-field-wide">
          <span>Base ETH/USD feed address (native gas valuation)</span>
          <input value={nativeFeed} disabled={loading} onChange={event => { setNativeFeed(event.target.value); setFeedMetadata(null); setResult(null); setBatchResult(null); setError(""); }} placeholder="Enter feed address and verify its asset pair" spellCheck={false}/>
        </label>
        <label className="quote-field quote-field-wide">
          <span>Profit-token USD feed address (must price WETH)</span>
          <input value={profitFeed} disabled={loading} onChange={event => { setProfitFeed(event.target.value); setFeedMetadata(null); setResult(null); setBatchResult(null); setError(""); }} placeholder="Enter verified official feed address" spellCheck={false}/>
        </label>
        <label className="quote-field">
          <span>Native gas-token feed max age (seconds)</span>
          <input value={nativeHeartbeat} disabled={loading} onChange={event => { setNativeHeartbeat(event.target.value); setResult(null); setBatchResult(null); setError(""); }} inputMode="numeric" placeholder="Required"/>
        </label>
        <label className="quote-field">
          <span>Profit-token feed max age (seconds)</span>
          <input value={profitHeartbeat} disabled={loading} onChange={event => { setProfitHeartbeat(event.target.value); setResult(null); setBatchResult(null); setError(""); }} inputMode="numeric" placeholder="Required"/>
        </label>
        <label className="quote-field">
          <span>Conservative gas-unit ceiling per route</span>
          <input value={gasUnits} disabled={loading} onChange={event => { setGasUnits(event.target.value); setResult(null); setBatchResult(null); setError(""); }} inputMode="numeric" placeholder="Required"/>
        </label>
        <label className="quote-field">
          <span>Maximum fee (gwei)</span>
          <input value={maxFeeGwei} disabled={loading} onChange={event => { setMaxFeeGwei(event.target.value); setResult(null); setBatchResult(null); setError(""); }} inputMode="decimal" placeholder="Required"/>
        </label>
        <label className="quote-field">
          <span>Minimum final return (WETH)</span>
          <input value={minimumOutput} disabled={loading} onChange={event => { setMinimumOutput(event.target.value); setResult(null); setBatchResult(null); setError(""); }} inputMode="decimal" placeholder="Required"/>
        </label>
        <label className="quote-field">
          <span>Minimum estimated net profit (USD)</span>
          <input value={minimumNetUsd} disabled={loading} onChange={event => { setMinimumNetUsd(event.target.value); setResult(null); setBatchResult(null); setError(""); }} inputMode="decimal"/>
        </label>
        <label className="quote-field">
          <span>Maximum quote age (blocks)</span>
          <input value={maxQuoteAge} disabled={loading} onChange={event => { setMaxQuoteAge(event.target.value); setResult(null); setBatchResult(null); setError(""); }} inputMode="numeric"/>
        </label>
      </div>
      <div className="quote-actions">
        <button className="btn btn-secondary" type="button" onClick={inspectFeeds} disabled={loading || inspectingFeeds || !rpcUrl.trim()}>
          {inspectingFeeds ? "Reading pinned feed metadata…" : "Inspect both feed descriptions"}
        </button>
        <span>Reads on-chain description and decimals at the candidate block before evaluation.</span>
      </div>
      {feedMetadata && (
        <div className="quote-metadata" aria-live="polite">
          <span><b>Native feed metadata</b> {feedMetadata.native.description} · {feedMetadata.native.decimals} decimals</span>
          <span><b>Profit-token feed metadata</b> {feedMetadata.profit.description} · {feedMetadata.profit.decimals} decimals</span>
          <span><b>Metadata block</b> {feedMetadata.native.blockNumber} · {feedMetadata.native.blockHash.slice(0, 18)}…</span>
          <p className="quote-disclaimer">Descriptions are on-chain labels, not proof of asset identity. Independently match each address and description to the official Chainlink Base feed directory before trusting an estimate.</p>
        </div>
      )}
      <p className="quote-disclaimer">
        The profit-token feed must price the asset being valued (WETH for this evaluator). If ETH/USD is entered as a proxy for WETH/USD, the estimate assumes WETH maintains 1:1 parity with ETH; it does not independently value WETH or account for a WETH depeg. Feed addresses and heartbeat limits are operator-supplied assumptions and must be checked against the official Base feed directory.
      </p>
      <div className="quote-actions">
        <button className="btn btn-primary" onClick={evaluate} disabled={loading || !rpcUrl.trim()}>
          {loading ? "Evaluating pinned snapshots…" : "Evaluate route costs and net return"}
        </button>
        <span>All routes use the same assumptions and pinned block; batch reads are capped at two concurrent routes.</span>
      </div>
      <div className="quote-actions">
        <button className="btn btn-secondary" type="button" onClick={evaluateAllCandidates} disabled={loading || !rpcUrl.trim() || candidates.length < 2}>
          {loading ? "Evaluating pinned snapshots…" : "Evaluate and rank all " + candidates.length + " routes"}
        </button>
      </div>
      {error && <p className="quote-error" role="alert">{error}</p>}
      {batchResult && (
        <div className="quote-result batch-ranking" aria-live="polite">
          <div className="quote-metadata">
            <span><b>Routes evaluated</b> {batchResult.evaluatedCount}</span>
            <span><b>Read failures</b> {batchResult.failedCount}</span>
            <span><b>Shared Base block</b> {batchResult.blockNumber} · {batchResult.blockHash.slice(0, 18)}…</span>
          </div>
          <h4>Estimated net-profit ranking</h4>
          {batchResult.ranked.map((item, index) => (
            <div className="batch-ranking-row" key={item.candidate.id}>
              <div className="batch-ranking-route">
                <b>#{index + 1} {item.candidate.firstVenue === "uniswap-v3" ? "Uniswap → Aerodrome" : "Aerodrome → Uniswap"}</b>
                <small>
                  Intermediate {item.candidate.intermediateToken.slice(0, 6)}…{item.candidate.intermediateToken.slice(-4)} ·
                  Uniswap fee {"fee" in item.candidate.firstLeg ? (item.candidate.firstLeg.fee / 10000).toFixed(2) : ("fee" in item.candidate.secondLeg ? (item.candidate.secondLeg.fee / 10000).toFixed(2) : "n/a")}% ·
                  Aerodrome {"stable" in item.candidate.firstLeg ? (item.candidate.firstLeg.stable ? "stable" : "volatile") : ("stable" in item.candidate.secondLeg ? (item.candidate.secondLeg.stable ? "stable" : "volatile") : "pool")}
                </small>
              </div>
              {item.status === "failed" ? (
                <span className="quote-error">Read failed: {item.reason}</span>
              ) : (
                <>
                  <span>
                    {item.result.evaluation.eligible ? "Eligible estimate" : "Not eligible"} ·
                    ${formatUnits(item.result.evaluation.profitability.netProfitUsdE8, 8)} net USD ·
                    {formatUnits(item.candidate.finalAmountOut, 18)} WETH out
                  </span>
                  <small className="batch-ranking-detail">Base sequencer: up; one-hour recovery grace period cleared at the shared quote block.</small>
                  <small className="batch-ranking-detail">
                    Aave premium: {item.result.aave.premiumBps.toString()} bps
                    ({formatUnits(item.result.premiumAmount, 18)} WETH) ·
                    Repayment: {formatUnits(item.result.repaymentAmount, 18)} WETH ·
                    Estimated L2 gas: ${formatUnits(item.result.evaluation.profitability.estimatedGasCostUsdE8, 8)}
                  </small>
                  {item.result.evaluation.reasons.length > 0 && (
                    <small className="batch-ranking-reasons">
                      Checks: {item.result.evaluation.reasons.join("; ")}
                    </small>
                  )}
                </>
              )}
            </div>
          ))}
          <p className="quote-disclaimer">Eligible estimates rank first, then by estimated net USD. Failed route reads are isolated and shown last. The gas figure covers the supplied L2 gas-unit and max-fee ceiling only; Base L1 data fees and route-specific execution costs are excluded. This remains an off-chain estimate.</p>
        </div>
      )}
      {result && (
        <div className="quote-result" aria-live="polite">
          <div className="quote-output">
            <small>ESTIMATED NET PROFIT (USD)</small>
            <strong>{formatUnits(result.evaluation.profitability.netProfitUsdE8, 8)}</strong>
            <span>{result.evaluation.eligible ? "Clears configured estimate gates" : "Does not clear all configured estimate gates"}</span>
          </div>
          <div className="quote-metadata">
            <span><b>Aave premium</b> {result.aave.premiumBps.toString()} bps ({(Number(result.aave.premiumBps) / 100).toFixed(4)}%)</span>
            <span><b>Premium amount</b> {formatUnits(result.premiumAmount, 18)} WETH</span>
            <span><b>Full repayment</b> {formatUnits(result.repaymentAmount, 18)} WETH</span>
            <span><b>Gross profit</b> {formatUnits(result.evaluation.profitability.grossProfitToken, 18)} WETH</span>
            <span><b>Estimated L2 gas cost</b> ${formatUnits(result.evaluation.profitability.estimatedGasCostUsdE8, 8)}</span>
            <span><b>Quote block</b> {candidate.blockNumber} · {candidate.blockHash.slice(0, 18)}…</span>
            <span><b>Current block</b> rechecked after all protocol reads</span>
          <span><b>Base sequencer</b> up; one-hour recovery grace period cleared at quote block</span>
          </div>
          {result.evaluation.reasons.length > 0 && (
            <div className="quote-disclaimer">
              <b>Gate results</b>
              {result.evaluation.reasons.map(reason => <p key={reason}>• {reason}</p>)}
            </div>
          )}
        </div>
      )}
      <p className="quote-disclaimer">
        Estimate only—not transaction simulation, execution authorization, or a profit guarantee. The gas-unit input is a shared conservative ceiling for each route;
        verify that the profit-token feed matches WETH (or explicitly accept the ETH/USD parity proxy) and verify both feed heartbeats against official Chainlink documentation. The gas estimate excludes Base L1 data fees and route-specific execution costs. This screen does not sign or broadcast.
      </p>
    </div>
  );
}
