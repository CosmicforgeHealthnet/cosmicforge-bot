import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { listAlerts, markAlert } from "@/api/alerts";

export function NotificationBell() {
  const [isOpen, setIsOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const lastSeen = useRef<number | null>(null);
  const list = useQuery({
    queryKey: ["account-alerts"],
    queryFn: listAlerts,
    refetchInterval: 30000,
    retry: false,
  });
  const mark = useMutation({
    mutationFn: markAlert,
    onSuccess: () => list.refetch(),
  });
  function acknowledge(id: number | "all") {
    // The activated control disappears after a successful acknowledgement.
    trigger.current?.focus();
    mark.mutate(id);
  }
  const alerts = list.data ?? [];
  const unreadCount = alerts.filter((a) => !a.acknowledged).length;
  const latest = alerts[0];
  useEffect(() => {
    if (!latest) return;
    const previous = lastSeen.current;
    lastSeen.current = latest.id;
    if (previous === null || previous >= latest.id || latest.acknowledged)
      return;
    if ("Notification" in window && Notification.permission === "granted") {
      try {
        new Notification("CF TradeX", {
          body: "Sign in to review your account alert.",
          icon: "/cx/CX-app-192.png",
          tag: "alert-" + latest.id,
        });
      } catch {
        /* Some mobile browsers require a service worker. In-app alerts stay visible. */
      }
    }
  }, [latest]);
  const getSeverityColor = (severity: string) => {
    switch (severity?.toUpperCase()) {
      case "CRITICAL":
        return "text-loss";
      case "ERROR":
        return "text-caution";
      case "WARNING":
        return "text-caution";
      default:
        return "text-link";
    }
  };

  return (
    <div
      className="relative"
      onKeyDown={(e) => {
        if (isOpen && e.key === "Escape") {
          setIsOpen(false);
          trigger.current?.focus();
        }
      }}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))
          setIsOpen(false);
      }}
    >
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="p-2 rounded-full text-muted-foreground hover:text-foreground hover:bg-secondary relative transition-colors"
        ref={trigger}
        aria-expanded={isOpen}
        aria-label="Notifications"
        title="Notifications"
      >
        <Bell size={20} />
        {unreadCount > 0 && (
          <span className="absolute top-2 right-2 w-2 h-2 bg-red-500 rounded-full border-2 border-border" />
        )}
      </button>

      {isOpen && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setIsOpen(false)}
          />
          <div role="region" aria-label="Account alerts" className="alert-panel absolute right-0 top-full mt-2 w-80 max-w-[94vw] bg-card border border-border rounded-xl shadow-2xl z-50 overflow-hidden">
            <div className="p-4 border-b border-border flex justify-between items-center bg-secondary">
              <h3 className="font-bold text-foreground">Notifications</h3>
              {unreadCount > 0 && (
                <button
                  disabled={mark.isPending}
                  onClick={() => acknowledge("all")}
                  className="text-xs text-link hover:underline transition-colors"
                >
                  Mark all read
                </button>
              )}
            </div>

            <div className="alert-list max-h-[400px] overflow-y-auto custom-scrollbar">
              {mark.isError && (
                <p role="alert" className="p-3 text-loss">
                  Unable to mark alerts as read. Try again.
                </p>
              )}
              {list.isError ? (
                <button className="p-4" onClick={() => list.refetch()}>
                  Alerts unavailable. Retry
                </button>
              ) : list.isPending && alerts.length === 0 ? (
                <div className="p-8 text-center text-muted-foreground">
                  Loading notifications…
                </div>
              ) : alerts.length === 0 ? (
                <div className="p-8 text-center text-muted-foreground">
                  No notifications yet
                </div>
              ) : (
                alerts.map((alert) => (
                  <div
                    key={alert.id}
                    className={`p-4 border-b border-border hover:bg-secondary transition-colors ${
                      !alert.acknowledged ? "bg-secondary" : ""
                    }`}
                  >
                    <div className="flex justify-between items-start mb-1">
                      <span
                        className={`font-bold text-sm ${getSeverityColor(alert.severity)}`}
                      >
                        {alert.severity}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {new Date(alert.ts).toLocaleString([], {
                          month: "short", day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground mb-2">
                      {alert.message}
                    </p>

                    {!alert.acknowledged && (
                      <button
                        disabled={mark.isPending}
                        onClick={(e) => {
                          e.stopPropagation();
                          acknowledge(alert.id);
                        }}
                        className="text-xs text-link hover:underline"
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="p-2 text-center border-t border-border bg-secondary">
              <span className="text-xs text-muted-foreground">
                {
                  <a href="/dashboard/notifications">
                    Notification preferences
                  </a>
                }
              </span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
