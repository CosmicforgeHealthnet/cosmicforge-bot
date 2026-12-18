import { apiClient } from "./client";

export interface AccountAlert {
  id: number;
  ts: string;
  severity: string;
  message: string;
  acknowledged: boolean | 0 | 1;
}
export async function listAlerts({ signal }: { signal: AbortSignal }) {
  const response = await apiClient.get<{ alerts: AccountAlert[] }>(
    "/api/notifications/alerts",
    { signal, params: { limit: 20, unread_only: false } },
  );
  if (!Array.isArray(response.data.alerts)) throw Error("Invalid alert list");
  return response.data.alerts;
}
export async function markAlert(id: number | "all") {
  if (id === "all")
    await apiClient.post("/api/notifications/alerts/acknowledge-all");
  else await apiClient.post(`/api/notifications/alerts/${id}/acknowledge`);
}
export const testNotification = () =>
  apiClient.post<{ sent_to_devices: number; failed_devices: number }>(
    "/api/notifications/test",
    { title: "CF TradeX", body: "This is a test notification." },
  );
export const telegramLink = () =>
  apiClient.post<{ code: string; deep_link: string }>(
    "/api/notifications/telegram/link/start",
  );
