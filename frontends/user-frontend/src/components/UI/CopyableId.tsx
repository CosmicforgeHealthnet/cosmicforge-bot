import { useEffect, useState } from "react";
import { Copy, Check } from "lucide-react";

interface CopyableIdProps {
  id: string;
  label?: string;
  className?: string;
  maxLength?: number;
}

export function CopyableId({
  id,
  label,
  className = "",
  maxLength = 12,
}: CopyableIdProps) {
  const [result, setResult] = useState<{ value: string; copied: boolean }>();
  const current = result?.value === id ? result : undefined;
  useEffect(() => {
    if (!result) return;
    const timeout = window.setTimeout(() => setResult(undefined), 5000);
    return () => window.clearTimeout(timeout);
  }, [result]);

  const copy = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(id);
      setResult({ value: id, copied: true });
    } catch {
      setResult({ value: id, copied: false });
    }
  };

  if (!id) return <span className="text-xs text-muted-foreground">{label} unavailable</span>;
  const length = Math.floor(maxLength / 2);
  const displayId =
    id.length > maxLength ? id.slice(0, length) + "…" + id.slice(-length) : id;
  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-1">
      <button
        type="button"
        disabled={!id}
        onClick={copy}
        title={id}
        className={`inline-flex max-w-full items-center gap-1.5 px-2 py-1 min-h-7 rounded bg-muted/40 border border-border/50 hover:text-link ${className}`}
      >
        <span className="min-w-0 text-xs break-all">
          <span className="sr-only">Copy </span>
          {label && <span className="text-muted-foreground font-medium">{label} </span>}
          <span className="font-mono">{displayId}</span>
        </span>
        {current?.copied ? (
          <Check size={14} className="text-gain shrink-0" />
        ) : (
          <Copy size={14} className="shrink-0" />
        )}
      </button>
      <span className="text-xs break-all" role="status">
        {current &&
          (current.copied ? (
            "Copied"
          ) : (
            <>
              Clipboard unavailable. Select to copy{" "}
              <span className="select-all font-mono">{id}</span>
            </>
          ))}
      </span>
    </span>
  );
}
