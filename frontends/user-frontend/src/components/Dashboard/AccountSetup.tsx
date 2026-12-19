import { ArrowRight, Cable, ShieldCheck, Bot, ChevronRight, MonitorCheck, Clock3 } from "lucide-react";
import { Link } from "react-router-dom";
import type { BrokerAccount } from "@/api/client";
import { CatiTrading } from "./CatiTrading";
import "./overview.css";

// Decorative connection paths, independent of price or performance data.
function ConnectionArt() {
  return <div className="connection-art" aria-hidden="true">
    <svg viewBox="0 0 480 240" fill="none">
      <defs>
        <linearGradient id="cx-wire"><stop stopColor="#4587ff" stopOpacity="0"/><stop offset=".47" stopColor="#62acff"/><stop offset="1" stopColor="#485fff" stopOpacity=".4"/></linearGradient>
        <pattern id="cx-dots" width="17" height="17" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#699bff" opacity=".38"/></pattern>
      </defs>
      <rect x="70" width="410" height="240" fill="url(#cx-dots)" />
      {Array.from({ length: 19 }, (_, i) =>
        <path key={i} d={`M-12 ${200-i*7} C115 ${185-i*16} 140 ${27+i*13} 252 ${94+i*2.7} S378 ${263-i*12} 510 ${74-i*7}`} stroke="url(#cx-wire)" strokeWidth="1.15"/>)}
      {[68,90,111].map(r=><circle key={r} cx="264" cy="119" r={r} stroke="#7ea9ff" opacity=".22"/>)}
      <circle cx="264" cy="119" r="56" fill="#0c1a38" stroke="#679fff" strokeWidth="1.3"/>
      <image href="/cx/CX-symbol-on-navy.svg" x="231" y="93" width="66" height="52"/>
      {[[191,67],[328,51],[336,173],[165,169]].map(([x,y])=><g key={x}><circle cx={x} cy={y} r="8" fill="#428cff" opacity=".26"/><circle cx={x} cy={y} r="3" fill="#adceff"/></g>)}
    </svg>
  </div>;
}

export function AccountSetup({ accounts }: { accounts: BrokerAccount[] }) {
  const account = accounts.find(a => ["invalid","error","restricted"].includes(a.status))
    ?? accounts.find(a => a.status === "validating") ?? accounts.find(a => a.status === "draft") ?? accounts[0];
  const pending = account?.status === "validating";
  const draft = account?.status === "draft";
  const name = account?.broker_id === "binance" ? "Binance" : account?.broker_id?.toUpperCase();
  const mode = account?.environment?.toUpperCase();
  const failed = account && ["invalid","error","restricted"].includes(account.status);
  const title = failed ? "Verify your broker account" : pending ? "Verification in progress" :
    draft ? "Finish connecting your broker" : account ? "Review your broker account" : "Connect your first broker";
  const help = failed ? "We couldn’t verify the connection. Review your API credentials and broker permissions, then try again."
    : pending ? "Check the connection status before submitting your credentials again."
    : "Link a broker to see your balances and positions. You can start with a demo account using virtual funds.";
  return <div className="setup-overview">
    <div className="setup-heading"><h1>Trading overview</h1><Link to="/dashboard/backtests">Simulations <ChevronRight size={15}/></Link></div>
    <section className="setup-hero">
      <ConnectionArt/>
      <div className="setup-copy">
        <div className="setup-kicker"><span className={failed ? "needs-check" : ""}/>{account ? [name,mode || "Environment unknown"].join("  /  ") : "Account setup"}</div>
        <h2>{title}</h2><p>{help}</p>
        <Link className="cx-action" to="/dashboard/brokers">{account ? "Review connection" : "Connect broker"} <ArrowRight size={17}/></Link>
      </div>
    </section>
    <div className="setup-grid">
      <section className="setup-steps">
        <h2>Before trading</h2>
        <div><Cable/><div><strong>Connect a broker</strong><p>{failed ? "Verification needs attention" : pending ? "Waiting for verification" : "Choose the account and market"}</p></div><Clock3 size={16}/></div>
        <div><Bot/><div><strong>Configure a bot</strong><p>Choose a strategy and set risk limits.</p></div></div>
        <div><ShieldCheck/><div><strong>Review trading permissions</strong><p>Check the environment and order controls.</p></div></div>
      </section>
      <CatiTrading setup/>
    </div>
    <Link className="setup-footer" to="/dashboard/support"><MonitorCheck size={16}/> Get help with your connection <ArrowRight size={14}/></Link>
  </div>;
}
