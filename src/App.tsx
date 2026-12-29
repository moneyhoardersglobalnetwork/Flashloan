import { useEffect, useMemo, useState } from "react";
import {
  AbiCoder, BrowserProvider, Contract, formatEther, keccak256, parseUnits, toUtf8Bytes,
} from "ethers";
import {
  Activity, ArrowDownRight, ArrowLeftRight, ArrowUpRight, CheckCircle2, CircleAlert,
  Clock3, ExternalLink, Gauge, Layers3, LockKeyhole, Network, Radio, RefreshCw, ShieldCheck,
  Sparkles, TrendingUp, Wallet, Zap,
} from "lucide-react";
import {
  ETHEREUM_ADDRESSES, ETHEREUM_RPC_FALLBACK, formatAsset, formatUsdc, formatWeth,
  scanEthereumRoutes, summarizeEthereumError,
  type BorrowAsset, type EthereumRouteCandidate, type EthereumScanResult,
} from "./engine/ethereumResearch";
import { fetchEthereumMarket, type MarketSnapshot } from "./engine/marketData";
import { canExecuteOnChain, FORK_EXECUTION_CHAIN_ID, MAINNET_CHAIN_ID } from "./engine/executionPolicy";

declare const __ETHEREUM_READ_RPC_URL__: string;
declare const __ETHEREUM_FLASH_ENGINE_ADDRESS__: string;

interface Eip1193Provider {
  request(args: { method: string; params?: unknown[] | object }): Promise<unknown>;
  on?(event: string, listener: (...args: unknown[]) => void): void;
  removeListener?(event: string, listener: (...args: unknown[]) => void): void;
}
declare global { interface Window { ethereum?: Eip1193Provider } }

const configuredRpc = typeof __ETHEREUM_READ_RPC_URL__ === "string" && __ETHEREUM_READ_RPC_URL__.trim()
  ? __ETHEREUM_READ_RPC_URL__ : ETHEREUM_RPC_FALLBACK;
const engineAddress = typeof __ETHEREUM_FLASH_ENGINE_ADDRESS__ === "string"
  ? __ETHEREUM_FLASH_ENGINE_ADDRESS__ : "";
const STRATEGY_ID = keccak256(toUtf8Bytes("ethereum-uniswap-v3-round-trip-v1"));
const ENGINE_ABI = [
  "function startFlashLoan(address asset,uint256 amount,bytes32 strategyId,bytes params,uint256 minProfit,uint256 maxPremium,uint256 deadline) external",
];

const VENUES = [
  { name: "Uniswap V4", tag: "HOOK-POWERED LIQUIDITY", state: "LIVE QUOTES", color: "violet", href: "https://developers.uniswap.org/docs/protocols/v4/deployments", detail: "Direct Quoter on the official ETH/USDC volatile-hook pool. Uses a 1:1 WETH/ETH quote proxy.", tvl: "ETH/USDC hook pool" },
  { name: "Uniswap V3", tag: "CONCENTRATED LIQUIDITY", state: "LIVE QUOTES", color: "blue", href: "https://developers.uniswap.org/docs/protocols/v3/deployments/v3-ethereum-deployments", detail: "Direct QuoterV2 calls across 4 fee tiers.", tvl: "Direct on-chain" },
  { name: "Uniswap V2", tag: "CONSTANT PRODUCT", state: "LIVE QUOTES", color: "pink", href: "https://developers.uniswap.org/docs/protocols/v2/deployments", detail: "Router02 getAmountsOut route quotes.", tvl: "Direct on-chain" },
  { name: "PancakeSwap V3", tag: "CONCENTRATED LIQUIDITY", state: "LIVE QUOTES", color: "gold", href: "https://developer.pancakeswap.finance/contracts/v3/addresses", detail: "Ethereum QuoterV2 and fee-tier quotes.", tvl: "Direct on-chain" },
  { name: "Curve", tag: "STABLE / CORRELATED", state: "POOL DISCOVERY", color: "cyan", href: "https://docs.curve.finance/developer/deployments/", detail: "Pool-specific exchange math and routing adapter pending.", tvl: "Registry scan pending" },
  { name: "Balancer", tag: "WEIGHTED / STABLE", state: "POOL DISCOVERY", color: "green", href: "https://docs.balancer.fi/", detail: "Vault and pool-ID discovery; weighted/stable quote math pending.", tvl: "Vault scan pending" },
];

