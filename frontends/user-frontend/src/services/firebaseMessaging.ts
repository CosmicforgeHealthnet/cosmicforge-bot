/**
 * Firebase Cloud Messaging Service
 * Handles FCM token registration and push notifications
 */

import { apiClient } from "../api/client";
// The backend identifies the owner from the authenticated session cookie.
interface FCMTokenRegistration {
  fcmToken: string;
  deviceId?: string;
  deviceName?: string;
}

export interface Device {
  deviceId: string;
  deviceName: string;
  status: string;
  registeredAt: string;
}

/**
 * Initialize Firebase and request notification permission
 *
 */
export async function initializeFirebaseMessaging(): Promise<string | null> {
  const { initializeApp } = await import("firebase/app");
  const { getMessaging, getToken } = await import("firebase/messaging");
  const { firebaseConfig, vapidPublicKey } = await import("../config/firebase");

  try {
    // Request notification permission
    const permission = await Notification.requestPermission();

    if (permission !== "granted") {
      return null;
    }

    // Initialize Firebase
    const app = initializeApp(firebaseConfig);
    const messaging = getMessaging(app);

    // Get FCM token
    const token = await getToken(messaging, {
      vapidKey: vapidPublicKey,
    });

    return token;
  } catch {
    return null;
  }
}

/**
 * Register FCM token with backend for the logged-in user.
 * Requires an authenticated session; the token is always attached to the caller.
 */
export async function registerFCMToken(
  fcmToken: string,
  deviceName?: string,
): Promise<boolean> {
  try {
    const payload: FCMTokenRegistration = {
      fcmToken,
      deviceName: deviceName || getBrowserDeviceName(),
    };

    await apiClient.post("/api/notifications/token", payload);

    return true;
  } catch {
    return false;
  }
}

/**
 * Get all registered devices for current user
 */
export async function getUserDevices(): Promise<Device[]> {
  const response = await apiClient.get<{ devices: Device[] }>(
    "/api/notifications/tokens",
  );
  if (!Array.isArray(response.data.devices))
    throw Error("Device list unavailable");
  return response.data.devices.map(
    ({ deviceId, deviceName, status, registeredAt }) => ({
      deviceId,
      deviceName,
      status,
      registeredAt,
    }),
  );
}

/**
 * Remove a device token
 */
export async function removeDevice(deviceId: string): Promise<boolean> {
  if (!deviceId || deviceId === "." || deviceId === "..") return false;
  try {
    await apiClient.delete(
      `/api/notifications/token/${encodeURIComponent(deviceId)}`,
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Get browser/device name for identification
 */
function getBrowserDeviceName(): string {
  const ua = navigator.userAgent;
  let browser = "Unknown Browser";
  let os = "Unknown OS";

  // Detect browser
  if (ua.includes("Firefox")) browser = "Firefox";
  else if (ua.includes("Chrome")) browser = "Chrome";
  else if (ua.includes("Safari") && !ua.includes("Chrome")) browser = "Safari";
  else if (ua.includes("Edge")) browser = "Edge";

  // Detect OS
  if (ua.includes("Windows")) os = "Windows";
  else if (ua.includes("Mac")) os = "macOS";
  else if (ua.includes("Linux")) os = "Linux";
  else if (ua.includes("Android")) os = "Android";
  else if (ua.includes("iOS")) os = "iOS";

  return `${browser} on ${os}`;
}

/**
 * Check if push notifications are supported
 */
export function isPushNotificationSupported(): boolean {
  return (
    Boolean(
      import.meta.env.VITE_FIREBASE_API_KEY &&
      import.meta.env.VITE_FIREBASE_VAPID_KEY &&
      import.meta.env.VITE_FIREBASE_PROJECT_ID &&
      import.meta.env.VITE_FIREBASE_SENDER_ID &&
      import.meta.env.VITE_FIREBASE_APP_ID,
    ) &&
    window.isSecureContext &&
    "PushManager" in window &&
    "Notification" in window &&
    "serviceWorker" in navigator
  );
}

/**
 * Get notification permission status
 */
export function getNotificationPermission(): NotificationPermission {
  if (!("Notification" in window)) {
    return "denied";
  }
  return Notification.permission;
}
