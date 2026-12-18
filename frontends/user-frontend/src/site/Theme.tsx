import { useSyncExternalStore } from "react";
import { Moon, Sun, Monitor } from "lucide-react";
const options = { system: Monitor, light: Sun, dark: Moon };
function subscribe(listener: () => void) {
  window.addEventListener("cx:appearance", listener);
  return () => window.removeEventListener("cx:appearance", listener);
}
export function Appearance() {
  const choice = useSyncExternalStore(
    subscribe,
    () => document.documentElement.dataset.preference || "system",
    () => "system",
  );
  const Icon = options[choice as keyof typeof options] || Monitor;
  return (
    <label className="appearance">
      <Icon size={18} />
      <select
        aria-label="Appearance"
        value={choice}
        onChange={(e) => {
          const value = e.target.value;
          document.documentElement.dataset.preference = value;
          window.dispatchEvent(new Event("cx:appearance"));
          try {
            localStorage.setItem("cx-theme", value);
          } catch {
            /* session only */
          }
        }}
      >
        {Object.keys(options).map((v) => (
          <option key={v} value={v}>
            {v[0].toUpperCase() + v.slice(1)}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Brand() {
  return <span className="cx-logo" role="img" aria-label="CF TradeX" />;
}
