import { LayoutGrid, Wallet, ChartNoAxesCombined } from "lucide-react";
import { Link } from "react-router-dom";

const sections = [
  { name: "Command Center", icon: LayoutGrid, url: "/dashboard" },
  { name: "Portfolio", icon: Wallet, url: "/dashboard/portfolio" },
  { name: "Analytics", icon: ChartNoAxesCombined, url: "/dashboard/analytics" },
];
export function CommandBar({
  selected: active,
  preview,
}: {
  selected: number | string;
  preview?: (i: number) => void;
}) {
  const selected =
    typeof active === "number"
      ? active
      : sections.findIndex((s) => s.url === active);
  if (selected < 0) return null;
  return (
    <nav
      className="toolbar"
      aria-label={preview ? "Workspace guide" : "Trading workspace"}
    >
      <span className="cx-mark" />
      {sections.map(({ name, icon: Icon, url }, i) => {
        const label = (
          <>
            <Icon size={16} />
            {name}
          </>
        );
        return preview ? (
          <button
            key={url}
            onClick={() => preview(i)}
            aria-pressed={i === selected}
          >
            {label}
          </button>
        ) : (
          <Link
            key={url}
            to={url}
            aria-current={i === selected ? "page" : undefined}
          >
            {label}
          </Link>
        );
      })}
      {preview && <small>Interactive guide</small>}
    </nav>
  );
}