function shortAddress(value: string) { return value ? `${value.slice(0, 6)}…${value.slice(-4)}` : ""; }
function usd(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return "—";
  return value.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: value < 1 ? 5 : 2 });
}
function compactUsd(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return "—";
  return Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 }).format(value);
}
function formatAge(timestamp: number) {
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  return seconds < 60 ? `${seconds}s ago` : `${Math.floor(seconds / 60)}m ago`;
}
function feeLabel(fee: number | null, venue?: string) { if (venue === "Uniswap V4") return "DYNAMIC"; return fee == null ? "V2" : `${(fee / 10_000).toFixed(fee < 1000 ? 2 : 1)}%`; }
function formatIntermediate(value: bigint, symbol: "USDC" | "WETH" | "LINK") { return symbol === "USDC" ? formatUsdc(value) : formatAsset(value, symbol); }

export default function App() {
  const [rpcUrl, setRpcUrl] = useState(configuredRpc);
  const [asset, setAsset] = useState<BorrowAsset>("WETH");
  const [amount, setAmount] = useState("1.0");
  const [gasUnits, setGasUnits] = useState("850000");
  const [markets, setMarkets] = useState<MarketSnapshot[]>([]);
  const [marketError, setMarketError] = useState("");
  const [marketLoading, setMarketLoading] = useState(false);
  const [result, setResult] = useState<EthereumScanResult | null>(null);
  const [selectedRoute, setSelectedRoute] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [lastScanned, setLastScanned] = useState("");
  const [walletAccount, setWalletAccount] = useState("");
  const [walletChainId, setWalletChainId] = useState<number | null>(null);
  const [walletBalance, setWalletBalance] = useState("");
  const [walletError, setWalletError] = useState("");
  const [executionState, setExecutionState] = useState<"idle" | "submitting" | "confirmed" | "error">("idle");
  const [executionMessage, setExecutionMessage] = useState("");
  const [slippageBps, setSlippageBps] = useState("50");
  const [minProfit, setMinProfit] = useState("0.0001");

  const selected = useMemo(
    () => result?.candidates.find(candidate => candidate.id === selectedRoute) ?? result?.candidates[0] ?? null,
    [result, selectedRoute],
  );
  const assetAddress = asset === "WETH" ? ETHEREUM_ADDRESSES.weth : ETHEREUM_ADDRESSES.link;
  const assetPrice = markets.find(market => market.token === asset)?.priceUsd ?? null;
  const marketValue = assetPrice && Number(amount) > 0 ? assetPrice * Number(amount) : null;
  const isForkWallet = walletChainId === FORK_EXECUTION_CHAIN_ID;
  const isMainnetWallet = walletChainId === MAINNET_CHAIN_ID;
  const canExecute = Boolean(walletAccount && canExecuteOnChain(walletChainId, engineAddress) && selected
    && selected.buyVenue === "Uniswap V3" && selected.sellVenue === "Uniswap V3"
    && selected.buyFeeTier && selected.sellFeeTier
    && selected.estimatedNet > 0n && result?.snapshot.flashLoanEnabled);
  const walletLabel = walletAccount ? shortAddress(walletAccount) : "Connect wallet";

  async function refreshMarkets() {
    setMarketLoading(true);
    setMarketError("");
    try {
      const data = await fetchEthereumMarket();
      setMarkets(data);
      if (data.length === 0) setMarketError("No Ethereum token pairs were returned by DexScreener.");
    } catch (cause) {
      setMarketError(summarizeEthereumError(cause));
    } finally { setMarketLoading(false); }
  }

  async function syncWallet() {
    if (!window.ethereum) return;
    try {
      const provider = new BrowserProvider(window.ethereum as never);
      const network = await provider.getNetwork();
      const accounts = await provider.send("eth_accounts", []);
      const account = Array.isArray(accounts) && accounts.length ? String(accounts[0]) : "";
      setWalletAccount(account);
      setWalletChainId(Number(network.chainId));
      if (account) setWalletBalance(formatEther(await provider.getBalance(account)));
      else setWalletBalance("");
    } catch (cause) { setWalletError(summarizeEthereumError(cause)); }
  }

  async function connectWallet() {
    setWalletError("");
    if (!window.ethereum) {
      setWalletError("No injected wallet found. Install MetaMask or another EIP-1193 wallet.");
      return;
    }
    try {
      await window.ethereum.request({ method: "eth_requestAccounts" });
      await syncWallet();
    } catch (cause) { setWalletError(summarizeEthereumError(cause)); }
  }

  async function switchToLocalFork() {
    if (!window.ethereum) return;
    try {
      await window.ethereum.request({ method: "wallet_addEthereumChain", params: [{
        chainId: "0x7a69", chainName: "Ethereum Mainnet Fork (Local)",
        nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
        rpcUrls: ["http://127.0.0.1:8545"],
      }] });
      await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x7a69" }] });
      await syncWallet();
    } catch (cause) { setWalletError(summarizeEthereumError(cause)); }
  }

  async function scan() {
    setError(""); setResult(null); setLoading(true); setSelectedRoute("");
    try {
      const next = await scanEthereumRoutes({ rpcUrl, borrowedAsset: asset, amount, gasUnits });
      setResult(next); setSelectedRoute(next.candidates[0]?.id ?? "");
      setLastScanned(new Date().toLocaleTimeString());
    } catch (cause) { setError(summarizeEthereumError(cause)); }
    finally { setLoading(false); }
  }

  async function executeForkRoute() {
    if (!canExecute || !window.ethereum || !selected || !result) return;
    setExecutionState("submitting"); setExecutionMessage("");
    try {
      const provider = new BrowserProvider(window.ethereum as never);
      const signer = await provider.getSigner();
      const network = await provider.getNetwork();
      if (Number(network.chainId) !== FORK_EXECUTION_CHAIN_ID) throw new Error("Execution is restricted to the local Ethereum fork (chain ID 31337).");
      if (await provider.getCode(engineAddress) === "0x") throw new Error("No fork engine contract code exists at the configured address. Deploy the local fork engine first.");
      const slippage = BigInt(slippageBps);
      if (slippage < 1n || slippage > 300n) throw new Error("Slippage must be between 1 and 300 bps.");
      const deadline = Math.floor(Date.now() / 1000) + 90;
      const minIntermediateOut = selected.intermediateAmount * (10_000n - slippage) / 10_000n;
      const minFinalOut = selected.amountOut * (10_000n - slippage) / 10_000n;
      const params = AbiCoder.defaultAbiCoder().encode(
        ["tuple(address intermediateToken,uint24 firstFee,uint24 secondFee,uint256 minIntermediateOut,uint256 minFinalOut,uint256 deadline)"],
        [[selected.intermediateToken, selected.buyFeeTier, selected.sellFeeTier, minIntermediateOut, minFinalOut, deadline]],
      );
      const contract = new Contract(engineAddress, ENGINE_ABI, signer);
      const premium = selected.flashLoanPremium;
      const tx = await contract.startFlashLoan(
        assetAddress, result.borrowedAmount, STRATEGY_ID, params,
        parseUnits(minProfit, 18), premium * 2n + 1n, deadline,
      );
      setExecutionMessage(`Submitted local fork transaction ${tx.hash}`);
      await tx.wait();
      setExecutionState("confirmed");
      setExecutionMessage(`Fork execution confirmed: ${tx.hash}`);
    } catch (cause) {
      setExecutionState("error");
      setExecutionMessage(summarizeEthereumError(cause));
    }
  }

  useEffect(() => {
    void refreshMarkets();
    void syncWallet();
    void scan();
    const marketRefresh = window.setInterval(() => { void refreshMarkets(); }, 30_000);
    const onAccounts = () => { void syncWallet(); };
    const onChain = () => { void syncWallet(); };
    window.ethereum?.on?.("accountsChanged", onAccounts);
    window.ethereum?.on?.("chainChanged", onChain);
    return () => {
      window.clearInterval(marketRefresh);
      window.ethereum?.removeListener?.("accountsChanged", onAccounts);
      window.ethereum?.removeListener?.("chainChanged", onChain);
    };
  }, []);

  const wethMarket = markets.find(market => market.token === "WETH");
  const linkMarket = markets.find(market => market.token === "LINK");
  const activeMarket = asset === "WETH" ? wethMarket : linkMarket;
  const marketPairs = activeMarket?.pairs.slice(0, 6) ?? [];

  return (
    <div className="terminal-shell">
      <div className="ambient ambient-one" /><div className="ambient ambient-two" />
      <header className="topbar">
        <a className="brand" href="#top"><span className="brand-mark"><Zap size={19} fill="currentColor" /></span><span>FLASH<span>LOAN</span><small>ETHEREUM LIQUIDITY TERMINAL</small></span></a>
        <nav className="top-nav"><a href="#markets">Markets</a><a href="#scanner">Opportunity scanner</a><a href="#venues">DEX venues</a></nav>
        <div className="topbar-actions">
          <span className={isForkWallet ? "network-badge fork" : "network-badge"}><i />{isForkWallet ? "LOCAL FORK" : isMainnetWallet ? "ETHEREUM MAINNET" : "ETHEREUM"}</span>
          <button className={walletAccount ? "wallet-button connected" : "wallet-button"} onClick={connectWallet}><Wallet size={15} />{walletLabel}</button>
        </div>
      </header>

      <main id="top" className="main-content">
        <section className="hero">
          <div className="hero-copy">
            <div className="eyebrow"><span className="pulse-dot" /> ON-CHAIN LIQUIDITY INTELLIGENCE <span className="eyebrow-divider">/</span> ETHEREUM L1</div>
            <h1>Find the spread.<br/><em>Capture the edge.</em></h1>
            <p>Cross-DEX arbitrage research built around Aave flash liquidity. Track WETH and LINK across Ethereum's deepest venues, compare executable quote paths, and test strategies on a fork.</p>
            <div className="hero-actions"><a href="#scanner" className="hero-cta">Explore opportunities <ArrowDownRight size={16}/></a><span><ShieldCheck size={15}/> Fork-first execution workflow</span></div>
          </div>
          <div className="hero-visual">
            <div className="visual-top"><span>MARKET PULSE</span><span className="pulse-status"><i/> MARKET FEED</span></div>
            <div className="pulse-chart"><svg viewBox="0 0 480 160" role="img" aria-label="Decorative market pulse chart"><defs><linearGradient id="area" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#5b8cff" stopOpacity=".35"/><stop offset="100%" stopColor="#5b8cff" stopOpacity="0"/></linearGradient></defs><path d="M0 118 C30 112 32 85 60 91 S93 121 119 92 S155 82 177 96 S214 44 240 65 S275 85 297 53 S333 71 354 40 S390 53 410 28 S449 45 480 10 L480 160 L0 160Z" fill="url(#area)"/><path d="M0 118 C30 112 32 85 60 91 S93 121 119 92 S155 82 177 96 S214 44 240 65 S275 85 297 53 S333 71 354 40 S390 53 410 28 S449 45 480 10" fill="none" stroke="#79a5ff" strokeWidth="3" strokeLinecap="round"/></svg></div>
            <div className="visual-bottom"><div><small>PRIMARY ASSET</small><b>WETH <span>↗</span></b></div><div><small>SECONDARY ASSET</small><b>LINK <span>↗</span></b></div><div><small>NETWORK</small><b>ETHEREUM <span>◆</span></b></div></div>
            <div className="hero-glow"><Sparkles size={18}/></div>
          </div>
        </section>

        <section id="markets" className="market-section">
          <div className="section-title"><div><div className="section-kicker">MARKET OVERVIEW</div><h2>Live asset intelligence</h2></div><button className="refresh-button" onClick={refreshMarkets} disabled={marketLoading}><RefreshCw size={14} className={marketLoading ? "spin" : ""}/>{marketLoading ? "Refreshing" : "Refresh markets"}</button></div>
          <div className="asset-grid">
            {[wethMarket, linkMarket].map((market, index) => {
              const symbol = index === 0 ? "WETH" : "LINK";
              const change = market?.change24h ?? null;
              return <article className={`asset-card ${symbol.toLowerCase()} ${asset === symbol ? "asset-selected" : ""}`} key={symbol} onClick={() => setAsset(symbol as BorrowAsset)} role="button" tabIndex={0} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") setAsset(symbol as BorrowAsset); }}>
                <div className="asset-card-head"><div className={`token-icon ${symbol.toLowerCase()}`}>{symbol === "WETH" ? "Ξ" : "⬡"}</div><div><b>{symbol}</b><small>{symbol === "WETH" ? "Wrapped Ether" : "Chainlink Token"}</small></div><span className="asset-role">{index === 0 ? "PRIMARY" : "SECONDARY"}</span></div>
                <div className="asset-price">{usd(market?.priceUsd)} <span className={change == null ? "change-flat" : change >= 0 ? "change-up" : "change-down"}>{change == null ? "—" : `${change >= 0 ? "+" : ""}${change.toFixed(2)}%`}</span></div>
                <div className="asset-stats"><div><small>24H VOLUME</small><b>{compactUsd(market?.volume24h)}</b></div><div><small>TRACKED LIQUIDITY</small><b>{compactUsd(market?.liquidityUsd)}</b></div><div><small>MARKET CAP / FDV</small><b>{compactUsd(market?.marketCap)}</b></div></div>
                <div className="asset-card-foot"><span>{market ? `Updated ${formatAge(market.updatedAt)}` : marketError ? "Market feed unavailable" : "Loading market feed…"}</span><span className="select-asset">{asset === symbol ? "SELECTED" : "SELECT ASSET"} <ArrowUpRight size={12}/></span></div>
              </article>;
            })}
          </div>
          {marketError && <div className="inline-warning"><CircleAlert size={14}/>{marketError} · on-chain quotes remain available.</div>}
          <div className="market-source"><span><Radio size={12}/> DexScreener market aggregation</span><span>Market metrics are indicative and may aggregate overlapping pools.</span></div>
        </section>

        <section className="metric-strip">
          <div className="metric"><span className="metric-icon purple"><Layers3 size={17}/></span><div><small>FLASH LIQUIDITY</small><b>Aave V3</b><em>Ethereum pool</em></div></div>
          <div className="metric"><span className="metric-icon blue"><Network size={17}/></span><div><small>NETWORK</small><b>Ethereum L1</b><em>Chain ID 1</em></div></div>
          <div className="metric"><span className="metric-icon green"><Activity size={17}/></span><div><small>QUOTE VENUES</small><b>4 connected</b><em>Uniswap V2 / V3 / V4 · Pancake V3</em></div></div>
          <div className="metric"><span className="metric-icon gold"><Gauge size={17}/></span><div><small>ROUTE ENGINE</small><b>Cross-venue</b><em>Same-block comparison</em></div></div>
        </section>

        <section id="scanner" className="scanner-layout">
          <div className="scanner-main panel">
            <div className="panel-heading"><div><div className="section-kicker">MULTI-VENUE ROUTE ENGINE</div><h2>Arbitrage opportunity scanner</h2><p>Compare buy and sell legs across live Ethereum liquidity pools.</p></div><span className="scan-live"><i/> ON-CHAIN QUOTES</span></div>
            <div className="asset-selector"><span>FLASH-LOAN ASSET</span><div><button className={asset === "WETH" ? "asset-choice active" : "asset-choice"} onClick={() => { setAsset("WETH"); setResult(null); }}>Ξ WETH <small>PRIMARY</small></button><button className={asset === "LINK" ? "asset-choice active" : "asset-choice"} onClick={() => { setAsset("LINK"); setResult(null); }}>⬡ LINK <small>SECONDARY</small></button></div><span className="asset-selector-note">USDC or the other core asset can be the intermediate route asset.</span></div>
            <div className="scan-form">
              <label><span>Borrow amount ({asset})</span><input value={amount} onChange={event => setAmount(event.target.value)} disabled={loading} inputMode="decimal"/><small>Indicative value: {usd(marketValue)}</small></label>
              <label><span>Gas units ceiling</span><input value={gasUnits} onChange={event => setGasUnits(event.target.value)} disabled={loading} inputMode="numeric"/><small>Operator-set conservative assumption</small></label>
              <label className="rpc-field"><span>Ethereum read RPC</span><input value={rpcUrl} onChange={event => setRpcUrl(event.target.value)} disabled={loading} spellCheck={false}/><small>Public read-only endpoint. Never enter signing credentials.</small></label>
            </div>
            <button className="scan-button" onClick={scan} disabled={loading || !rpcUrl.trim()}>{loading ? <><RefreshCw size={16} className="spin"/> Scanning pools…</> : <><Activity size={16}/> Scan all enabled routes <ArrowUpRight size={15}/></>}</button>
            {error && <div className="error-box"><CircleAlert size={16}/>{error}</div>}
            {result && <div className="scan-results">
              <div className="snapshot-bar"><div><small>PINNED BLOCK</small><b>#{result.snapshot.blockNumber.toLocaleString()}</b></div><div><small>AAVE PREMIUM</small><b>{(Number(result.snapshot.aavePremiumBps) / 100).toFixed(3)}%</b></div><div><small>GAS PRICE</small><b>{(Number(result.snapshot.maxFeePerGas) / 1e9).toFixed(2)} gwei</b></div><div><small>AVAILABLE {asset}</small><b>{formatAsset(result.snapshot.availableLiquidity, asset)}</b></div><div><small>SCAN TIME</small><b>{lastScanned}</b></div></div>
              {!result.snapshot.flashLoanEnabled && <div className="error-box"><CircleAlert size={15}/>Aave currently reports flash loans disabled for {asset} in this reserve. Quotes are shown for research; this asset cannot be submitted.</div>}
              <div className="results-heading"><div><b>{result.candidates.length} complete quote paths</b><span>sorted by indicative net return · fees and Aave premium deducted</span></div><span>{result.unavailable.length} unavailable</span></div>
              {result.candidates.length ? <div className="route-list">{result.candidates.slice(0, 12).map((candidate, index) => <button key={candidate.id} className={selected?.id === candidate.id ? "route-row selected" : "route-row"} onClick={() => setSelectedRoute(candidate.id)}>
                <span className="route-rank">{String(index + 1).padStart(2, "0")}</span><span className="route-info"><b>{candidate.id}</b><small>{feeLabel(candidate.buyFeeTier, candidate.buyVenue)} entry · {feeLabel(candidate.sellFeeTier, candidate.sellVenue)} exit · {formatIntermediate(candidate.intermediateAmount, candidate.intermediateSymbol)} {candidate.intermediateSymbol} intermediate</small></span><span className="route-output"><small>RETURN</small><b>{formatAsset(candidate.amountOut, asset)} {asset}</b></span><span className="route-net"><small>EST. NET</small><b className={candidate.estimatedNet > 0n ? "positive" : "negative"}>{candidate.estimatedNet > 0n ? "+" : ""}{formatAsset(candidate.estimatedNet, asset)}</b></span><span className="route-arrow"><ArrowUpRight size={16}/></span>
              </button>)}</div> : <div className="empty-routes"><Gauge size={24}/><b>No complete routes found at this amount.</b><span>Missing pools and unavailable quote calls are not treated as zero-cost routes.</span></div>}
              {selected && <div className="selected-detail"><div className="detail-title"><div><small>SELECTED ROUTE DETAIL</small><b>{selected.id}</b></div><span className={selected.estimatedNet > 0n ? "net-pill positive-bg" : "net-pill negative-bg"}>{selected.estimatedNet > 0n ? "POSITIVE ESTIMATE" : "NEGATIVE ESTIMATE"}</span></div><div className="detail-grid"><div><small>GROSS DELTA</small><b>{formatAsset(selected.grossDelta, asset)} {asset}</b></div><div><small>AAVE PREMIUM</small><b>{formatAsset(selected.flashLoanPremium, asset)} {asset}</b></div><div><small>GAS COST</small><b>{formatAsset(selected.gasCost, asset)} {asset}</b></div><div><small>ESTIMATED NET</small><b className={selected.estimatedNet > 0n ? "positive" : "negative"}>{formatAsset(selected.estimatedNet, asset)} {asset}</b></div></div></div>}
              {result.unavailable.length > 0 && <details className="unavailable"><summary>{result.unavailable.length} unavailable pool / fee-tier calls</summary>{result.unavailable.slice(0, 20).map(item => <p key={item}>{item}</p>)}</details>}
              <div className="snapshot-hash">Block hash: {result.snapshot.blockHash} · Aave Pool: {result.snapshot.aavePool}</div>
            </div>}
          </div>

          <aside className="side-column">
            <div className="panel execution-panel"><div className="exec-heading"><span className="exec-icon"><Zap size={18}/></span><div><div className="section-kicker">STRATEGY LAB</div><h3>Fork execution</h3></div><span className="fork-only">FORK ONLY</span></div>
              <p>Connect your wallet to the local Ethereum mainnet fork and run a guarded Uniswap V3 flash-loan route.</p>
              <div className="wallet-state"><div className="wallet-state-icon"><Wallet size={16}/></div><div><b>{walletAccount ? shortAddress(walletAccount) : "Wallet not connected"}</b><small>{walletChainId === FORK_EXECUTION_CHAIN_ID ? "Local fork · chain 31337" : walletChainId === MAINNET_CHAIN_ID ? `Mainnet · ${Number(walletBalance).toFixed(4)} ETH · execution locked` : walletChainId ? `Chain ID ${walletChainId} · ${Number(walletBalance).toFixed(4)} ETH` : "Connect MetaMask or another EIP-1193 wallet"}</small></div><span className={walletAccount ? "wallet-dot connected" : "wallet-dot"}/></div>
              {walletAccount ? <button className="secondary-button" onClick={switchToLocalFork} disabled={isForkWallet}>{isForkWallet ? "Connected to local fork" : "Switch to local fork"}</button> : <button className="secondary-button" onClick={connectWallet}>Connect wallet</button>}
              <div className="execution-fields"><label><span>Minimum on-chain profit floor before gas ({asset})</span><input value={minProfit} onChange={event => setMinProfit(event.target.value)} inputMode="decimal"/></label><label><span>Max slippage (bps)</span><input value={slippageBps} onChange={event => setSlippageBps(event.target.value)} inputMode="numeric"/></label></div>
              <button className="execute-button" onClick={executeForkRoute} disabled={!canExecute || executionState === "submitting"}>{executionState === "submitting" ? <><RefreshCw size={15} className="spin"/> Submitting fork transaction…</> : <><Zap size={15}/> Execute selected route on fork</>}</button>
              {!engineAddress ? <div className="execution-lock"><LockKeyhole size={14}/><span>Ethereum test engine deployment is not configured yet. Wallet connection and market scanning are active; fork transactions unlock when the local fork engine address is configured.</span></div>
                : isMainnetWallet ? <div className="execution-lock"><ShieldCheck size={14}/><span>Mainnet broadcasting is deliberately disabled. Switch to chain 31337 and use a local fork deployment.</span></div>
                : !isForkWallet ? <div className="execution-lock"><Network size={14}/><span>Execution requires the local Ethereum fork (chain ID 31337).</span></div>
                : !selected || selected.buyVenue !== "Uniswap V3" || selected.sellVenue !== "Uniswap V3" ? <div className="execution-lock"><CircleAlert size={14}/><span>The first test executor supports Uniswap V3 two-leg routes only. Select a supported V3/V3 route.</span></div>
                : !result?.snapshot.flashLoanEnabled ? <div className="execution-lock"><CircleAlert size={14}/><span>Aave flash loans are not enabled for this asset reserve at the quoted block.</span></div>
                : null}
              {executionMessage && <div className={executionState === "error" ? "execution-message error" : "execution-message"}>{executionMessage}</div>}
              <div className="execution-foot"><ShieldCheck size={13}/> On-chain profit floor is before wallet-paid gas. Mainnet transaction broadcasting stays disabled until audit approval.</div>
            </div>
            <div className="panel gas-panel"><div className="section-kicker">NETWORK CONDITIONS</div><h3>Ethereum fee pulse</h3><div className="gas-stat"><div><small>RPC MAX FEE</small><b>{result ? (Number(result.snapshot.maxFeePerGas) / 1e9).toFixed(2) : "—"} <small>GWEI</small></b></div><span><Activity size={18}/></span></div><div className="gas-stat"><div><small>BLOCK HEIGHT</small><b>{result ? result.snapshot.blockNumber.toLocaleString() : "Awaiting scan"}</b></div><span><Clock3 size={18}/></span></div><div className="gas-note">Gas estimate uses your selected gas-unit ceiling and the current RPC fee estimate. It is not a transaction simulation.</div></div>
          </aside>
        </section>

        <section id="venues" className="venues-section"><div className="section-title"><div><div className="section-kicker">ETHEREUM LIQUIDITY MAP</div><h2>DEX venue coverage</h2><p>Direct quote paths first; specialist pool adapters are being added by verified deployment.</p></div><span className="venues-count">6 PROTOCOLS TRACKED</span></div>
          <div className="venue-grid">{VENUES.map(venue => <article className={`venue-card ${venue.color}`} key={venue.name}><div className="venue-head"><span className="venue-symbol">{venue.name.startsWith("Uniswap") ? "🦄" : venue.name.startsWith("Pancake") ? "🥞" : venue.name === "Curve" ? "◒" : "◈"}</span><span className={venue.state === "LIVE QUOTES" ? "venue-status live" : "venue-status pending"}><i/>{venue.state}</span></div><div className="venue-name">{venue.name}</div><div className="venue-tag">{venue.tag}</div><p>{venue.detail}</p><div className="venue-foot"><span>{venue.tvl}</span><a href={venue.href} target="_blank" rel="noreferrer">Deployments <ExternalLink size={11}/></a></div></article>)}</div>
        </section>

        <section className="bottom-grid"><article className="panel information-panel"><div className="section-kicker">MARKET PAIRS · {asset}</div><h3>Top tracked Ethereum pools</h3><div className="pair-list">{marketPairs.map(pair => <a className="pair-row" href={pair.url} target="_blank" rel="noreferrer" key={pair.pairAddress}><span className="pair-dex">{pair.dexId}</span><span className="pair-name">{pair.baseToken.symbol}/{pair.quoteToken.symbol}<small>{shortAddress(pair.pairAddress)}</small></span><span className="pair-liquidity"><small>LIQUIDITY</small><b>{compactUsd(pair.liquidity?.usd)}</b></span><span className="pair-volume"><small>24H VOL</small><b>{compactUsd(pair.volume?.h24)}</b></span><ExternalLink size={13}/></a>)}</div>{!marketPairs.length && <p className="muted-note">Market pool list appears when the market feed responds.</p>}</article>
          <article className="panel information-panel"><div className="section-kicker">ASSET & CREDIT SOURCE</div><h3>Aave flash liquidity</h3><p>WETH and LINK are the two target borrow assets. Reserve flash-loan flags and available token balances are read from the active Aave V3 Pool at the same pinned block as the DEX quotes.</p><div className="aave-reserve"><span className="token-mini weth">Ξ</span><div><b>WETH reserve</b><small>{result?.borrowedAsset === "WETH" ? result.snapshot.flashLoanEnabled ? "Flash-loan flag enabled" : "Flash-loan flag disabled" : "Scan WETH to refresh reserve status"}</small></div><span>{result?.borrowedAsset === "WETH" ? formatAsset(result.snapshot.availableLiquidity, "WETH") : "—"}</span></div><div className="aave-reserve"><span className="token-mini link">⬡</span><div><b>LINK reserve</b><small>{result?.borrowedAsset === "LINK" ? result.snapshot.flashLoanEnabled ? "Flash-loan flag enabled" : "Flash-loan flag disabled" : "Scan LINK to refresh reserve status"}</small></div><span>{result?.borrowedAsset === "LINK" ? formatAsset(result.snapshot.availableLiquidity, "LINK") : "—"}</span></div><a className="text-link" href="https://app.aave.com/reserve-overview/?marketName=proto_mainnet_v3&underlyingAsset=0x514910771af9ca656af840dff83e8264ecf986ca" target="_blank" rel="noreferrer">View LINK reserve on Aave <ExternalLink size={12}/></a></article>
        </section>

        <section className="risk-banner"><ShieldCheck size={18}/><div><b>Research first. Fork execution before mainnet.</b><span>Market quotes are live observations, not guaranteed fills. A profitable quote is not proof of an atomic profitable transaction. The Uniswap V4 ETH/USDC quote uses a native-ETH pool as a 1:1 WETH proxy; wrap/unwrap gas is not yet simulated. Mainnet transaction broadcasting remains disabled until the Ethereum engine, route adapters, threat model, and independent audit are complete. Never use a wallet containing funds you cannot afford to lose during test development.</span></div></section>
        <footer className="footer"><div className="footer-brand"><span className="brand-mark"><Zap size={15} fill="currentColor"/></span> FLASHLOAN <b>ETHEREUM L1</b></div><span>WETH primary · LINK secondary · Aave V3 liquidity</span><a href="https://github.com/moneyhoardersglobalnetwork/Flashloan/issues" target="_blank" rel="noreferrer">Support / report an issue <ExternalLink size={12}/></a></footer>
        <div className="address-footer">Ethereum references · WETH {ETHEREUM_ADDRESSES.weth} · LINK {ETHEREUM_ADDRESSES.link} · USDC {ETHEREUM_ADDRESSES.usdc} · Aave PoolAddressesProvider {ETHEREUM_ADDRESSES.aavePoolAddressesProvider}</div>
      </main>
    </div>
  );
}
