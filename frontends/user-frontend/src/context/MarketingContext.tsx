import {
  createContext,
  useContext,
  useEffect,
  useState,
  ReactNode,
} from "react";
import { api } from "@/api/public";
import { analytics, measure } from "@/site/analytics";
import { pages } from "@/site/catalog";
import { useLocation, useSearchParams } from "react-router-dom";

interface MarketingContextType {
  consent: boolean;
  allow: (value: boolean) => void;
  sessionId: string | null;
  trackEvent: (eventType: string, page: string, metadata?: any) => void;
  createPricingIntent: (planId: string) => Promise<string | null>;
}

const MarketingContext = createContext<MarketingContextType | null>(null);

const STORAGE_KEY = "cosmic_marketing_sid";

export function MarketingProvider({ children }: { children: ReactNode }) {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [searchParams] = useSearchParams();

  const { pathname } = useLocation();
  const [consent, setConsent] = useState(false);
  function allow(value: boolean) {
    setConsent(value);
    if (!value) analytics(false);
    if (!value) setSessionId(null);
    try {
      localStorage.setItem("cx-analytics", value ? "yes" : "no");
      if (!value) localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* No persistent storage */
    }
  }
  useEffect(() => {
    try {
      if (localStorage.getItem("cx-analytics") === "yes") allow(true);
    } catch {
      /* optional */
    }
  }, []);
  // Initialize tracking session
  useEffect(() => {
    const publicView = !!pages[pathname] || pathname === "/register";
    analytics(consent && publicView);
    if (!consent || !publicView) return;
    let canceled = false;
    const initSession = async () => {
      // Check if we already have a session
      let sid = localStorage.getItem(STORAGE_KEY);

      // If manual ref/utm params exist, we might want to start a new session or update?
      // For now, simpler: if no session, create one.
      if (!sid) {
        try {
          const params: any = {
            landing_page: window.location.pathname,
          };

          const referrer =
            document.referrer && new URL(document.referrer).hostname;
          if (
            referrer &&
            /(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|search\.yahoo\.com)$/.test(
              referrer,
            ) &&
            !searchParams.has("utm_source")
          ) {
            params.utm_source = referrer;
            params.utm_medium = "organic";
          }
          // Harvest UTMs
          [
            "utm_source",
            "utm_medium",
            "utm_campaign",
            "utm_content",
            "utm_term",
            "ref",
            "aff_broker",
          ].forEach((key) => {
            const val = searchParams.get(key);
            if (val) {
              if (key === "ref") params.ref_code = val;
              else if (key === "aff_broker") params.aff_broker = val;
              else params[key] = val; // utm keys match interface
            }
          });

          const res = await api.createMarketingSession(params);
          if (canceled) return;
          sid = res.session_id;
          localStorage.setItem(STORAGE_KEY, sid);
        } catch (err) {
          console.error("Failed to init marketing session", err);
          return; // Fail gracefully
        }
      }

      setSessionId(sid);

      measure("page_view", pathname);
      if (pathname === "/register") measure("begin_registration", pathname);
      api.trackEvent({
        session_id: sid,
        event_type: "page_view",
        page: window.location.pathname,
      });
    };

    initSession().catch(() => {});
    return () => {
      canceled = true;
    };
  }, [searchParams, consent, pathname]);

  const trackEvent = (eventType: string, page: string, metadata?: any) => {
    if (!consent || !sessionId) return;
    measure(eventType, page);
    api.trackEvent({
      session_id: sessionId,
      event_type: eventType,
      page: page,
      metadata,
    });
  };

  const createPricingIntent = async (planId: string) => {
    if (!sessionId) return null;
    try {
      const res = await api.createPricingIntent({
        marketing_session_id: sessionId,
        plan_id: planId,
      });
      return res.intent_id;
    } catch (err) {
      console.error(err);
      return null;
    }
  };

  return (
    <MarketingContext.Provider
      value={{ consent, allow, sessionId, trackEvent, createPricingIntent }}
    >
      {children}
    </MarketingContext.Provider>
  );
}

export const useMarketing = () => {
  const context = useContext(MarketingContext);
  if (!context)
    throw new Error("useMarketing must be used within MarketingProvider");
  return context;
};
