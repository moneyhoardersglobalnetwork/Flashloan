import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import BaseQuotePanel from "./components/BaseQuotePanel";
import BaseAavePremiumPanel from "./components/BaseAavePremiumPanel";
import BaseCrossVenuePanel from "./components/BaseCrossVenuePanel";
import {
  Activity, ArrowDownUp, ArrowLeftRight, ArrowUpRight, Bell, ChevronDown,
  Clock3, ExternalLink, Eye, Gauge, Layers3, LockKeyhole,
  Menu, MoreHorizontal, Pause, Radio, Search, Settings2, Shield,
  ShieldCheck, SlidersHorizontal, X, Zap
} from "lucide-react";

type Strategy = "All strategies" | "DEX arbitrage" | "Liquidations" | "Collateral swap";
type Opportunity = {
  id: string; strategy: string; route: string; chain: string; asset: string;
  size: string; gross: string; costs: string; net: string; score: number; status: string;
};
const seed: Opportunity[] = [
  { id:"FL-2048", strategy:"DEX arbitrage", route:"WETH → USDC → WETH", chain:"Base", asset:"WETH", size:"—", gross:"Not calculated", costs:"Not calculated", net:"Not calculated", score:0, status:"Illustrative only" },
  { id:"FL-2047", strategy:"Liquidation", route:"USDC debt → WETH collateral", chain:"Arbitrum", asset:"USDC", size:"—", gross:"Not calculated", costs:"Not calculated", net:"Not calculated", score:0, status:"Illustrative only" },
  { id:"FL-2046", strategy:"DEX arbitrage", route:"USDC → USDT → USDC", chain:"Ethereum", asset:"USDC", size:"—", gross:"Not calculated", costs:"Not calculated", net:"Not calculated", score:0, status:"Illustrative only" },
  { id:"FL-2045", strategy:"Collateral swap", route:"wstETH → WETH", chain:"Base", asset:"wstETH", size:"—", gross:"Not calculated", costs:"Not calculated", net:"Not calculated", score:0, status:"Illustrative only" }
];
const chains = ["Base", "Ethereum", "Arbitrum", "Polygon"];
const strategies: Strategy[] = ["All strategies", "DEX arbitrage", "Liquidations", "Collateral swap"];

