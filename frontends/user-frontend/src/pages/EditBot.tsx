import { ask } from "@/components/UI/feedback";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import { useForm,useWatch } from "react-hook-form";
import { ArrowLeft, Save, AlertTriangle } from "lucide-react";
import { useEffect } from "react";

interface EditBotForm {
  allocation_type: string;
  allocation_value: number;
  capital_allocation: number;
  capital_allocation_type: string;
  // Daily loss limit as % of account equity; empty = inherit the risk profile default.
  daily_loss_limit_pct: string;
}

export default function EditBot() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const {
    data: bot,
    isLoading: isBotLoading,
    error,
  } = useQuery({
    queryKey: ["bot", id],
    queryFn: () => api.getBotDetails(id!),
    enabled: !!id,
  });

  const { data: dailyLossPolicy } = useQuery({
    queryKey: ["bot-daily-loss-policy", id],
    queryFn: () => api.getBotDailyLossPolicy(id!),
    enabled: !!id,
  });

  const {
    register,
    handleSubmit,
    setValue,
    reset,
    control,
    formState: { errors, isDirty, dirtyFields },
  } = useForm<EditBotForm>();
  const dailyLossInput = useWatch({control,name:"daily_loss_limit_pct"});

  // Watch allocation type to update helper text or validation label
  const allocationType = useWatch({control,name:"allocation_type"});
  const capitalAllocation = useWatch({control,name:"capital_allocation"});
  const capitalAllocationType = useWatch({control,name:"capital_allocation_type"});

  useEffect(() => {
    if (bot && !isDirty) {
      // Set Allocation Settings
      reset({
        allocation_type: bot.allocation_type || "fixed_amount",
        allocation_value: bot.allocation_value,
        capital_allocation: bot.capital_allocation ?? NaN,
        capital_allocation_type: bot.capital_allocation_type || "fixed_amount",
        daily_loss_limit_pct:
          bot.daily_loss_limit_pct != null
            ? String(+(bot.daily_loss_limit_pct * 100).toFixed(4))
            : "",
      });
    }
  }, [bot, reset, isDirty]);

  const mutation = useMutation({
    // Only persisted, editable bot configuration is sent.
    mutationFn: (data: EditBotForm) =>
      api.updateBotInstance(id!, {
        ...(dirtyFields.allocation_type || dirtyFields.allocation_value
          ? {
              allocation_type: data.allocation_type,
              allocation_value: data.allocation_value,
            }
          : {}),
        ...(dirtyFields.capital_allocation_type ||
        dirtyFields.capital_allocation
          ? {
              capital_allocation_type: data.capital_allocation_type,
              capital_allocation: data.capital_allocation,
            }
          : {}),
        ...(dirtyFields.daily_loss_limit_pct
          ? {
              daily_loss_limit_pct: data.daily_loss_limit_pct.trim()
                ? Number(data.daily_loss_limit_pct) / 100
                : null,
            }
          : {}),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bot", id] });
      queryClient.invalidateQueries({
        queryKey: ["bot-daily-loss-policy", id],
      });
      navigate(`/dashboard/bots/${id}`);
    },
  });

  const leave = async () => {
    if (
      !isDirty ||
      (await ask("Discard unsaved configuration changes?", "Discard"))
    )
      navigate(`/dashboard/bots/${id}`);
  };
  const onSubmit = async (data: EditBotForm) => {
    if (!bot || !isDirty || mutation.isPending) return;
    const changes = [];
    if (dirtyFields.capital_allocation || dirtyFields.capital_allocation_type)
      changes.push(
        `Budget ${bot.capital_allocation ?? "—"} ${bot.capital_allocation_type ?? ""} → ${data.capital_allocation} ${data.capital_allocation_type}`,
      );
    if (dirtyFields.allocation_type || dirtyFields.allocation_value)
      changes.push(
        `Position ${bot.allocation_value} ${bot.allocation_type} → ${data.allocation_value} ${data.allocation_type}`,
      );
    if (dirtyFields.daily_loss_limit_pct)
      changes.push(
        `Daily loss ${bot.daily_loss_limit_pct == null ? "inherited" : bot.daily_loss_limit_pct * 100 + "%"} → ${data.daily_loss_limit_pct ? data.daily_loss_limit_pct + "%" : "inherited"}`,
      );
    if (
      await ask(
        `Apply changes to ${bot.name || bot.id} (${bot.mode})? ${changes.join(". ")}`,
        "Save changes",
      )
    )
      mutation.mutate(data);
  };

  if (isBotLoading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500" />
      </div>
    );
  }

  if (error || !bot) {
    return (
      <div className="text-center py-12">
        <AlertTriangle className="w-12 h-12 text-loss mx-auto mb-4" />
        <h3 className="text-xl font-bold text-foreground mb-2">
          Bot not found
        </h3>
        <button
          onClick={() => navigate("/dashboard/bots")}
          className="mt-4 px-4 py-2 bg-secondary rounded-lg text-foreground"
        >
          Back to Dashboard
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center gap-4 mb-6">
        <button
          onClick={leave}
          aria-label="Back to bot"
          className="p-2 hover:bg-secondary rounded-lg text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-2xl font-bold text-foreground">
          Edit Bot Configuration
        </h1>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
        {/* General Settings */}
        <div className="bg-card border border-border rounded-xl p-6 space-y-4">
          <h2 className="text-lg font-semibold text-foreground mb-4">
            General Settings
          </h2>

          <div className="space-y-2">
            <p>Bot · {bot.name || bot.strategy_id}</p>
            <p className="text-muted-foreground text-sm">
              Name and execution mode are read-only here.
            </p>
          </div>
        </div>

        {/* Capital Deployment & Trade Size */}
        <div className="bg-card border border-border rounded-xl p-6 space-y-6">
          <h2 className="text-lg font-semibold text-foreground">
            Capital & Sizing
          </h2>

          {/* Total Budget */}
          <div className="space-y-2">
            <label className="text-sm text-muted-foreground">
              Total Capital Budget
            </label>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <select
                  aria-label="capital allocation type"
                  {...register("capital_allocation_type")}
                  className="w-full bg-secondary border border-border rounded-lg px-4 py-2 text-foreground focus:outline-none focus:border-purple-500/50"
                >
                  <option value="fixed_amount">Fixed Amount (USDT)</option>
                  <option value="percent_balance">% of Balance</option>
                </select>
              </div>
              <div className="relative">
                <input
                  type="number"
                  step={
                    capitalAllocationType === "percent_balance" ? "1" : "10"
                  }
                  aria-label="capital allocation"
                  {...register("capital_allocation", {
                    valueAsNumber: true,
                    required:
                      dirtyFields.capital_allocation_type ||
                      dirtyFields.capital_allocation
                        ? "Enter a value"
                        : false,
                    validate: (value) => {
                      if (capitalAllocationType === "percent_balance") {
                        if (value <= 0 || value > 100)
                          return "Must be between 0% and 100%";
                      } else {
                        if (value < 50) return "Minimum capital is $50";
                      }
                      return true;
                    },
                  })}
                  className="w-full bg-secondary border border-border rounded-lg px-4 py-2 text-foreground focus:outline-none focus:border-purple-500/50"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">
                  {capitalAllocationType === "percent_balance" ? "%" : "USDT"}
                </span>
              </div>
            </div>
            {errors.capital_allocation && (
              <span className="text-loss text-xs">
                {errors.capital_allocation.message}
              </span>
            )}
            <p className="text-xs text-muted-foreground">
              Maximum capital needed for this bot's positions.
            </p>
          </div>

          <div className="border-t border-border pt-4">
            <h3 className="text-md font-medium text-foreground mb-4">
              Trade Amount per Position
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm text-muted-foreground">Type</label>
                <select
                  aria-label="allocation type"
                  {...register("allocation_type")}
                  className="w-full bg-secondary border border-border rounded-lg px-4 py-2 text-foreground focus:outline-none focus:border-purple-500/50"
                >
                  <option value="fixed_amount">Fixed Amount (USDT)</option>
                  <option value="percent_balance">% of Balance</option>
                </select>
              </div>
              <div className="space-y-2">
                <label className="text-sm text-muted-foreground">Value</label>
                <div className="relative">
                  <input
                    type="number"
                    step={allocationType === "percent_balance" ? "0.1" : "1"}
                    aria-label="allocation value"
                    {...register("allocation_value", {
                      valueAsNumber: true,
                      required: "Enter a value",
                      min: { value: 0.1, message: "Must be greater than 0" },
                    })}
                    className="w-full bg-secondary border border-border rounded-lg px-4 py-2 text-foreground focus:outline-none focus:border-purple-500/50"
                  />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">
                    {allocationType === "percent_balance" ? "%" : "USDT"}
                  </span>
                </div>
                {errors.allocation_value && (
                  <span className="text-loss text-xs">
                    {errors.allocation_value.message}
                  </span>
                )}
              </div>
            </div>
            {/* Dynamic Helper Text */}
            <div className="mt-2 text-xs text-muted-foreground">
              {allocationType === "fixed_amount" && (
                <span className="block mb-1">
                  Margin per trade: the position size is this amount × leverage.
                  A trade whose loss at its stop would exceed your per-trade
                  risk limit is refused, never resized.
                </span>
              )}
              {/* Helpful text based on combinations */}
              {capitalAllocationType === "percent_balance" && (
                <span className="text-link block mb-1">
                  Bot budget tracks {capitalAllocation}% of your account
                  balance.
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Daily Loss Limit */}
        <div className="bg-card border border-border rounded-xl p-6 space-y-3">
          <h2 className="text-lg font-semibold text-foreground">
            Daily Loss Limit
          </h2>
          <div className="relative">
            <input
              type="number"
              step="0.1"
              placeholder="Use risk profile default"
              aria-label="daily loss limit pct"
              {...register("daily_loss_limit_pct", {
                validate: (value) =>
                  !value?.trim() ||
                  parseFloat(value) > 0 ||
                  "Must be a positive percentage, or empty for the profile default",
              })}
              className="w-full bg-secondary border border-border rounded-lg px-4 py-2 text-foreground focus:outline-none focus:border-purple-500/50"
            />
            <span className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">
              %
            </span>
          </div>
          {errors.daily_loss_limit_pct && (
            <span className="text-loss text-xs">
              {errors.daily_loss_limit_pct.message}
            </span>
          )}
          <p className="text-xs text-muted-foreground">
            {dailyLossInput?.trim()
              ? `Custom limit: ${dailyLossInput}% of day-opening account equity.`
              : dailyLossPolicy
                ? `Inherited risk profile default: ${+(dailyLossPolicy.risk_profile_default_pct * 100).toFixed(4)}% of day-opening account equity.`
                : "Inherited from the risk profile."}
          </p>
          {dailyLossInput?.trim() && (
            <button
              type="button"
              onClick={() =>
                setValue("daily_loss_limit_pct", "", { shouldDirty: true })
              }
              className="text-xs text-link hover:text-link"
            >
              Remove custom limit (use risk profile default)
            </button>
          )}
        </div>

        {mutation.isError && (
          <div className="text-loss text-sm">
            {(mutation.error as Error).message}
          </div>
        )}

        <div className="flex justify-end gap-3 pt-4">
          <button
            type="button"
            onClick={leave}
            className="px-6 py-2 bg-transparent text-muted-foreground hover:text-foreground transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!isDirty || mutation.isPending}
            className="flex items-center gap-2 px-6 py-2 bg-primary text-white rounded-lg hover:bg-purple-600 disabled:opacity-50 transition-all font-medium"
          >
            {mutation.isPending ? (
              <div className="w-4 h-4 border-2 border-border border-t-white rounded-full animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            Save Changes
          </button>
        </div>
      </form>
    </div>
  );
}
