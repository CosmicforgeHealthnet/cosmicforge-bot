import {createContext,useContext} from "react";
interface MarketingContextType {
  consent: boolean;
  allow: (value: boolean) => void;
  sessionId: string | null;
  trackEvent: (eventType: string, page: string, metadata?: Record<string,unknown>) => void;
  createPricingIntent: (planId: string) => Promise<string | null>;
}

export const MarketingContext = createContext<MarketingContextType | null>(null);

export const useMarketing = () => {
  const context = useContext(MarketingContext);
  if (!context)
    throw new Error("useMarketing must be used within MarketingProvider");
  return context;
};
