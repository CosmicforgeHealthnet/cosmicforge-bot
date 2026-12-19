import { useState } from "react";
import {
  UserCheck,
  Link2,
  SlidersHorizontal,
  Bot,
  Activity,
  ChartNoAxesCombined,
  Check,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/public";
import { steps } from "@/site/catalog";
const symbols = [
  UserCheck,
  Link2,
  SlidersHorizontal,
  Bot,
  Activity,
  ChartNoAxesCombined,
];
export function Journey() {
  const [current, go] = useState(0);
  const Icon = symbols[current];
  const { data } = useQuery({
    queryKey: ["public_how_it_works"],
    queryFn: api.getPublicHowItWorks,
  });
  const copy = data?.["how_it_works.steps"];
  const step = steps[current];
  return (
    <div className="journey">
      <div>
        {steps.map(([name, description], i) => {
          const extra =
            Array.isArray(copy) &&
            copy.find((s) => s.step === i + 1 && s.title === name)?.description;
          return (
            <button
              key={name}
              aria-pressed={current === i}
              onClick={() => go(i)}
            >
              <span>0{i + 1}</span>
              <div>
                <b>{name}</b>
                <p>{typeof extra === "string" ? extra : description}</p>
              </div>
            </button>
          );
        })}
      </div>
      <div className="stage" key={current} aria-live="polite">
        <Icon size={58} strokeWidth={1.4} />
        <small>Step 0{current + 1} / 06 · Example</small>
        <h3>{step[0]}</h3>
        {step.slice(2).map((s) => (
          <div key={s}>
            <Check size={16} />
            {s}
          </div>
        ))}
        <button className="inlineLink" onClick={() => go((current + 1) % 6)}>
          {current === 5 ? "Start again" : "Next step"} →
        </button>
      </div>
    </div>
  );
}
export default function HowItWorks() {
  return (
    <section className="wrap blockSection">
      <div className="kicker">How it works</div>
      <h1>From setup to supervision</h1>
      <h2 className="sr-only">Account setup and deployment steps</h2>
      <Journey />
    </section>
  );
}