function App() {
  const [strategy, setStrategy] = useState<Strategy>("All strategies");
  const [chain, setChain] = useState("All networks");
  const [selected, setSelected] = useState<Opportunity | null>(null);
  const [opportunities, setOpportunities] = useState(seed);
  const [notice, setNotice] = useState("Public read-only research preview · no wallet connected");
  const [mobileNav, setMobileNav] = useState(false);

  useEffect(() => {
    if (!mobileNav) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileNav(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [mobileNav]);

  const visible = useMemo(() => opportunities.filter(o =>
    (strategy === "All strategies" || o.strategy === strategy) &&
    (chain === "All networks" || o.chain === chain)
  ), [opportunities, strategy, chain]);

  return <div className="app-shell">
    <aside id="workspace-navigation" className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
      <div className="brand"><div className="brand-mark"><Zap size={19} fill="currentColor" /></div><div><b>flash<span>loan</span></b><small>RESEARCH CONSOLE</small></div><button className="mobile-close" type="button" aria-label="Close navigation menu" onClick={() => setMobileNav(false)}><X size={18}/></button></div>
      <div className="workspace"><div className="workspace-icon"><Layers3 size={16}/></div><div><b>MHGN Treasury</b><small>Research workspace</small></div><ChevronDown size={15}/></div>
      <div className="nav-label">WORKSPACE</div>
      <nav>
        <a className="nav-item active"><Gauge size={17}/> Overview <span className="nav-dot"/></a>
        <div className="nav-item nav-disabled" aria-disabled="true" title="Not included in the public beta"><Activity size={17}/> Opportunities <span className="nav-count">4</span></div>
        <div className="nav-item nav-disabled" aria-disabled="true" title="Not included in the public beta"><ArrowLeftRight size={17}/> Strategies</div>
        <div className="nav-item nav-disabled" aria-disabled="true" title="Illustrative content only"><Clock3 size={17}/> Sample activity</div>
      </nav>
      <div className="nav-label nav-spaced">CONFIGURATION</div>
      <nav>
        <div className="nav-item nav-disabled" aria-disabled="true" title="Network configuration is not editable"><NetworkIcon/> Networks</div>
        <div className="nav-item nav-disabled" aria-disabled="true" title="Risk controls are not editable in the public beta"><ShieldCheck size={17}/> Risk controls</div>
        <div className="nav-item nav-disabled" aria-disabled="true" title="Settings are not available in the public beta"><Settings2 size={17}/> Settings</div>
      </nav>
      <div className="sidebar-bottom">
        <div className="security-card"><div className="security-icon"><ShieldCheck size={16}/></div><b>Read-only boundary</b><p>Research only. Wallet signing and transaction submission are not part of this dashboard.</p><div className="security-line"><span/></div><small>EXECUTION PATH <strong>DISABLED</strong></small></div>
        <div className="profile"><div className="avatar">MH</div><div><b>MHGN Operator</b><small>Admin workspace</small></div><MoreHorizontal size={18}/></div>
      </div>
    </aside>

    <main className="main">
      <header className="topbar">
        <div className="top-left"><button className="mobile-menu" type="button" aria-label="Open navigation menu" aria-controls="workspace-navigation" aria-expanded={mobileNav} onClick={() => setMobileNav(true)}><Menu size={20}/></button><div className="crumb">Workspace <span>/</span> <b>Overview</b></div></div>
        <div className="top-actions"><div className="env-pill"><span/> PUBLIC READ-ONLY PREVIEW</div><button className="icon-btn" aria-label="Search unavailable in public beta" disabled><Search size={17}/></button><button className="icon-btn" aria-label="Notifications unavailable in public beta" disabled><Bell size={17}/><i/></button><div className="top-avatar">MH</div></div>
      </header>

      <div className="content">
        <section className="page-heading">
          <div><div className="eyebrow"><span className="eyebrow-line"/> FLASHLOAN OPERATIONS</div><h1>Base research overview</h1><p>Inspect block-pinned Base market data, compare read-only venue quotes, and review clearly labeled illustrative samples.</p></div>
          <div className="heading-actions"><span className="mode-status"><span/> READ-ONLY RESEARCH</span></div>
        </section>

        <section className="notice-bar"><div className="notice-icon"><Shield size={16}/></div><div><b>Public research beta · read-only</b><span>Base quote tools read public chain data. Sample opportunities and dashboard metrics are illustrative only. Not financial advice; no execution or profit is guaranteed. No wallet signing, deployment, or transaction broadcasting is enabled.</span></div><span className="notice-tag">READ ONLY</span></section>

        <BaseQuotePanel />
        <BaseAavePremiumPanel />
        <BaseCrossVenuePanel />

        <section className="metric-grid">
          <Metric label="Read-only network" value="Base" change="8453" icon={<Activity size={17}/>} note="Primary research target" />
          <Metric label="Quote sources" value="02" change="Uniswap + Aerodrome" icon={<Zap size={17}/>} note="Read-only market data" />
          <Metric label="Wallet signing" value="Disabled" change="No signer" icon={<ShieldCheck size={17}/>} note="Public beta boundary" />
          <Metric label="Transaction broadcast" value="Disabled" change="Locked" icon={<Layers3 size={17}/>} note="No live execution" />
        </section>

        <section className="overview-grid">
          <div className="panel performance-panel">
            <div className="panel-head"><div><h2>Public beta status</h2><p>Current research-only capability boundary</p></div><span className="mode-status"><span/> READ ONLY</span></div>
            <div className="network-list">
              <div className="network-row"><div className="chain-icon chain-0">B</div><div className="network-name"><b>Base RPC</b><small>Chain ID 8453</small></div><div className="network-state"><span className="status-dot"/><b>Read-only</b></div></div>
              <div className="network-row"><div className="chain-icon chain-1">↔</div><div className="network-name"><b>DEX quote tools</b><small>Uniswap V3 + Aerodrome V2</small></div><div className="network-state"><span className="status-dot"/><b>Available</b></div></div>
              <div className="network-row"><div className="chain-icon chain-2">A</div><div className="network-name"><b>Aave premium data</b><small>Block-pinned read</small></div><div className="network-state"><span className="status-dot"/><b>Read-only</b></div></div>
              <div className="network-row"><div className="chain-icon chain-3"><LockKeyhole size={14}/></div><div className="network-name"><b>Wallet signing</b><small>No signer integration</small></div><div className="network-state"><b>Disabled</b></div></div>
              <div className="network-row"><div className="chain-icon chain-3"><Shield size={14}/></div><div className="network-name"><b>Transaction broadcast</b><small>No live execution path</small></div><div className="network-state"><b>Disabled</b></div></div>
            </div>
          </div>
          <div className="panel network-panel">
            <div className="panel-head"><div><h2>Network research targets</h2><p>Static chain references · not a live health check</p></div><button className="more-btn" aria-label="More network options unavailable" disabled><MoreHorizontal size={18}/></button></div>
            <div className="network-list">
              {chains.map((c,i)=><div className="network-row" key={c}><div className={`chain-icon chain-${i}`}>{["B","Ξ","A","P"][i]}</div><div className="network-name"><b>{c}</b><small>{["8453","1","42161","137"][i]}</small></div><div className="network-state"><span className="status-dot"/><b>{i === 0 ? "Configured" : "Research target"}</b></div></div>)}
            </div>
            <div className="network-footer"><span><i/> 1 configured read-only target · 3 research references</span><button onClick={() => setNotice("Network configuration is read-only in this dashboard preview.")}>Manage <ArrowUpRight size={13}/></button></div>
          </div>
        </section>

        <section className="panel opportunities-panel">
          <div className="panel-head opportunities-head"><div><h2>Illustrative opportunity workflow <span className="live-count">04</span></h2><p>Sample rows only — not live opportunities or verified profit estimates</p></div><div className="table-actions"><button className="select-chip" onClick={() => {setStrategy("All strategies");setChain("All networks")}}><SlidersHorizontal size={14}/> Filters <ChevronDown size={13}/></button><button className="text-action" onClick={() => setNotice("Showing all currently loaded demo opportunities.")}>View all <ArrowUpRight size={14}/></button></div></div>
          <div className="filters"><div className="filter-tabs">{strategies.map(s=><button key={s} onClick={() => setStrategy(s)} className={strategy===s?"chosen":""}>{s}</button>)}</div><select value={chain} onChange={e=>setChain(e.target.value)}><option>All networks</option>{chains.map(c=><option key={c}>{c}</option>)}</select></div>
          <div className="table-scroll"><table><thead><tr><th>OPPORTUNITY</th><th>NETWORK</th><th>LOAN SIZE</th><th>GROSS PROFIT</th><th>EST. COSTS</th><th>NET PROFIT</th><th>CONFIDENCE</th><th>STATUS</th><th/></tr></thead><tbody>
            {visible.map(o=><tr key={o.id}><td><div className="opp-title"><b>{o.strategy}</b><small>{o.id} · {o.route}</small></div></td><td><span className="chain-label">{o.chain}</span></td><td className="numeric">{o.size} <small>{o.asset}</small></td><td className="numeric">{o.gross}</td><td className="numeric muted">{o.costs}</td><td className="numeric">{o.net}</td><td><span className="status-tag">Not assessed</span></td><td><span className={`status-tag ${o.status==="Simulation passed"?"passed":o.status==="Needs review"?"review":""}`}>{o.status}</span></td><td><button className="row-action" onClick={()=>setSelected(o)}><MoreHorizontal size={17}/></button></td></tr>)}
            {visible.length===0&&<tr><td colSpan={9} className="empty-row">No opportunities match these filters.</td></tr>}
          </tbody></table></div>
          <div className="table-footer"><span>Showing <b>{visible.length}</b> of 4 illustrative samples</span><span>Static demo fixtures · not market data</span></div>
        </section>

        <section className="bottom-grid">
          <div className="panel strategy-panel">
            <div className="panel-head"><div><h2>Read-only research workflow</h2><p>How to evaluate a candidate without executing it</p></div><span className="mode-status"><span/> NO EXECUTION</span></div>
            <div className="mode-description"><div className="mode-icon"><Eye size={18}/></div><div><b>1. Inspect the quote snapshot</b><p>Check the chain, block number, timestamp, and freshness before comparing prices.</p></div></div>
            <div className="mode-description"><div className="mode-icon"><ArrowLeftRight size={18}/></div><div><b>2. Compare both venues</b><p>Review each leg, pool type, fee tier, and raw return delta. A raw spread is not net profit.</p></div></div>
            <div className="mode-description"><div className="mode-icon"><ShieldCheck size={18}/></div><div><b>3. Apply all costs and risks</b><p>Account for Aave premium, transaction gas, slippage, liquidity, MEV, and execution failure. No transaction is created or sent here.</p></div></div>
            <div className="policy-foot"><LockKeyhole size={14}/> Wallet signing, contract deployment, and transaction broadcasting are not part of this public beta.</div>
          </div>
          <div className="panel activity-panel">
            <div className="panel-head"><div><h2>Illustrative sample events</h2><p>Static demo content · not live telemetry</p></div><button className="more-btn" aria-label="More sample activity options unavailable" disabled><MoreHorizontal size={18}/></button></div>
            <div className="activity-list">
              <ActivityItem icon={<ShieldCheck size={15}/>} tone="green" title="Example: fork simulation passed" detail="USDC / USDT · illustrative Ethereum fork fixture" time="Example entry"/>
              <ActivityItem icon={<Radio size={15}/>} tone="blue" title="Example: route quote reviewed" detail="WETH / USDC · illustrative Base fixture" time="Example entry"/>
              <ActivityItem icon={<Pause size={15}/>} tone="amber" title="Example: route failed a risk check" detail="Illustrative fixture · slippage threshold exceeded" time="Example entry"/>
            </div>
          </div>
        </section>
        <footer className="footer"><span>FLASHLOAN <b>v0.1.0</b></span><span><i/> Read-only research preview</span><a href="https://github.com/moneyhoardersglobalnetwork/Flashloan/issues" target="_blank" rel="noreferrer">Support / report an issue <ExternalLink size={12}/></a><a href="https://github.com/moneyhoardersglobalnetwork/Flashloan" target="_blank" rel="noreferrer">GitHub repository <ExternalLink size={12}/></a></footer>
      </div>
    </main>

    <div className="toast"><span className="toast-pulse"/>{notice}</div>
    {selected&&<div className="modal-backdrop" onClick={()=>setSelected(null)}><div className="review-modal" onClick={e=>e.stopPropagation()}><div className="modal-head"><div><div className="eyebrow">OPPORTUNITY REVIEW · {selected.id}</div><h2>{selected.strategy}</h2></div><button className="icon-btn" onClick={()=>setSelected(null)}><X size={18}/></button></div><p className="modal-route">{selected.route} <span>·</span> {selected.chain}</p><div className="review-stats"><div><small>LOAN SIZE</small><b>{selected.size} {selected.asset}</b></div><div><small>EST. GROSS</small><b>{selected.gross}</b></div><div><small>EST. COSTS</small><b>{selected.costs}</b></div><div><small>EST. NET</small><b className="positive">{selected.net}</b></div></div><div className="simulation-warning"><ShieldCheck size={17}/><span><b>Illustrative sample only</b><small>Numbers are illustrative demo data. No calldata is generated or sent to a network.</small></span></div><div className="modal-actions"><button className="btn btn-primary" onClick={()=>setSelected(null)}>Close sample</button></div></div></div>}
  </div>;
}

function Metric({label,value,change,icon,note}:{label:string;value:string;change:string;icon:ReactNode;note:string}) {
  return <div className="metric-card"><div className="metric-top"><span>{label}</span><i>{icon}</i></div><div className="metric-value">{value}</div><div className="metric-bottom"><b>{change}</b><span>{note}</span></div></div>;
}
function ActivityItem({icon,tone,title,detail,time}:{icon:ReactNode;tone:string;title:string;detail:string;time:string}) {
  return <div className="activity-item"><div className={`activity-icon ${tone}`}>{icon}</div><div className="activity-copy"><b>{title}</b><small>{detail}</small></div><time>{time}</time></div>;
}
function NetworkIcon(){return <ArrowDownUp size={17}/>}

export default App;
