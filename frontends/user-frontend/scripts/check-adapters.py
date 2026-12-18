"""Refuse every adapter request in memory. Never contact an API, even on failure."""
import re
import subprocess
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

source = """
import {api, apiClient} from "./src/api/client";
import * as signals from "./src/api/signals";
import {ReportsAPI as reports} from "./src/api/reports";
import {BacktestAPI as runs} from "./src/api/backtest";
import * as legal from "./src/api/legal";
import {getPublicStatus} from "./src/api/status";
import {getTrackRecordIndex} from "./src/api/trackRecord";
import {refreshAccessToken} from "./src/api/http";
import {registerFCMToken, removeDevice, getUserDevices} from "./src/services/firebaseMessaging";
import * as alerts from "./src/api/alerts";
const id = "fixture";
window.externalWrite = () => apiClient.post('https://unrelated.invalid/denied');
window.cases = {
  "GET /api/notifications/tokens": () => getUserDevices(),
  "POST /api/notifications/token": () => registerFCMToken("synthetic-test-device", "fixture"),
  "DELETE /api/notifications/token/{device_id}": () => removeDevice(id),
  "POST /api/v1/auth/forgot-password": () => api.forgotPassword("review@example.test"),
  "POST /api/v1/auth/resend-verification": () => api.resendVerification('review@example.test'),
  "POST /api/v1/auth/refresh": () => refreshAccessToken(),
  "POST /api/v1/auth/sessions/revoke": () => api.revokeSession(id),
  "GET /api/v1/analytics/export": () => api.exportAnalytics('ALL','csv'),
  "GET /api/analytics/export/pdf": () => api.exportAnalytics("ALL","overview"),
  "GET /api/v1/analytics/equity-curve": () => reports.getEquityCurve(),
  "GET /api/analytics/overview": () => api.getAnalyticsOverview(),
  "GET /api/analytics/benchmarks": () => api.getAnalyticsBenchmarks(),
  "GET /api/analytics/positions/history": () => api.getPositionHistory(),
  "GET /api/analytics/positions/history/export": () => api.exportCompletedTrades(),
  "GET /api/analytics/reconciliation": () => api.getReconciliation(),
  "POST /api/v1/brokers/connect": () => api.startBrokerConnection({}),
  "POST /api/v1/brokers/{account_id}/credentials": () => api.submitBrokerCredentials(id,{}),
  "POST /api/v1/brokers/{account_id}/test": () => api.testSavedBridge(id),
  "POST /api/v1/brokers/{account_id}/validate": () => api.validateBrokerConnection(id),
  "POST /api/v1/brokers/{account_id}/disconnect": () => api.disconnectBrokerAccount(id),
  "GET /api/v1/brokers/{account_id}": () => api.brokerDetail(id),
  "DELETE /api/v1/brokers/{account_id}": () => api.deleteBrokerAccount(id),
  "GET /api/v1/brokers/{account_id}/summary": () => api.getBrokerSummary(id),
  "POST /api/v1/brokers/test-connection": () => api.testBrokerConnection({}),
  "POST /api/v1/brokers/ibkr/link/start": () => api.linkBroker('ibkr'),
  "GET /api/v1/brokers/{account_id}/transfer-settings": () => api.getTransferSettings(id),
  "PUT /api/v1/brokers/{account_id}/transfer-settings": () => api.updateTransferSettings(id,{}),
  "GET /api/v1/brokers/{account_id}/internal-transfers/{transfer_id}": () => api.transferEvents(id,id),
  "POST /api/v1/brokers/{account_id}/internal-transfers/reconcile": () => api.reconcileTransfers(id),
  "GET /api/v1/brokers/{account_id}/market-status": () => api.getMarketStatus(id),
  "POST /api/v1/brokers/{account_id}/market-discovery/sync": () => api.syncInstruments(id),
  "GET /api/v1/reports/drawdown/max": () => reports.getMaxDrawdown(),
  "GET /api/v1/reports/stats/by-symbol": () => reports.getSymbolPerformance(),
  "GET /api/v1/reports/stats/time-series": () => reports.getTimeSeriesPerformance(),
  "GET /public/home": () => api.getPublicHome(),
  "GET /public/features": () => api.getPublicFeatures(),
  "GET /public/how-it-works": () => api.getPublicHowItWorks(),
  "POST /public/session": () => api.createMarketingSession({}),
  "POST /public/track": () => api.trackEvent({}),
  "POST /public/pricing/intent": () => api.createPricingIntent({}),
  "DELETE /kyc/documents/{doc_id}": () => api.kycDeleteDocument(id),
  "POST /api/billing/subscription/manage": () => api.manageSubscription('cancel'),
  "GET /api/v1/auto-pilot/bots": () => api.getAutoPilotBots(),
  "POST /api/v1/auto-pilot/deploy": () => api.deployBot({}),
  "GET /api/v1/markets/availability": () => api.getMarketAvailability(),
  "GET /api/v1/public/track-record": () => getTrackRecordIndex(),
  "GET /api/v1/cati/runtime/status": () => api.runtimeEvidence(),
  "GET /api/v1/cati/bots/{bot_id}/status": () => api.getCatiBotStatus(id),
  "GET /api/v1/cati/bots/{bot_id}/positions": () => api.getCatiBotPositions(id),
  "GET /api/v1/cati/bots/{bot_id}/trades": () => api.getCatiBotTrades(id),
  "GET /api/v1/cati/bots/{bot_id}/summary": () => api.getCatiBotSummary(id),
  "GET /api/v1/cati/bots/{bot_id}/equity": () => api.getCatiBotEquity(id),
  "GET /api/v1/cati/bots/{bot_id}/events": () => api.getCatiBotEvents(id),
  "GET /api/legal/documents/{doc_id}": () => legal.getPublishedVersion(id),
  "POST /api/legal/accept": () => legal.acceptDocuments([]),
  "GET /api/public/status": () => getPublicStatus(),
  "GET /api/portfolio/summary": () => api.getPortfolioSummary(),
  "GET /api/portfolio/transactions": () => api.getPortfolioTransactions(),
  "GET /api/notifications/alerts": () => alerts.listAlerts({signal:new AbortController().signal}),
  "POST /api/notifications/alerts/{alert_id}/acknowledge": () => alerts.markAlert(12),
  "POST /api/notifications/alerts/acknowledge-all": () => alerts.markAlert('all'),
  "POST /api/notifications/telegram/link/start": () => alerts.telegramLink(),
  "POST /api/notifications/test": () => alerts.testNotification(),
  "GET /api/signals/active": () => signals.getActiveSignals(),
  "GET /api/signals/history": () => signals.getSignalHistory(),
  "GET /api/signals/preferences": () => signals.getSignalPreferences(),
  "PUT /api/signals/preferences": () => signals.updateSignalPreferences({}),
  "POST /api/signals/preferences/favorites/{symbol}": () => signals.addFavoriteSignalSymbol(id),
  "DELETE /api/signals/preferences/favorites/{symbol}": () => signals.removeFavoriteSignalSymbol(id),
  "POST /api/signals/preferences/hidden/{symbol}": () => signals.hideSignalSymbol(id),
  "DELETE /api/signals/preferences/hidden/{symbol}": () => signals.unhideSignalSymbol(id),
  "GET /api/signals/performance": () => signals.getSignalPerformance(),
  "GET /api/signals/{signal_id}": () => signals.getSignalDetail(id),
  "POST /api/v1/backtests/{run_id}/cancel": () => runs.cancel(id),
  "GET /api/v1/backtests/{run_id}/export": () => runs.downloadExport(id),
  "POST /api/v1/bot-instances/{instance_id}/start": () => api.startBotInstance(id),
  "POST /api/v1/bot-instances/{instance_id}/pause": () => api.pauseBotInstance(id),
  "POST /api/v1/bot-instances/{instance_id}/stop": () => api.stopBotInstance(id),
  "POST /api/v1/bot-instances/{instance_id}/archive": () => api.archiveBotInstance(id),
  "GET /api/v1/bot-instances/{instance_id}/effective-policy": () => api.getBotDailyLossPolicy(id),
  "GET /api/v1/bot-instances/{instance_id}/engine-status": () => api.getBotEngineStatus(id),
  "PATCH /api/v1/bot-instances/{instance_id}": () => api.updateBotInstance(id,{}),
  "DELETE /api/v1/bot-instances/{instance_id}": () => api.deleteBotInstance(id),
};
"""
compiled = subprocess.run([
    "node_modules/.bin/esbuild", "--bundle", "--loader=js", "--platform=browser",
    '--define:import.meta.env.VITE_API_BASE="/review-api"', "--alias:@=./src", "--define:import.meta.env={}",
    "--log-level=error",
], input=source, text=True, stdout=subprocess.PIPE, check=True)

