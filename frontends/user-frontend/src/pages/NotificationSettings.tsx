import { testNotification, telegramLink } from "@/api/alerts";
import { notify, ask } from "@/components/UI/feedback";
import React, { useState, useEffect } from "react";
import {
  Bell,
  Mail,
  Send,
  Save,
  Check,
  Smartphone,
  Trash2,
} from "lucide-react";
import { apiClient } from "../api/client";
import {
  initializeFirebaseMessaging,
  registerFCMToken,
  getUserDevices,
  type Device,
  removeDevice,
  isPushNotificationSupported,
  getNotificationPermission,
} from "../services/firebaseMessaging";

interface Preference {
  channel: string;
  category: string;
  is_enabled: boolean;
  min_severity: string;
}

interface Endpoint {
  channel: string;
  recipient?: string;
  status: string;
  verified_at?: string;
}

const NotificationSettings: React.FC = () => {
  const [preferences, setPreferences] = useState<Preference[]>([]);
  const [endpoints, setEndpoints] = useState<Endpoint[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [telegramLinkCode, setTelegramLinkCode] = useState("");
  const [telegramDeepLink, setTelegramDeepLink] = useState("");
  const [failed, setFailed] = useState(false);
  const [testing, setTesting] = useState(false);
  const [devicesUnavailable, setDevicesUnavailable] = useState(false);
  const testDevices = async () => {
    if (
      !(await ask(
        "Send a CF TradeX test notification to all your active devices?",
        "Send test",
      ))
    )
      return;
    setTesting(true);
    try {
      const { data } = await testNotification();
      notify(
        `Push service accepted ${data.sent_to_devices} and rejected ${data.failed_devices}. Delivery is not guaranteed.`,
      );
    } catch {
      notify(
        "Test could not be confirmed. Check active devices and try again.",
      );
    } finally {
      setTesting(false);
    }
  };
  const [registeringPush, setRegisteringPush] = useState(false);

  const channels = ["in_app", "email", "telegram", "push"];
  const categories = ["trade", "risk", "system", "marketing"];

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      setFailed(false);
      setLoading(true);
      const [prefsRes, endpointsRes, devicesRes] = await Promise.all([
        apiClient.get("/api/notifications/preferences"),
        apiClient.get("/api/notifications/endpoints"),
        // Only try to fetch devices if user is logged in (implied by this page being protected)
        getUserDevices().catch(() => null),
      ]);

      setPreferences(prefsRes.data.preferences || []);
      setEndpoints(endpointsRes.data.endpoints || []);
      setDevicesUnavailable(!devicesRes);
      setDevices(devicesRes ?? []);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  const togglePreference = (channel: string, category: string) => {
    setPreferences((prev) => {
      const existing = prev.find(
        (p) => p.channel === channel && p.category === category,
      );
      if (existing) {
        return prev.map((p) =>
          p.channel === channel && p.category === category
            ? { ...p, is_enabled: !p.is_enabled }
            : p,
        );
      } else {
        return [
          ...prev,
          { channel, category, is_enabled: true, min_severity: "INFO" },
        ];
      }
    });
  };

  const savePreferences = async () => {
    try {
      setSaving(true);
      await apiClient.put("/api/notifications/preferences", preferences);
      notify("Settings saved successfully!");
    } catch {
      notify("Failed to save settings");
    } finally {
      setSaving(false);
    }
  };

  const startTelegramLink = async () => {
    try {
      const response = await telegramLink();
      setTelegramLinkCode(response.data.code);
      setTelegramDeepLink(response.data.deep_link);
    } catch {
      notify("Could not link Telegram. Try again.");
    }
  };

  const getChannelIcon = (channel: string) => {
    switch (channel) {
      case "in_app":
        return <Bell size={16} />;
      case "email":
        return <Mail size={16} />;
      case "telegram":
        return <Send size={16} />;
      default:
        return null;
    }
  };

  const getPreference = (
    channel: string,
    category: string,
  ): Preference | undefined => {
    return preferences.find(
      (p) => p.channel === channel && p.category === category,
    );
  };

  const getTelegramEndpoint = (): Endpoint | undefined => {
    return endpoints.find((e) => e.channel === "telegram");
  };

  if (failed)
    return (
      <button onClick={loadSettings}>Notifications unavailable. Retry</button>
    );
  if (loading) {
    return <div className="p-8 text-center">Loading...</div>;
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      <h1 className="text-2xl font-semibold">Notification Settings</h1>

      {/* Push Notification Configuration */}
      <div className="bg-card border border-border rounded-xl p-4">
        <h2 className="text-lg font-semibold mb-3 flex items-center gap-2">
          <Smartphone size={20} /> Push Notifications
        </h2>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-medium">Browser Notifications</p>
            <p className="text-sm text-muted-foreground">
              {isPushNotificationSupported()
                ? getNotificationPermission() === "granted"
                  ? "Browser permission granted"
                  : "Not enabled on this device"
                : "Push registration unavailable on this browser or installation"}
            </p>
          </div>

          {isPushNotificationSupported() && (
            <button
              onClick={async () => {
                setRegisteringPush(true);
                try {
                  const token = await initializeFirebaseMessaging();
                  if (token) {
                    // Register the device token for the logged-in user. The backend
                    // takes the user from the authenticated session, never from the client.
                    const registered = await registerFCMToken(token);
                    if (!registered) {
                      notify(
                        "Failed to enable push notifications. Please try again.",
                      );
                      return;
                    }
                    notify(
                      "Browser registered. Use a test notification to check delivery.",
                    );
                    loadSettings();
                  } else {
                    notify(
                      "Failed to enable push notifications. Try again later.",
                    );
                  }
                } catch {
                  notify("Could not register this browser.");
                } finally {
                  setRegisteringPush(false);
                }
              }}
              disabled={registeringPush || devicesUnavailable}
              className="px-4 py-2 rounded border border-border text-link disabled:opacity-60"
            >
              {registeringPush ? "Enabling..." : "Register browser"}
            </button>
          )}
        </div>

        {devicesUnavailable && (
          <button className="text-link underline" onClick={loadSettings}>
            Device list unavailable. Retry
          </button>
        )}
        {devices.length > 0 && (
          <div className="mt-6">
            <h3 className="text-lg font-medium mb-3">Registered devices</h3>
            {devices.some((device) => device.status === "active") && (
              <button
                disabled={testing}
                onClick={testDevices}
                className="text-link underline mb-3"
              >
                Send a test to active devices
              </button>
            )}
            <div className="space-y-2">
              {devices.map((device) => (
                <div
                  key={device.deviceId}
                  className="flex flex-wrap items-center justify-between gap-3 p-3 bg-secondary dark:bg-card rounded"
                >
                  <div className="flex items-center gap-3">
                    <Smartphone size={16} />
                    <div>
                      <p className="font-medium">
                        {device.deviceName} · {device.status}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Added:{" "}
                        {new Date(device.registeredAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={async () => {
                      if (await ask("Remove this device?")) {
                        if (!(await removeDevice(device.deviceId)))
                          notify("Could not remove device");
                        loadSettings();
                      }
                    }}
                    aria-label="Remove device"
                    className="text-loss hover:text-loss"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Telegram Configuration */}
      <div className="bg-card border border-border rounded-xl p-4">
        <h2 className="text-lg font-semibold mb-3 flex items-center gap-2">
          <Send size={20} /> Telegram
        </h2>

        {getTelegramEndpoint()?.verified_at ? (
          <div className="flex items-center gap-2 text-gain">
            <Check size={20} />
            <span>
              Connected since{" "}
              {new Date(getTelegramEndpoint()!.verified_at!).toLocaleString()}
            </span>
          </div>
        ) : (
          <div>
            <button
              onClick={startTelegramLink}
              className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700"
            >
              Connect Telegram
            </button>

            {telegramLinkCode && (
              <div className="mt-4 p-4 bg-blue-500/10 dark:bg-blue-900/20 rounded">
                <p className="font-semibold mb-2">Follow these steps:</p>
                <ol className="list-decimal list-inside space-y-2">
                  <li>
                    Click the link below or search for the bot on Telegram
                  </li>
                  <li>
                    Send the command:{" "}
                    <code className="bg-secondary dark:bg-secondary px-2 py-1 rounded">
                      /start {telegramLinkCode}
                    </code>
                  </li>
                  <li>Wait for confirmation</li>
                </ol>
                <a
                  href={
                    telegramDeepLink.startsWith("https://t.me/")
                      ? telegramDeepLink
                      : undefined
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block mt-4 bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700"
                >
                  Open Telegram
                </a>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Preferences Grid */}
      <div className="bg-card border border-border rounded-xl p-4">
        <h2 className="text-lg font-semibold mb-3">Notification Preferences</h2>

        <div className="overflow-x-auto">
          <div className="grid gap-4 lg:hidden">
            {categories.map((category) => (
              <fieldset
                key={category}
                className="border border-border rounded-xl p-3"
              >
                <legend className="capitalize px-1 font-medium">
                  {category}
                </legend>
                <div className="grid sm:grid-cols-2 gap-2">
                  {channels.map((channel) => (
                    <label
                      key={channel}
                      className="flex flex-wrap items-center justify-between gap-3 min-h-11 gap-2 capitalize"
                    >
                      <span className="flex items-center gap-2">
                        {getChannelIcon(channel)}
                        {channel.replace("_", " ")}
                      </span>
                      <input
                        type="checkbox"
                        className="size-6"
                        disabled={saving}
                        checked={Boolean(
                          getPreference(channel, category)?.is_enabled,
                        )}
                        onChange={() => togglePreference(channel, category)}
                      />
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>
          <table className="hidden lg:table w-full">
            <thead>
              <tr className="border-b dark:border-border">
                <th className="text-left p-3">Category</th>
                {channels.map((channel) => (
                  <th key={channel} className="text-center p-3">
                    <div className="flex items-center justify-center gap-2">
                      {getChannelIcon(channel)}
                      <span className="capitalize">
                        {channel.replace("_", " ")}
                      </span>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {categories.map((category) => (
                <tr key={category} className="border-b dark:border-border">
                  <td className="p-3 font-medium capitalize">{category}</td>
                  {channels.map((channel) => {
                    const pref = getPreference(channel, category);
                    const isEnabled = pref?.is_enabled ?? false;
                    return (
                      <td
                        key={`${channel}-${category}`}
                        className="text-center p-3"
                      >
                        <input
                          type="checkbox"
                          aria-label={category + " " + channel}
                          disabled={saving}
                          checked={Boolean(isEnabled)}
                          onChange={() => togglePreference(channel, category)}
                          className="w-5 h-5"
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-6 flex justify-end">
          <button
            onClick={savePreferences}
            disabled={saving}
            className="bg-green-800 text-white px-6 py-2 rounded hover:bg-green-700 disabled:opacity-50 flex items-center gap-2"
          >
            <Save size={16} />
            {saving ? "Saving..." : "Save Preferences"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default NotificationSettings;
