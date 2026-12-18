import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  Bot,
  ChartNoAxesCombined,
  Layers,
  LockKeyhole,
  Radio,
  ScanLine,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { CommandBar } from "@/components/Dashboard/CommandBar";

const views = [
  {
    title: "From signal to order",
    icon: Bot,
    steps: ["Signal", "Risk checks", "Order"],
    checks: [
      "Account environment",
      "Market permissions",
      "Capital budget",
      "Deployment approval",
    ],
    text: "A signal can become an order only when the strategy, account and risk checks permit it.",
    link: "/technology",
    action: "Explore CATI",
  },
  {
    title: "Where capital is held",
    icon: Wallet,
    steps: ["Broker", "Balances", "Exposure"],
    checks: [
      "Account currency",
      "Available balance",
      "Margin requirements",
      "Open positions",
    ],
    text: "Check the environment and reporting currency before comparing account balances. Funds remain with your broker.",
    link: "/markets",
    action: "Review market access",
  },
  {
    title: "How results are measured",
    icon: ChartNoAxesCombined,
    steps: ["Fills", "Costs", "Net result"],
    checks: [
      "Reporting period",
      "Closed trades",
      "Trading fees",
      "Equity changes",
    ],
    text: "Reconcile fills and fees with your broker. Changes in account equity can include deposits, withdrawals and open positions.",
    link: "/track-record",
    action: "Read the methodology",
  },
];
const icons = [Radio, Layers, ShieldCheck, ScanLine];
export function Terminal() {
  const [view, setView] = useState(0);
  const data = views[view];
  return (
    <div
      className="terminal"
      id="platform"
      role="region"
      aria-labelledby="workspace-guide-title"
    >
      <h2 className="sr-only" id="workspace-guide-title">
        Interactive workspace guide
      </h2>
      <CommandBar selected={view} preview={setView} />
      <div className="screens">
        <section className="chart" aria-live="polite">
          <h3 className="pair">
            <data.icon color="var(--cf-link)" />
            {data.title}
          </h3>
          <div className="process-map">
            <svg
              viewBox="0 0 640 160"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {Array.from({ length: 15 }, (_, i) => (
                <path
                  key={i}
                  d={`M0 ${10 + i * 10} C180 ${10 + i * 10} 230 80 320 80 S500 ${150 - i * 10} 640 ${150 - i * 10}`}
                  stroke="var(--cf-link)"
                  strokeOpacity={i === 7 ? 1 : 0.32}
                  fill="none"
                />
              ))}
            </svg>
            {data.steps.map((name, i) => {
              const Icon = [Radio, LockKeyhole, Activity][i];
              return (
                <div key={name}>
                  <Icon size={22} />
                  <strong>{name}</strong>
                </div>
              );
            })}
          </div>
          <p>{data.text}</p>
        </section>
        <section className="feed">
          <h3>
            <ShieldCheck size={18} />
            What to verify
          </h3>
          {data.checks.map((label, i) => {
            const Icon = icons[i];
            return (
              <div className="event" key={label}>
                <Icon size={17} />
                {label}
              </div>
            );
          })}
          <Link className="inlineLink" to={data.link}>
            {data.action} <ArrowRight size={16} />
          </Link>
        </section>
      </div>
    </div>
  );
}
