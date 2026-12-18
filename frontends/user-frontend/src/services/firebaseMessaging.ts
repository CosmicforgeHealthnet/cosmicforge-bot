/**
 * Firebase Cloud Messaging Service
 * Handles FCM token registration and push notifications
 */

import { apiClient } from '../api/client';
import type { MessagePayload } from 'firebase/messaging';

// Firebase SDK installed


// The backend takes the owner of the token from the authenticated session
// (Authorization header added by apiClient). No user id is sent by the client.
interface FCMTokenRegistration {
    fcmToken: string;
    deviceId?: string;
    deviceName?: string;
}

interface Device {
    deviceId: string;
    deviceName: string;
    token: string;
    status: string;
    registeredAt: string;
}

/**
 * Initialize Firebase and request notification permission
 * 
 */
export async function initializeFirebaseMessaging(): Promise<string | null> {
    const { initializeApp } = await import('firebase/app');
    const { getMessaging, getToken } = await import('firebase/messaging');
    const { firebaseConfig, vapidPublicKey } = await import('../config/firebase');

    try {
        // Request notification permission
        const permission = await Notification.requestPermission();

        if (permission !== 'granted') {
            return null;
        }

        // Initialize Firebase
        const app = initializeApp(firebaseConfig);
        const messaging = getMessaging(app);

        // Get FCM token
        const token = await getToken(messaging, {
            vapidKey: vapidPublicKey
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
    deviceName?: string
): Promise<boolean> {
    try {
        const payload: FCMTokenRegistration = {
            fcmToken,
            deviceName: deviceName || getBrowserDeviceName()
        };

        await apiClient.post('/api/notifications/token', payload);

        return true;

    } catch {
        return false;
    }
}

/**
 * Get all registered devices for current user
 */
export async function getUserDevices(): Promise<Device[]> {
    try {
        const response = await apiClient.get('/api/notifications/tokens');
        return response.data.devices || [];
    } catch {
        return [];
    }
}

/**
 * Remove a device token
 */
export async function removeDevice(deviceId: string): Promise<boolean> {
    try {
        await apiClient.delete(`/api/notifications/token/${deviceId}`);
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
    let browser = 'Unknown Browser';
    let os = 'Unknown OS';

    // Detect browser
    if (ua.includes('Firefox')) browser = 'Firefox';
    else if (ua.includes('Chrome')) browser = 'Chrome';
    else if (ua.includes('Safari') && !ua.includes('Chrome')) browser = 'Safari';
    else if (ua.includes('Edge')) browser = 'Edge';

    // Detect OS
    if (ua.includes('Windows')) os = 'Windows';
    else if (ua.includes('Mac')) os = 'macOS';
    else if (ua.includes('Linux')) os = 'Linux';
    else if (ua.includes('Android')) os = 'Android';
    else if (ua.includes('iOS')) os = 'iOS';

    return `${browser} on ${os}`;
}

/**
 * Check if push notifications are supported
 */
export function isPushNotificationSupported(): boolean {
    return Boolean(import.meta.env.VITE_FIREBASE_API_KEY && import.meta.env.VITE_FIREBASE_VAPID_KEY && import.meta.env.VITE_FIREBASE_PROJECT_ID && import.meta.env.VITE_FIREBASE_SENDER_ID && import.meta.env.VITE_FIREBASE_APP_ID) && 'Notification' in window && 'serviceWorker' in navigator;
}

/**
 * Get notification permission status
 */
/**
 * Listen for foreground messages
 */
export async function onForegroundMessage(callback: (payload: MessagePayload) => void) {
    try {
        const { getMessaging, onMessage } = await import('firebase/messaging');
        const { initializeApp } = await import('firebase/app');
        const { firebaseConfig } = await import('../config/firebase');

        // Initialize Firebase (idempotent)
        const app = initializeApp(firebaseConfig);
        const messaging = getMessaging(app);

        return onMessage(messaging, (payload: MessagePayload) => {
            callback(payload);
        });
    } catch {
        return null; // Return null instead of function if failed
    }
}


export function getNotificationPermission(): NotificationPermission {
    if (!('Notification' in window)) {
        return 'denied';
    }
    return Notification.permission;
}

export default {
    initializeFirebaseMessaging,
    registerFCMToken,
    getUserDevices,
    removeDevice,
    isPushNotificationSupported,
    getNotificationPermission,
    onForegroundMessage
};
