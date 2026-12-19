import { BrowserRouter, Routes, Route } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MarketingProvider } from "@/context/MarketingProvider";
import { ErrorBoundary } from "@/components/System/ErrorBoundary";
import { PageHead } from "@/site/PageHead";
import { publicRoutes } from "@/site/publicRoutes";
const client = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30000 } },
});
export function Site() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={client}>
        <PageHead />
        <MarketingProvider>
          <Routes>
            {publicRoutes}
            <Route
              path="*"
              element={
                <main className="wrap blockSection">
                  <h1>Page not found</h1>
                  <a href="/">CF TradeX home</a>
                </main>
              }
            />
          </Routes>
        </MarketingProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
export default function Website() {
  return (
    <BrowserRouter>
      <Site />
    </BrowserRouter>
  );
}
