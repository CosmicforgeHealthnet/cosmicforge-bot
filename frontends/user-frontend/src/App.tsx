import { VerificationGate } from "@/components/VerificationGate";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "@/auth/AuthProvider";
import { MarketingProvider } from "@/context/MarketingProvider";
import { ProtectedRoute } from "@/components/Auth/ProtectedRoute";
import { PageHead } from "./site/PageHead";
import { lazy, Suspense } from "react";
import { Information } from "@/site/Information";
import { pages } from "@/site/catalog";
const DashboardLayout = lazy(() =>
  import("@/components/Layout/DashboardLayout").then((m) => ({
    default: m.DashboardLayout,
  })),
);
import { PublicLayout } from "@/components/Layout/PublicLayout";
const Login = lazy(() => import("@/pages/Login"));
const Welcome = lazy(() => import("@/pages/Welcome"));
const VerifyEmail = lazy(() => import("@/pages/VerifyEmail"));
const ForgotPassword = lazy(() => import("@/pages/ForgotPassword"));
const ResetPassword = lazy(() => import("@/pages/ResetPassword"));
import LandingPage from "@/pages/LandingPage";
import Features from "@/pages/Features";
import HowItWorks from "@/pages/HowItWorks";
import Pricing from "@/pages/Pricing";
const SecuritySettings = lazy(() => import("@/pages/SecuritySettings"));
const Notifications = lazy(() => import("@/pages/NotificationSettings"));
const Profile = lazy(() => import("@/pages/Profile"));
const KYCIntro = lazy(() => import("@/pages/KYCIntro"));
const KYCPersonalInfo = lazy(() => import("@/pages/KYCPersonalInfo"));
const KYCIDUpload = lazy(() => import("@/pages/KYCIDUpload"));
const KYCFaceVerification = lazy(() => import("@/pages/KYCFaceVerification"));
const KYCStatus = lazy(() => import("@/pages/KYCStatus"));
const Register = lazy(() => import("@/pages/Register"));
const Setup2FA = lazy(() => import("@/pages/Setup2FA"));
const BrokerConnection = lazy(() => import("@/pages/BrokerConnection"));
const Analytics = lazy(() => import("@/pages/Analytics"));

const Academy = lazy(() => import("@/pages/Academy"));
const Subscription = lazy(() => import("@/pages/Subscription"));
const OnboardingWizard = lazy(() => import("@/pages/OnboardingWizard"));
const AutoPilot = lazy(() => import("@/pages/AutoPilot"));
const Signals = lazy(() => import("@/pages/Signals"));
const MyBots = lazy(() => import("@/pages/MyBots"));
const BotDetails = lazy(() => import("@/pages/BotDetails"));
const EditBot = lazy(() => import("@/pages/EditBot"));
const Support = lazy(() => import("@/pages/Support"));
import Status from "@/pages/Status";
const DeveloperSettings = lazy(() => import("@/pages/DeveloperSettings"));
const PaymentSuccess = lazy(() => import("@/pages/PaymentSuccess"));
const Portfolio = lazy(() => import("@/pages/Portfolio"));
const Dashboard = lazy(() => import("@/pages/Dashboard"));
const BacktestList = lazy(() => import("@/pages/Backtesting/BacktestList"));
const CreateBacktest = lazy(() => import("@/pages/Backtesting/CreateBacktest"));
const BacktestDetails = lazy(
  () => import("@/pages/Backtesting/BacktestDetails"),
);
import RiskDisclosure from "@/pages/legal/RiskDisclosure";
import Terms from "@/pages/legal/Terms";
import Privacy from "@/pages/legal/Privacy";
import TrackRecord from "@/pages/TrackRecord";
import { ErrorBoundary } from "@/components/System/ErrorBoundary";

const queryClient = new QueryClient({
  defaultOptions: {
    // Never queue a user action for automatic execution after reconnecting.
    mutations: { networkMode: "always", retry: false },
    queries: {
      retry: 1,
      staleTime: 30_000,
      refetchOnWindowFocus: false,
    },
  },
});

export function Site() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <Suspense fallback={<p role="status">Loading…</p>}>
          <PageHead />
          <MarketingProvider>
            <AuthProvider>
              <Routes>
                {/* Public Routes */}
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
                      <Route
                        key={path}
                        path={path}
                        element={<Information path={path} />}
                      />
                    ))}
                  <Route path="/login" element={<Login />} />
                  <Route path="/register" element={<Register />} />
                  <Route path="/verify-email" element={<VerifyEmail />} />
                  <Route path="/forgot-password" element={<ForgotPassword />} />
                  <Route path="/reset-password" element={<ResetPassword />} />
                  <Route path="/payment/success" element={<PaymentSuccess />} />
                </Route>

                {/* Protected Dashboard Routes */}
                <Route element={<ProtectedRoute />}>
                  <Route path="/welcome" element={<Welcome />} />
                  <Route path="/setup-2fa" element={<Setup2FA />} />
                  <Route path="/onboarding" element={<OnboardingWizard />} />

                  {/* /admin/* ownership retired from user-frontend.
                    The real admin portal now lives in frontends/admin-frontend. */}

                  <Route path="/dashboard" element={<DashboardLayout />}>
                    <Route index element={<Dashboard />} />

                    {/* Core Features */}
                    <Route path="bots" element={<MyBots />} />
                    <Route path="bots/:id" element={<BotDetails />} />
                    <Route path="bots/:id/edit" element={<EditBot />} />
                    <Route path="auto-pilot" element={<AutoPilot />} />
                    <Route path="signals" element={<Signals />} />

                    {/* Backtesting (Phase 7) */}
                    <Route path="backtests" element={<BacktestList />} />
                    <Route path="backtests/new" element={<CreateBacktest />} />
                    <Route path="backtests/:id" element={<BacktestDetails />} />

                    {/* Marketplace redirect - removed but redirect old links */}
                    <Route
                      path="strategies"
                      element={<Navigate to="/dashboard/auto-pilot" replace />}
                    />
                    <Route
                      path="strategies/*"
                      element={<Navigate to="/dashboard/auto-pilot" replace />}
                    />

                    <Route path="brokers" element={<BrokerConnection />} />
                    <Route path="portfolio" element={<Portfolio />} />
                    <Route path="analytics" element={<Analytics />} />

                    <Route path="academy" element={<Academy />} />
                    <Route path="subscription" element={<Subscription />} />

                    {/* Settings & Profile */}
                    <Route path="security" element={<SecuritySettings />} />
                    <Route path="developer" element={<DeveloperSettings />} />
                    <Route path="support" element={<Support />} />
                    <Route path="notifications" element={<Notifications />} />
                    <Route path="profile" element={<Profile />} />

                    {/* KYC Flow */}
                    <Route path="kyc">
                      <Route index element={<KYCIntro />} />
                      <Route
                        path="personal-info"
                        element={<VerificationGate><KYCPersonalInfo /></VerificationGate>}
                      />
                      <Route path="id-upload" element={<KYCIDUpload />} />
                      <Route
                        path="face-verification"
                        element={<VerificationGate><KYCFaceVerification /></VerificationGate>}
                      />
                      <Route path="status" element={<KYCStatus />} />
                    </Route>
                  </Route>
                </Route>

                {/* Fallback */}
                <Route
                  path="*"
                  element={
                    <main className="wrap blockSection">
                      <h1>Page not found</h1>
                      <a href="/">Return to CF TradeX</a>
                    </main>
                  }
                />
              </Routes>
            </AuthProvider>
          </MarketingProvider>
        </Suspense>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Site />
    </BrowserRouter>
  );
}
