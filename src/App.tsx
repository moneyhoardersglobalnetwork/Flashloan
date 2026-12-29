import { useState } from "react";
import { Activity, ArrowDownUp, ArrowLeftRight, CheckCircle2, CircleAlert, ExternalLink, Gauge, LockKeyhole, RefreshCw, ShieldCheck, Zap } from "lucide-react";
import {
  ETHEREUM_ADDRESSES,
  ETHEREUM_RPC_FALLBACK,
  formatUsdc,
  formatWeth,
  scanEthereumV2V3Routes,
  type EthereumScanResult,
} from "./engine/ethereumResearch";

declare const __ETHEREUM_READ_RPC_URL__: string;

const configuredRpc = typeof __ETHEREUM_READ_RPC_URL__ === "string" && __ETHEREUM_READ_RPC_URL__.trim()
  ? __ETHEREUM_READ_RPC_URL__
  : ETHEREUM_RPC_FALLBACK;

export default function App() {
  const [rpcUrl, setRpcUrl] = useState(configuredRpc);
  const [amountWeth, setAmountWeth] = useState("0.10");
  const [gasUnits, setGasUnits] = useState("650000");
  const [result, setResult] = useState<EthereumScanResult | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [lastScanned, setLastScanned] = useState("");

  async function scan() {
    setError("");
    setResult(null);
    setLoading(true);
    try {
      const next = await scanEthereumV2V3Routes({ rpcUrl, amountWeth, gasUnits });
      setResult(next);
      setLastScanned(new Date().toLocaleTimeString());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Ethereum scan failed");
    } finally {
      setLoading(false);
    }
  }

  const best = result?.candidates[0];

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="FlashLoan home">
          <span className="brand-mark"><Zap size={20} fill="currentColor" /></span>
          <span className="brand-name">flash<span>loan</span><small>ARBITRAGE RESEARCH</small></span>
        </a>
        <div className="topbar-right">
          <span className="network-pill"><span className="network-dot" /> Ethereum Mainnet</span>
          <span className="readonly-pill"><LockKeyhole size={13} /> Read only</span>
        </div>
      </header>

      <main id="top" className="content">
        <section className="hero">
          <div>
            <div className="eyebrow"><span /> SINGLE-NETWORK RESEARCH CONSOLE</div>
            <h1>Ethereum arbitrage, <em>made clearer.</em></h1>
            <p>Compare cross-venue WETH routes using one pinned Ethereum block, Aave V3 flash-loan costs and a conservative gas ceiling.</p>
          </div>
          <div className="hero-stamp"><span className="stamp-icon"><ShieldCheck size={19} /></span><span><b>Ethereum only</b><small>Chain ID 1 · Base development ended</small></span></div>
        </section>

        <section className="notice">
          <ShieldCheck size={18} />
          <div><b>Read-only research beta</b><span>No wallet connection, signing, approvals or transaction broadcasting. Quotes are indicative; the scanner does not simulate a complete atomic transaction or guarantee profit.</span></div>
        </section>

        <section className="summary-grid" aria-label="Application scope">
          <article className="summary-card">
            <span className="summary-icon violet"><Activity size={18} /></span>
            <div><small>NETWORK</small><strong>Ethereum</strong><span>Chain ID 1</span></div>
          </article>
          <article className="summary-card">
            <span className="summary-icon blue"><ArrowLeftRight size={18} /></span>
            <div><small>VENUE COVERAGE</small><strong>Uniswap V2 + V3</strong><span>Initial cross-venue pair</span></div>
          </article>
          <article className="summary-card">
            <span className="summary-icon green"><Zap size={18} /></span>
            <div><small>FLASH LIQUIDITY</small><strong>Aave V3</strong><span>Premium read at scan block</span></div>
          </article>
          <article className="summary-card">
            <span className="summary-icon amber"><LockKeyhole size={18} /></span>
            <div><small>EXECUTION</small><strong>Disabled</strong><span>Research only</span></div>
          </article>
        </section>

        <section className="panel scanner-panel">
          <div className="section-heading">
            <div><div className="section-kicker">OPPORTUNITY FINDER</div><h2>Cross-DEX route scanner</h2><p>WETH → USDC → WETH · Uniswap V2 versus Uniswap V3</p></div>
            <span className="live-label"><span /> PINNED-BLOCK QUOTES</span>
          </div>

          <div className="form-grid">
            <label className="field field-wide"><span>Ethereum read-only RPC URL</span><input value={rpcUrl} onChange={event => setRpcUrl(event.target.value)} disabled={loading} spellCheck={false} /><small>Browser-visible endpoint. Use a public read-only URL only; never enter a private key or signing secret.</small></label>
            <label className="field"><span>Borrowed amount (WETH)</span><input value={amountWeth} onChange={event => setAmountWeth(event.target.value)} disabled={loading} inputMode="decimal" /></label>
            <label className="field"><span>Gas units ceiling</span><input value={gasUnits} onChange={event => setGasUnits(event.target.value)} disabled={loading} inputMode="numeric" /><small>Operator assumption, not an execution measurement.</small></label>
          </div>
          <div className="scan-actions">
            <button className="primary-button" onClick={scan} disabled={loading || !rpcUrl.trim()}>
              {loading ? <><RefreshCw className="spin" size={16} /> Scanning Ethereum…</> : <><Activity size={16} /> Scan cross-DEX routes</>}
            </button>
            <span>Read-only eth_call · same-block quotes · no transaction created</span>
          </div>
          {error && <div className="error-message" role="alert"><CircleAlert size={17} /><span>{error}</span></div>}

          {result && (
            <div className="results" aria-live="polite">
              <div className="result-summary">
                <div><small>BEST ESTIMATED NET ROUTE</small><strong className={best && best.estimatedNet > 0n ? "positive" : "neutral"}>{best ? `${best.estimatedNet > 0n ? "+" : ""}${formatWeth(best.estimatedNet)} WETH` : "No complete routes"}</strong><span>{best ? best.id : "No complete V2/V3 quote paths at this block"}</span></div>
                <div className="snapshot-meta"><span><b>Block</b> {result.snapshot.blockNumber.toLocaleString()}</span><span><b>Aave premium</b> {(Number(result.snapshot.aavePremiumBps) / 100).toFixed(3)}%</span><span><b>Max fee</b> {(Number(result.snapshot.maxFeePerGas) / 1e9).toFixed(3)} gwei</span><span><b>Scan time</b> {lastScanned}</span></div>
              </div>

              {result.candidates.length > 0 ? (
                <div className="table-wrap"><table><thead><tr><th>ROUTE</th><th>INTERMEDIATE USDC</th><th>GROSS DELTA</th><th>AAVE PREMIUM</th><th>GAS CEILING</th><th>EST. NET</th></tr></thead><tbody>
                  {result.candidates.map(candidate => <tr key={candidate.id}>
                    <td><b>{candidate.id}</b><small>{candidate.buyVenue} buy · {candidate.sellVenue} sell</small></td>
                    <td>{formatUsdc(candidate.intermediateAmount)}</td>
                    <td className={candidate.grossDelta > 0n ? "positive" : "neutral"}>{candidate.grossDelta > 0n ? "+" : ""}{formatWeth(candidate.grossDelta)}</td>
                    <td>{formatWeth(candidate.flashLoanPremium)}</td>
                    <td>{formatWeth(candidate.gasCost)}</td>
                    <td className={candidate.estimatedNet > 0n ? "positive" : "negative"}><b>{candidate.estimatedNet > 0n ? "+" : ""}{formatWeth(candidate.estimatedNet)}</b></td>
                  </tr>)}
                </tbody></table></div>
              ) : <div className="empty-state"><Gauge size={22} /><b>No complete routes quoted</b><span>At least one pool may be unavailable for this amount or fee tier. No opportunity is inferred from missing data.</span></div>}
              {result.unavailable.length > 0 && <details className="unavailable"><summary>{result.unavailable.length} quote attempts unavailable</summary>{result.unavailable.map(item => <p key={item}>{item}</p>)}</details>}
              <div className="snapshot-footer"><span>Block hash {result.snapshot.blockHash.slice(0, 18)}…</span><span>Aave Pool {result.snapshot.aavePool.slice(0, 10)}…</span><span>Gas units assumed: {result.gasUnits.toLocaleString()}</span></div>
            </div>
          )}
        </section>

        <section className="bottom-grid">
          <article className="panel compact-panel">
            <div className="section-kicker">CURRENT SCOPE</div><h2>One chain. Better route coverage.</h2>
            <p>Ethereum mainnet is the sole supported network for this application. Base development is finished and Base is no longer an active target.</p>
            <div className="scope-list"><span><CheckCircle2 size={15} /> Ethereum mainnet RPC validation</span><span><CheckCircle2 size={15} /> Aave V3 premium snapshot</span><span><CheckCircle2 size={15} /> Uniswap V2 / V3 read-only quotes</span><span><CircleAlert size={15} /> V4, Curve, Balancer and additional venues require separate adapters and tests</span></div>
          </article>
          <article className="panel compact-panel">
            <div className="section-kicker">COST & RISK MODEL</div><h2>Net estimate, not a promise.</h2>
            <p>Displayed net WETH subtracts the current Aave premium and the supplied gas-unit ceiling multiplied by the RPC fee estimate.</p>
            <div className="risk-note"><LockKeyhole size={16} /><span>DEX fees and price impact are reflected in venue quotes. This estimate excludes private order flow, MEV, failed-transaction costs, gas variance and full transaction simulation. WETH is treated as 1:1 with ETH for gas-cost denomination.</span></div>
          </article>
        </section>

        <footer className="footer"><span>FLASHLOAN <b>ETHEREUM MAINNET</b></span><span>Public read-only research beta</span><a href="https://github.com/moneyhoardersglobalnetwork/Flashloan/issues" target="_blank" rel="noreferrer">Support / report an issue <ExternalLink size={12} /></a></footer>
        <p className="address-note">Core references: Aave V3 PoolAddressesProvider {ETHEREUM_ADDRESSES.aavePoolAddressesProvider} · WETH {ETHEREUM_ADDRESSES.weth} · USDC {ETHEREUM_ADDRESSES.usdc}</p>
      </main>
    </div>
  );
}
