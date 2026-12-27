import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import BaseQuotePanel from "./components/BaseQuotePanel";
import BaseCrossVenuePanel from "./components/BaseCrossVenuePanel";
import {
  Activity, ArrowDownUp, ArrowLeftRight, ArrowUpRight, Bell, Bot, ChevronDown,
  CircleHelp, Clock3, Command, Cpu, ExternalLink, Eye, Gauge, Layers3, LockKeyhole,
  Menu, MoreHorizontal, Pause, Play, Radio, RefreshCw, Search, Settings2, Shield,
  ShieldCheck, SlidersHorizontal, Sparkles, Wallet, X, Zap
} from "lucide-react";

type Strategy = "All strategies" | "DEX arbitrage" | "Liquidations" | "Collateral swap";
type Opportunity = {
  id: string; strategy: string; route: string; chain: string; asset: string;
  size: string; gross: string; costs: string; net: string; score: number; status: string;
};
const seed: Opportunity[] = [
  { id:"FL-2048", strategy:"DEX arbitrage", route:"WETH → USDC → WETH", chain:"Base", asset:"WETH", size:"120.00", gross:"$184.20", costs:"$31.40", net:"+$152.80", score:96, status:"Ready to simulate" },
  { id:"FL-2047", strategy:"Liquidation", route:"USDC debt → WETH collateral", chain:"Arbitrum", asset:"USDC", size:"85,000", gross:"$612.00", costs:"$104.80", net:"+$507.20", score:91, status:"Needs review" },
  { id:"FL-2046", strategy:"DEX arbitrage", route:"USDC → USDT → USDC", chain:"Ethereum", asset:"USDC", size:"250,000", gross:"$298.50", costs:"$176.20", net:"+$122.30", score:83, status:"Simulated" },
  { id:"FL-2045", strategy:"Collateral swap", route:"wstETH → WETH", chain:"Base", asset:"wstETH", size:"42.00", gross:"$96.10", costs:"$28.70", net:"+$67.40", score:78, status:"Watching" }
];
const chains = ["Base", "Ethereum", "Arbitrum", "Polygon"];
const strategies: Strategy[] = ["All strategies", "DEX arbitrage", "Liquidations", "Collateral swap"];