origin = "http://127.0.0.1:3009"
requests = []
failed = []
bootstrap = False


def refusal(route):
    req = route.request
    if req.url == origin + "/":
        return route.fulfill(content_type="text/html", body="<title>Isolated adapter checks</title>")
    requests.append(req)
    if bootstrap and req.url == origin + "/review-api/api/v1/auth/csrf":
        return route.fulfill(json={"csrf_token": "isolated"})
    return route.fulfill(status=403, json={"detail": "Review unavailable"})


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    page = browser.new_page(service_workers="block")
    page.context.route("**/*", refusal)
    page.goto(origin)
    page.evaluate("localStorage.setItem('cf_session','1')")
    page.add_script_tag(content=compiled.stdout)
    for expression in ["window.externalWrite()", "window.cases['POST /api/notifications/test']()"]:
        requests.clear()
        assert page.evaluate("() => " + expression + ".then(() => false, () => true)")
        assert all(req.method=="GET" and req.url.endswith("/auth/csrf") for req in requests)
    print("Blocked foreign origin and missing CSRF before mutation")
    bootstrap = True
    for op in page.evaluate("Object.keys(window.cases)"):
        requests.clear()
        outcome = page.evaluate("""async op => {
          try {
            const result = await window.cases[op]()
            if (result === false || result?.success === false || result?.data_available === false ||
                ['error','rejected','unavailable'].includes(result?.status)) return 'refused'
            return 'resolved'
          } catch (e) {return e instanceof TypeError ? e.message : 'refused'}
        }""", op)
        method, path = op.split()
        if path.endswith('/notifications/token'):
            assert requests.pop(0).url == origin + "/review-api/api/v1/auth/csrf"
            print("PASS GET /api/v1/auth/csrf")
        pattern = re.sub(r"{[^}]+}", "(?:fixture|12)", path)
        try:
            assert len(requests) == 1, len(requests)
            req = requests[0]
            assert req.url.startswith(origin + "/review-api/") and "authorization" not in req.headers
            assert not re.search("token=|password=|secret=|isolated", req.url, re.I)
            assert method == req.method and re.fullmatch("/review-api" + pattern, urlsplit(req.url).path), req.url
            # Anonymous endpoints exempted by core/session_cookies.py.
            public_auth = {"/api/v1/auth/resend-verification", "/api/v1/auth/forgot-password"}
            if method != "GET" and not path.startswith("/public/") and path not in public_auth:
                assert req.headers.get("x-csrf-token") == "isolated", "missing CSRF"
            assert outcome == "refused", outcome
            print("PASS", op)
        except AssertionError as error:
            print("FAIL", op, error, outcome)
            failed.append(op)
    browser.close()
assert not failed, len(failed)
