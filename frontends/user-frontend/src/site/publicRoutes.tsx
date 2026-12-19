import { PublicRedirect } from "./PublicRedirect";
import { Navigate, Route } from "react-router-dom";
import { Information } from "@/site/Information";
import { pages } from "@/site/catalog";
import { PublicLayout } from "@/components/Layout/PublicLayout";
import LandingPage from "@/pages/LandingPage";
import Features from "@/pages/Features";
import HowItWorks from "@/pages/HowItWorks";
import Pricing from "@/pages/Pricing";
import Status from "@/pages/Status";
import RiskDisclosure from "@/pages/legal/RiskDisclosure";
import Terms from "@/pages/legal/Terms";
import Privacy from "@/pages/legal/Privacy";
import TrackRecord from "@/pages/TrackRecord";
export const publicRoutes =
  import.meta.env.VITE_CF_TARGET === "portal" ? (
    <>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      {Object.keys(pages).filter((path) => path !== "/").map((path) => (
        <Route key={path} path={path} element={<PublicRedirect />} />
      ))}
    </>
  ) : (
    <Route element={<PublicLayout />}>
      <Route path="/" element={<LandingPage />} />
      <Route path="/features" element={<Features />} />
      <Route path="/how-it-works" element={<HowItWorks />} />
      <Route path="/pricing" element={<Pricing />} />
      <Route path="/risk-disclosure" element={<RiskDisclosure />} />
      <Route path="/terms" element={<Terms />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route path="/status" element={<Status />} />
      <Route path="/track-record" element={<TrackRecord />} />
      {Object.keys(pages)
        .filter(
          (p) =>
            ![
              "/",
              "/features",
              "/how-it-works",
              "/pricing",
              "/status",
              "/track-record",
              "/terms",
              "/privacy",
              "/risk-disclosure",
            ].includes(p),
        )
        .map((path) => (
          <Route key={path} path={path} element={<Information path={path} />} />
        ))}
    </Route>
  );
