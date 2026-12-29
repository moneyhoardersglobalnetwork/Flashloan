import { useEffect, useState } from "react";
import { readBaseAaveFlashLoanPremium, type BaseAaveFlashLoanPremium } from "../engine/baseAavePremium";

declare const __BASE_READ_RPC_URL__: string;

export default function BaseAavePremiumPanel() {
  const [rpcUrl, setRpcUrl] = useState(__BASE_READ_RPC_URL__ ?? "");
  const [snapshot, setSnapshot] = useState<BaseAaveFlashLoanPremium | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const snapshotAgeSeconds = snapshot ? Math.max(0, Math.floor(now / 1000 - snapshot.blockTimestamp)) : null;
  const snapshotIsStale = snapshotAgeSeconds !== null && snapshotAgeSeconds > 30;

  async function readPremium() {
    setError("");
    setSnapshot(null);
    setLoading(true);
    try {
      const result = await readBaseAaveFlashLoanPremium({ rpcUrl });
      setSnapshot(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to read the Base Aave premium");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="panel base-quote-panel">
      <div className="panel-head">
        <div>
          <h2>Base Aave V3 flash-loan premium</h2>
          <p>Official PoolAddressesProvider · active Pool · block-pinned read</p>
        </div>
        <span className="quote-readonly-tag">READ ONLY</span>
      </div>
      <div className="quote-fields">
        <label className="quote-field quote-field-wide">
          <span>Base read-only RPC URL</span>
          <input
            value={rpcUrl}
            disabled={loading}
            onChange={event => { setRpcUrl(event.target.value); setSnapshot(null); setError(""); }}
            placeholder="Set VITE_BASE_READ_RPC_URL or paste a read-only endpoint"
          />
        </label>
      </div>
      <div className="quote-actions">
        <button className="btn btn-primary" onClick={readPremium} disabled={loading || !rpcUrl.trim()}>
          {loading ? "Reading Aave premium…" : "Read current Aave premium"}
        </button>
        <span>Reads the active Base Aave Pool with eth_call only.</span>
      </div>
      {error && <p className="quote-error" role="alert">{error}</p>}
      {snapshot && (
        <div className="quote-result" aria-live="polite">
          <div className="quote-output">
            <small>CURRENT FLASH-LOAN PREMIUM</small>
            <strong>{(Number(snapshot.premiumBps) / 100).toFixed(4)}%</strong>
            <span>{snapshot.premiumBps.toString()} basis points · verify again before any estimate</span>
          </div>
          <div className="quote-metadata">
            <span><b>Snapshot age</b> {snapshotAgeSeconds}s {snapshotIsStale ? "· STALE — reread" : "· recent snapshot"}</span>
            <span><b>Pool</b> {snapshot.poolAddress}</span>
            <span><b>Block</b> {snapshot.blockNumber}</span>
            <span><b>Block time</b> {new Date(snapshot.blockTimestamp * 1000).toLocaleString()}</span>
            <span><b>Block hash</b> {snapshot.blockHash.slice(0, 18)}…</span>
            <span><b>AddressesProvider</b> {snapshot.addressesProviderAddress}</span>
          </div>
        </div>
      )}
      <p className="quote-disclaimer">
        This is a read-only snapshot of the active Pool's configured premium at the displayed block.
        Premium settings can change. This panel does not submit a flash loan, estimate execution gas,
        or establish that any strategy is profitable.
      </p>
    </section>
  );
}
