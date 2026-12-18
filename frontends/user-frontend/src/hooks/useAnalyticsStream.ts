/**
 * Analytics Real-Time Updates Hook
 * 
 * Custom React hook for receiving real-time analytics updates via SSE.
 */
import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { hasSessionHint } from '@/api/http';

// The same base every other call uses (the previous variable name was never defined).
const API_BASE_URL = import.meta.env.VITE_API_BASE || 'http://localhost:8000';

/**
 * Hook to establish SSE connection for real-time analytics updates.
 * 
 * Automatically invalidates analytics queries when trade events occur,
 * triggering immediate UI updates without manual refresh.
 * 
 * Events listened to:
 * - POSITION_OPENED: New trade started
 * - POSITION_CLOSED: Trade closed (includes P&L)
 * - TP1_HIT: Take profit 1 hit
 * - ADD_FILLED: Add to position filled
 */
export function useAnalyticsStream() {
    const queryClient = useQueryClient();

    useEffect(() => {
        // Section H 8.4: the session is an httpOnly cookie. EventSource sends it
        // with withCredentials; no token is ever put in the URL (URLs end up in
        // proxy and access logs).
        if (!hasSessionHint() || typeof EventSource === 'undefined') return;

        const eventSource = new EventSource(`${API_BASE_URL}/api/v1/events/stream`, { withCredentials: true });

        let timer: number | undefined;
        const refresh = () => {
            if (timer !== undefined) return;
            timer = window.setTimeout(() => {
                timer = undefined;
                for (const key of ["analytics-overview", "portfolio-summary", "cumulative-pnl-chart", "dashboard-recent-closed-trades",
                    "positions-history", "analytics-trades", "report-detail", "reports-equity-curve",
                    "account-series", "account-drawdown", "account-symbols"]) {
                    void queryClient.invalidateQueries({queryKey:[key]});
                }
            }, 200);
        };
        for (const event of ["connected","POSITION_CLOSED","POSITION_OPENED","TP1_HIT","ADD_FILLED"]) {
            eventSource.addEventListener(event,refresh);
        }

        // Connection error: EventSource reconnects by itself and resumes with Last-Event-ID (Section K3);
        // closing here would defeat that. A refused (401) connection is not retried by the browser.
        eventSource.onerror = () => {
            console.warn('[Analytics Stream] Connection interrupted; the browser reconnects');
        };
        eventSource.addEventListener('auth_revoked', () => eventSource.close());

        // Cleanup on unmount
        return () => {
            window.clearTimeout(timer);
            eventSource.close();
        };
    }, [queryClient]);
}
