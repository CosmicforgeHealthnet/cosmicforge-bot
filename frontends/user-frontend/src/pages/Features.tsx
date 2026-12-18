import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { Terminal } from "@/site/Terminal";
import {
  Bot,
  Radio,
  Link2,
  ShieldCheck,
  Wallet,
  ChartNoAxesCombined,
} from "lucide-react";
const tools = [
  [
    Bot,
    "Bot deployment",
    "Review your mode, exchange account and risk profile before starting CATI.",
  ],
  [
    Radio,
    "Trading intelligence",
    "Trace a signal through strategy evaluation and check whether it resulted in an order.",
  ],
  [
    Link2,
    "Exchange connectivity",
    "Keep your account at the exchange and connect with a restricted API key.",
  ],
  [
    ShieldCheck,
    "Risk controls",
    "Limit capital allocation, position size and new entries after daily losses.",
  ],
  [
    Wallet,
    "Portfolio monitoring",
    "Review open positions and exposure while your bot is running.",
  ],
  [
    ChartNoAxesCombined,
    "Performance analytics",
    "Compare realized outcomes with trading activity. Check fees and drawdown alongside returns.",
  ],
] as const;
export function Tools() {
  const { data } = useQuery({
    queryKey: ["public_features"],
    queryFn: api.getPublicFeatures,
  });
  const list = data?.["features.list"];
  return (
    <div className="tiles">
      {tools.map(([Icon, name, description]) => {
        const copy =
          Array.isArray(list) &&
          list.find((item) => item.title === name)?.description;
        return (
          <article key={name}>
            <Icon />
            <h3>{name}</h3>
            <p>{typeof copy === "string" ? copy : description}</p>
          </article>
        );
      })}
    </div>
  );
}
export default function Features() {
  return (
    <section className="wrap blockSection">
      <div className="kicker">Product</div>
      <h1>Trading command center</h1>
      <p>
        Switch between the bot activity feed, portfolio exposure and execution
        analytics in this interactive example.
      </p>
      <Terminal />
      <Tools />
    </section>
  );
}