function App() {
  const [strategy, setStrategy] = useState<Strategy>("All strategies");
  const [chain, setChain] = useState("All networks");
  const [mode, setMode] = useState<"Manual" | "Automated">("Manual");
  const [automation, setAutomation] = useState(false);
  const [selected, setSelected] = useState<Opportunity | null>(null);
  const [opportunities, setOpportunities] = useState(seed);
  const [notice, setNotice] = useState("Local simulation environment · no wallet connected");
  const [simulated, setSimulated] = useState<string[]>(["FL-2046"]);
  const [mobileNav, setMobileNav] = useState(false);

  const visible = useMemo(() => opportunities.filter(o =>
    (strategy === "All strategies" || o.strategy === strategy) &&
    (chain === "All networks" || o.chain === chain)
  ), [opportunities, strategy, chain]);

  function simulate(item: Opportunity) {
    setSimulated(s => s.includes(item.id) ? s : [...s, item.id]);
    setOpportunities(rows => rows.map(o => o.id === item.id ? { ...o, status:"Simulation passed" } : o));
    setNotice(`${item.id} simulation completed locally. No transaction was broadcast.`);
    setSelected({ ...item, status:"Simulation passed" });
  }
  function approve(item: Opportunity) {
    setNotice(`${item.id} marked approved for the demo workflow only. Live execution is disabled.`);
    setSelected(null);
  }

  return <div className="app-shell">
    <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
      <div className="brand"><div className="brand-mark"><Zap size={19} fill="currentColor" /></div><div><b>flash<span>loan</span></b><small>EXECUTION CONSOLE</small></div><button className="mobile-close" onClick={() => setMobileNav(false)}><X size={18}/></button></div>
      <div className="workspace"><div className="workspace-icon"><Layers3 size={16}/></div><div><b>MHGN Treasury</b><small>Research workspace</small></div><ChevronDown size={15}/></div>
      <div className="nav-label">WORKSPACE</div>
      <nav>
        <a className="nav-item active"><Gauge size={17}/> Overview <span className="nav-dot"/></a>
        <a className="nav-item"><Activity size={17}/> Opportunities <span className="nav-count">4</span></a>
        <a className="nav-item"><ArrowLeftRight size={17}/> Strategies</a>
        <a className="nav-item"><Clock3 size={17}/> Execution history</a>
      </nav>
      <div className="nav-label nav-spaced">CONFIGURATION</div>
      <nav>
        <a className="nav-item"><NetworkIcon/> Networks</a>
        <a className="nav-item"><ShieldCheck size={17}/> Risk controls</a>
        <a className="nav-item"><Settings2 size={17}/> Settings</a>
      </nav>
      <div className="sidebar-bottom">
        <div className="security-card"><div className="security-icon"><ShieldCheck size={16}/></div><b>Protected environment</b><p>Simulation only. Live execution is disabled.</p><div className="security-line"><span/></div><small>SECURITY STATUS <strong>ACTIVE</strong></small></div>
        <div className="profile"><div className="avatar">MH</div><div><b>MHGN Operator</b><small>Admin workspace</small></div><MoreHorizontal size={18}/></div>
      </div>
    </aside>

    <main className="main">
      <header className="topbar">
        <div className="top-left"><button className="mobile-menu" onClick={() => setMobileNav(true)}><Menu size={20}/></button><div className="crumb">Workspace <span>/</span> <b>Overview</b></div></div>
        <div className="top-actions"><div className="env-pill"><span/> LOCAL SIMULATION PREVIEW</div><button className="icon-btn" aria-label="Search"><Search size={17}/></button><button className="icon-btn" aria-label="Notifications"><Bell size={17}/><i/></button><div className="top-avatar">MH</div></div>
      </header>

      <div className="content">
        <section className="page-heading">
          <div><div className="eyebrow"><span className="eyebrow-line"/> FLASHLOAN OPERATIONS</div><h1>Execution overview</h1><p>Monitor opportunities, validate routes, and manage your flash-loan strategies.</p></div>
          <div className="heading-actions"><button className="btn btn-quiet" onClick={() => setNotice("Market data refreshed from demo fixtures.")}><RefreshCw size={15}/> Refresh data</button><button className="btn btn-primary" onClick={() => setNotice("New strategy builder is in planning. This dashboard currently uses demo opportunities.")}><Sparkles size={15}/> New strategy</button></div>
        </section>

        <section className="notice-bar"><div className="notice-icon"><Shield size={16}/></div><div><b>Simulation environment</b><span>All activity is simulated locally. No wallet is connected and no live transactions can be sent.</span></div><span className="notice-tag">SAFE MODE</span></section>

        <BaseQuotePanel />
        <BaseCrossVenuePanel />

        <section className="metric-grid">
          <Metric label="Net simulated profit" value="$12,840.65" change="+8.4%" icon={<Activity size={17}/>} note="Across 30 days" />
          <Metric label="Opportunities today" value="24" change="+12.0%" icon={<Zap size={17}/>} note="6 high confidence" />
          <Metric label="Successful simulations" value="94.8%" change="+2.1%" icon={<ShieldCheck size={17}/>} note="Last 100 attempts" />
          <Metric label="Active strategies" value="08" change="3 types" icon={<Layers3 size={17}/>} note="Across 4 networks" />
        </section>

        <section className="overview-grid">
          <div className="panel performance-panel">
            <div className="panel-head"><div><h2>Performance overview</h2><p>Simulated net results over time</p></div><button className="select-chip">Last 30 days <ChevronDown size={14}/></button></div>
            <div className="chart-summary"><strong>$12,840.65</strong><span className="positive"><ArrowUpRight size={14}/> 8.4%</span><small>vs. previous period</small></div>
            <div className="chart-wrap">
              <div className="chart-y"><span>$15k</span><span>$10k</span><span>$5k</span><span>$0</span></div>
              <svg viewBox="0 0 720 190" preserveAspectRatio="none" className="chart">
                <defs><linearGradient id="area" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#6c72f5" stopOpacity=".25"/><stop offset="100%" stopColor="#6c72f5" stopOpacity="0"/></linearGradient></defs>
                {[20,70,120,170].map(y=><line key={y} x1="0" x2="720" y1={y} y2={y} stroke="#242d40" strokeDasharray="4 6"/>)}
                <path d="M0 155 C28 150 42 128 68 137 S112 118 140 128 S184 95 212 110 S255 92 282 101 S325 75 352 89 S398 70 425 79 S470 53 498 68 S542 47 570 59 S610 36 638 47 S685 25 720 20 L720 180 L0 180Z" fill="url(#area)"/>
                <path d="M0 155 C28 150 42 128 68 137 S112 118 140 128 S184 95 212 110 S255 92 282 101 S325 75 352 89 S398 70 425 79 S470 53 498 68 S542 47 570 59 S610 36 638 47 S685 25 720 20" fill="none" stroke="#8186ff" strokeWidth="2.5" vectorEffect="non-scaling-stroke"/>
                <circle cx="720" cy="20" r="5" fill="#9b9fff" stroke="#171d2d" strokeWidth="3"/>
              </svg>
            </div>
            <div className="chart-x"><span>Nov 27</span><span>Dec 03</span><span>Dec 09</span><span>Dec 15</span><span>Dec 21</span><span>Dec 26</span></div>
          </div>
          <div className="panel network-panel">
            <div className="panel-head"><div><h2>Network status</h2><p>Networks in the demo configuration</p></div><button className="more-btn"><MoreHorizontal size={18}/></button></div>
            <div className="network-list">
              {chains.map((c,i)=><div className="network-row" key={c}><div className={`chain-icon chain-${i}`}>{["B","Ξ","A","P"][i]}</div><div className="network-name"><b>{c}</b><small>{["8453","1","42161","137"][i]}</small></div><div className="network-state"><span className="status-dot"/><b>Listed</b></div></div>)}
            </div>
            <div className="network-footer"><span><i/> 4 networks configured</span><button onClick={() => setNotice("Network configuration is read-only in this dashboard preview.")}>Manage <ArrowUpRight size={13}/></button></div>
          </div>
        </section>

        <section className="panel opportunities-panel">
          <div className="panel-head opportunities-head"><div><h2>Opportunity feed <span className="live-count">04</span></h2><p>Demo routes awaiting simulation or review</p></div><div className="table-actions"><button className="select-chip" onClick={() => {setStrategy("All strategies");setChain("All networks")}}><SlidersHorizontal size={14}/> Filters <ChevronDown size={13}/></button><button className="text-action" onClick={() => setNotice("Showing all currently loaded demo opportunities.")}>View all <ArrowUpRight size={14}/></button></div></div>
          <div className="filters"><div className="filter-tabs">{strategies.map(s=><button key={s} onClick={() => setStrategy(s)} className={strategy===s?"chosen":""}>{s}</button>)}</div><select value={chain} onChange={e=>setChain(e.target.value)}><option>All networks</option>{chains.map(c=><option key={c}>{c}</option>)}</select></div>
          <div className="table-scroll"><table><thead><tr><th>OPPORTUNITY</th><th>NETWORK</th><th>LOAN SIZE</th><th>GROSS PROFIT</th><th>EST. COSTS</th><th>NET PROFIT</th><th>CONFIDENCE</th><th>STATUS</th><th/></tr></thead><tbody>
            {visible.map(o=><tr key={o.id}><td><div className="opp-title"><b>{o.strategy}</b><small>{o.id} · {o.route}</small></div></td><td><span className="chain-label">{o.chain}</span></td><td className="numeric">{o.size} <small>{o.asset}</small></td><td className="numeric">{o.gross}</td><td className="numeric muted">{o.costs}</td><td className="numeric positive">{o.net}</td><td><div className="confidence"><span><i style={{width:`${o.score}%`}}/></span><b>{o.score}%</b></div></td><td><span className={`status-tag ${o.status==="Simulation passed"?"passed":o.status==="Needs review"?"review":""}`}>{o.status}</span></td><td><button className="row-action" onClick={()=>setSelected(o)}><MoreHorizontal size={17}/></button></td></tr>)}
            {visible.length===0&&<tr><td colSpan={9} className="empty-row">No opportunities match these filters.</td></tr>}
          </tbody></table></div>
          <div className="table-footer"><span>Showing <b>{visible.length}</b> of 4 opportunities</span><span>Demo market data · Updated just now</span></div>
        </section>

        <section className="bottom-grid">
          <div className="panel strategy-panel">
            <div className="panel-head"><div><h2>Execution controls</h2><p>Choose how opportunities are handled</p></div><span className="mode-status"><span/> SIMULATION ONLY</span></div>
            <div className="mode-switch"><button className={mode==="Manual"?"mode-active":""} onClick={()=>setMode("Manual")}><Eye size={16}/> Manual approval</button><button className={mode==="Automated"?"mode-active":""} onClick={()=>setMode("Automated")}><Bot size={16}/> Automated</button></div>
            <div className="mode-description"><div className="mode-icon">{mode==="Manual"?<Eye size={18}/>:<Bot size={18}/>}</div><div><b>{mode==="Manual"?"Review every opportunity":"Automation policy preview"}</b><p>{mode==="Manual"?"Inspect the route and simulation report before marking an opportunity approved.":"Review the policy limits that would govern automated simulation. Live execution remains disabled."}</p></div></div>
            <div className="control-row"><div><b>{mode==="Manual"?"Require simulation before approval":"Enable automated simulation"}</b><small>{mode==="Manual"?"Approval is unavailable until a local simulation passes.":"Runs the demo policy against loaded opportunities only."}</small></div><button className={`toggle ${automation?"toggle-on":""}`} onClick={()=>{setAutomation(!automation);setNotice(!automation?"Automated simulation preview enabled. No transactions will be sent.":"Automated simulation preview paused.")}} aria-label="Toggle simulation policy"><span/></button></div>
            <div className="policy-foot"><LockKeyhole size={14}/> Live transaction execution is locked in this build.</div>
          </div>
          <div className="panel activity-panel">
            <div className="panel-head"><div><h2>Recent activity</h2><p>Latest engine events</p></div><button className="more-btn"><MoreHorizontal size={18}/></button></div>
            <div className="activity-list">
              <ActivityItem icon={<ShieldCheck size={15}/>} tone="green" title="Simulation completed" detail="USDC / USDT · Ethereum fork" time="2 min ago"/>
              <ActivityItem icon={<Radio size={15}/>} tone="blue" title="New opportunity detected" detail="WETH / USDC · Base" time="8 min ago"/>
              <ActivityItem icon={<Pause size={15}/>} tone="amber" title="Route rejected by risk engine" detail="Slippage exceeded configured limit" time="14 min ago"/>
            </div>
          </div>
        </section>
        <footer className="footer"><span>FLASHLOAN <b>v0.1.0</b></span><span><i/> Dashboard preview active</span><a href="https://github.com/moneyhoardersglobalnetwork/Flashloan" target="_blank" rel="noreferrer">GitHub repository <ExternalLink size={12}/></a></footer>
      </div>
    </main>

    <div className="toast"><span className="toast-pulse"/>{notice}</div>
    {selected&&<div className="modal-backdrop" onClick={()=>setSelected(null)}><div className="review-modal" onClick={e=>e.stopPropagation()}><div className="modal-head"><div><div className="eyebrow">OPPORTUNITY REVIEW · {selected.id}</div><h2>{selected.strategy}</h2></div><button className="icon-btn" onClick={()=>setSelected(null)}><X size={18}/></button></div><p className="modal-route">{selected.route} <span>·</span> {selected.chain}</p><div className="review-stats"><div><small>LOAN SIZE</small><b>{selected.size} {selected.asset}</b></div><div><small>EST. GROSS</small><b>{selected.gross}</b></div><div><small>EST. COSTS</small><b>{selected.costs}</b></div><div><small>EST. NET</small><b className="positive">{selected.net}</b></div></div><div className="simulation-warning"><ShieldCheck size={17}/><span><b>Local simulation only</b><small>Numbers are illustrative demo data. No calldata is generated or sent to a network.</small></span></div><div className="modal-actions"><button className="btn btn-quiet" onClick={()=>simulate(selected)}><Cpu size={15}/> Run simulation</button><button className="btn btn-primary" onClick={()=>approve(selected)} disabled={!simulated.includes(selected.id)}><ShieldCheck size={15}/> Mark approved</button></div></div></div>}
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
