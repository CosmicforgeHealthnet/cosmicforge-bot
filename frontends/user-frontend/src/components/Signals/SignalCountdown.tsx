import { useEffect, useState } from "react";
import { Timer } from "lucide-react";

interface SignalCountdownProps {
  expiresAt?: string | null;
  status?: string;
}

function secondsUntil(expiresAt?: string | null): number {
  if (!expiresAt) return 0;
  const expires = new Date(expiresAt).getTime();
  if (Number.isNaN(expires)) return 0;
  return Math.max(0, Math.floor((expires - Date.now()) / 1000));
}

function formatDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

function terminalCopy(status?: string): { title: string; body: string } {
  if (status === "CANCELLED")
    return { title: "Signal cancelled", body: "Do not enter." };
  if (["TP1_HIT", "TP2_HIT", "TP3_HIT"].includes(status || ""))
    return {
      title: "Target reached",
      body: "Do not enter on a historical signal.",
    };
  if (
    !["ACTIVE", "PENDING_ENTRY", "EXPIRED", "SL_HIT", "INVALIDATED"].includes(
      status || "",
    )
  )
    return {
      title: "Entry unavailable",
      body: "Status unconfirmed. Do not enter.",
    };
  if (status === "INVALIDATED") {
    return {
      title: "Signal invalidated",
      body: "Signal invalidated — do not enter.",
    };
  }
  if (status === "SL_HIT") {
    return { title: "Stop loss hit", body: "Stop loss hit — signal closed." };
  }
  return {
    title: "Entry window expired",
    body: "Entry window expired — do not enter.",
  };
}

export function SignalCountdown({ expiresAt, status }: SignalCountdownProps) {
  return (
    <Countdown
      key={expiresAt + "-" + status}
      expiresAt={expiresAt}
      status={status}
    />
  );
}
function Countdown({ expiresAt, status }: SignalCountdownProps) {
  const [timeLeft, setTimeLeft] = useState(() => secondsUntil(expiresAt));
  const terminal = status !== "ACTIVE" && status !== "PENDING_ENTRY";
  useEffect(() => {
    if (!expiresAt || terminal || !secondsUntil(expiresAt)) return;

    const timer = window.setInterval(() => {
      const remaining = secondsUntil(expiresAt);
      setTimeLeft(remaining);
      if (!remaining) window.clearInterval(timer);
    }, 1000);

    return () => window.clearInterval(timer);
  }, [expiresAt, terminal]);

  if (terminal || timeLeft <= 0) {
    const copy = terminalCopy(status);
    return (
      <div className="text-sm text-muted-foreground">
        <div className="font-semibold text-muted-foreground">{copy.title}</div>
        {<div className="mt-1 text-xs text-caution">{copy.body}</div>}
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/20 bg-cyan-400/10 px-3 py-1 text-sm text-link">
      <Timer className="h-4 w-4" />
      <span>Entry window remaining {formatDuration(timeLeft)}</span>
    </div>
  );
}
