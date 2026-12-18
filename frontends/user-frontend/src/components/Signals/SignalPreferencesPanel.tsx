import { Bell, Heart, Settings2 } from "lucide-react";
import type { SignalPreferences } from "@/api/signals";

interface SignalPreferencesPanelProps {
  preferences?: SignalPreferences;
  isSaving?: boolean;
  onUpdate: (updates: Partial<SignalPreferences>) => void;
  onRemoveFavorite?: (symbol: string) => void;
  onUnhideSymbol?: (symbol: string) => void;
}

export function SignalPreferencesPanel({
  preferences,
  isSaving = false,
  onUpdate,
  onRemoveFavorite,
  onUnhideSymbol,
}: SignalPreferencesPanelProps) {
  if (!preferences) {
    return (
      <section className="rounded-3xl border border-border bg-card/80 p-4 text-sm text-muted-foreground">
        Loading signal preferences...
      </section>
    );
  }

  const toggle = (key: keyof SignalPreferences) => {
    onUpdate({ [key]: !preferences[key] } as Partial<SignalPreferences>);
  };

  return (
    <fieldset
      disabled={isSaving}
      aria-label="Signal preferences"
      className="min-w-0 rounded-3xl border border-border bg-card/80 p-4"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Settings2 className="h-4 w-4 text-link" />
            Signal preferences
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            These filters affect display only. They do not weaken signal
            generation quality gates.
          </p>
        </div>
        {isSaving && <span className="text-xs text-link">Saving...</span>}
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <label className="rounded-2xl border border-border bg-secondary p-3 text-sm text-foreground">
          <span className="block text-xs uppercase tracking-[0.18em] text-muted-foreground">
            Risk style
          </span>
          <select
            className="mt-2 w-full rounded-xl border border-border bg-card px-3 py-2 text-foreground outline-none"
            value={preferences.risk_style}
            onChange={(event) => onUpdate({ risk_style: event.target.value })}
          >
            <option value="conservative">Conservative</option>
            <option value="balanced">Balanced</option>
            <option value="aggressive">Aggressive</option>
          </select>
        </label>
        <form
          className="rounded-2xl border border-border bg-secondary p-3 text-sm text-foreground"
          onSubmit={(event) => {
            event.preventDefault();
            const value = Number(
              new FormData(event.currentTarget).get("confidence"),
            );
            if (value !== preferences.minimum_confidence)
              onUpdate({ minimum_confidence: value });
          }}
        >
          <label
            htmlFor="confidence"
            className="block text-xs uppercase tracking-[0.18em] text-muted-foreground"
          >
            Minimum confidence
          </label>
          <div className="flex gap-2 mt-2">
            <input
              id="confidence"
              key={preferences.minimum_confidence}
              name="confidence"
              required
              className="min-w-0 flex-1 rounded-xl border border-border bg-secondary px-3 py-2 text-foreground"
              type="number"
              step="any"
              min={50}
              max={95}
              defaultValue={preferences.minimum_confidence}
            />
            <button type="submit" className="text-link font-semibold">
              Apply
            </button>
          </div>
        </form>
        <div className="rounded-2xl border border-border bg-secondary p-3 text-sm text-foreground">
          <span className="block text-xs uppercase tracking-[0.18em] text-muted-foreground">
            Pair mode
          </span>
          <button
            type="button"
            onClick={() => toggle("majors_only")}
            className={`mt-2 rounded-xl border px-3 py-2 text-sm font-semibold ${preferences.majors_only ? "border-cyan-300/30 bg-cyan-300/10 text-link" : "border-border bg-secondary text-muted-foreground"}`}
          >
            {preferences.majors_only
              ? "Majors only enabled"
              : "All eligible pairs"}
          </button>
        </div>
      </div>

      <div className="mt-4 rounded-2xl border border-border bg-secondary p-3">
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
          <Bell className="h-4 w-4 text-link" />
          Notification preferences
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["notifications_enabled", "Notifications enabled"],
            ["notify_new_signal", "New signal"],
            ["notify_signal_invalidated", "Invalidated"],
            ["notify_tp1_hit", "TP1 partial"],
            ["notify_tp2_hit", "TP2 win"],
            ["notify_tp3_hit", "TP3 strong win"],
            ["notify_sl_hit", "Stop loss"],
            ["notify_entry_window_expiring", "Entry window expiring"],
          ].map(([key, label]) => (
            <label
              key={key}
              className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs text-foreground"
            >
              <input
                type="checkbox"
                checked={Boolean(preferences[key as keyof SignalPreferences])}
                onChange={() => toggle(key as keyof SignalPreferences)}
              />
              {label}
            </label>
          ))}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          These settings control in-app signal alerts.
        </p>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <div className="rounded-2xl border border-border bg-secondary p-3">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-foreground">
            <Heart className="h-4 w-4 text-loss" />
            Favorites
          </div>
          {preferences.favorite_symbols.length ? (
            <div className="flex flex-wrap gap-2">
              {preferences.favorite_symbols.map((symbol) => (
                <button
                  key={symbol}
                  type="button"
                  onClick={() => onRemoveFavorite?.(symbol)}
                  className="rounded-full border border-rose-300/20 bg-rose-300/10 px-3 py-1 text-xs font-semibold text-loss"
                >
                  {symbol} ×
                </button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              No favorite symbols yet. Use the heart on a signal card.
            </p>
          )}
        </div>
        <div className="rounded-2xl border border-border bg-secondary p-3">
          <div className="text-sm font-semibold text-foreground">
            Hidden symbols
          </div>
          {preferences.hidden_symbols.length ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {preferences.hidden_symbols.map((symbol) => (
                <button
                  key={symbol}
                  type="button"
                  onClick={() => onUnhideSymbol?.(symbol)}
                  className="rounded-full border border-amber-300/20 bg-amber-300/10 px-3 py-1 text-xs font-semibold text-caution"
                >
                  Show {symbol}
                </button>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-xs text-muted-foreground">
              No hidden symbols.
            </p>
          )}
        </div>
      </div>
    </fieldset>
  );
}
