# User API coverage
Mounted user service methods, excluding admin namespaces. See BASELINE.md for the starting point. The audit follows imports from main.tsx, including lazy routes, and matches request methods and normalized paths to the service schema. Line references are relative to src. The evidence column includes likely consumers by symbol plus manual reviews for aliases and dynamic routes.

|Evidence level|What was checked|
|---|---|
|Local|An isolated user service returned success in the browser exercise. Authentication used local mail capture. KYC used synthetic files and stopped at pending review.|
|Fixture|A browser exercise covered the binding with a simulated response or refusal. No external provider confirmation.|
|Refusal|The adapter issued the expected method and path in an isolated browser. Protected writes sent CSRF and a simulated 403 did not report success. No provider or positive-path assertion.|
|Blocked|A concrete server, scope, authority or safety gap prevents end-to-end use.|
|Superseded|A separate supported operation covers the workflow.|
|Service|Infrastructure, privileged, provider or connector traffic.|

These categories describe evidence per operation and do not certify every business outcome. In particular, browser styling and anonymous redirects alone never promote an operation to Local. Review remote authentication forwarding, request scope, monetary precision and provider evidence in staging.

|Operation|Handler|Feature|Status|Evidence or constraint|
|---|---|---|---|---|
| GET /api/v1/monitoring/system-health | get_system_health | monitoring | Service | Administrator, provider, connector or infrastructure |
| GET /api/v1/monitoring/system-metrics | get_system_metrics | monitoring | Service | Administrator, provider, connector or infrastructure |
| GET /api/v1/monitoring/bots-overview | get_bots_overview | monitoring | Service | Administrator, provider, connector or infrastructure |
| GET /api/v1/monitoring/activity-events | get_activity_events | monitoring | Service | Administrator, provider, connector or infrastructure |
| POST /api/v1/auth/register | register | auth | Local | api/client.ts:857 → AuthProvider |
| POST /api/v1/auth/verify-email | verify_email | auth | Local | api/client.ts:878 → VerifyEmail |
| POST /api/v1/auth/resend-verification | resend_verification | auth | Refusal | api/client.ts:888 → VerifyEmail |
| POST /api/v1/auth/login | login | auth | Local | api/client.ts:839 → AuthProvider |
| GET /api/v1/auth/csrf | csrf_token | auth | Fixture | api/http.ts, double-submit CSRF bootstrap |
| POST /api/v1/auth/refresh | refresh | auth | Refusal | api/http.ts single-flight cookie refresh |
| POST /api/v1/auth/logout | logout | auth | Local | api/client.ts:920 |
| GET /api/v1/auth/sessions | list_sessions | auth | Local | api/client.ts:988 → DeviceManagement · Service omits current-session indicator |
| DELETE /api/v1/auth/sessions/{session_id} | revoke_session | auth | Superseded | Session UI uses POST sessions/revoke |
| POST /api/v1/auth/forgot-password | forgot_password | auth | Local | api/client.ts:898 → ForgotPassword |
| POST /api/v1/auth/reset-password | reset_password | auth | Local | api/client.ts:908 → ResetPassword |
| GET /api/v1/auth/me | get_me | auth | Local | api/client.ts:928 → AuthProvider, SecuritySettings |
| PATCH /api/v1/auth/me | update_me | auth | Local | api/client.ts:939 → Profile · API takes display name in query string. Require log redaction or body contract |
| POST /api/v1/auth/logout-all | logout_all | auth | Local | api/client.ts:983 → DeviceManagement |
| POST /api/v1/auth/2fa/setup | setup_2fa | auth | Local | api/client.ts:950 → TwoFA |
| POST /api/v1/auth/2fa/verify | verify_2fa_setup | auth | Local | api/client.ts:959 → TwoFA |
| POST /api/v1/auth/2fa/disable | disable_2fa | auth | Local | api/client.ts:971 → SecuritySettings |
| POST /api/v1/auth/sessions/revoke | revoke_session_by_id | auth | Refusal | api/client.ts:996 → DeviceManagement |
| GET /api/v1/analytics/overview | get_overview | analytics | Superseded | Use /api/analytics/overview for scoped filtering. Old proxy forwards Authorization only |
| GET /api/v1/analytics/leaderboard | get_leaderboard | analytics | Blocked | Global analytics defaults to a shared account. No owner-specific publication contract |
| GET /api/v1/analytics/calibration | get_calibration | analytics | Blocked | Global analytics defaults to a shared account. No owner-specific publication contract |
| GET /api/v1/analytics/export | export_analytics | analytics | Fixture | api/client.ts exportAnalytics → Analytics · file routing only. Confirm cookie forwarding and contents in staging |
| GET /api/v1/analytics/equity-curve | proxy_equity_curve | analytics | Refusal | api/reports.ts:290 → EquityCurve |
| GET /api/v1/analytics/equity-latest | proxy_equity_latest | analytics | Fixture | api/client.ts:1559 → ReportExplorer |
| GET /api/v1/analytics/tax-report | get_tax_report | analytics | Superseded | ReportsAPI.getTaxReport uses the same execution-based service. The old bot filter is ignored downstream |
| GET /api/analytics/overview | get_analytics_overview | analytics | Refusal | api/client.ts:1519 → AnalyticsOverview |
| GET /api/analytics/trades | get_analytics_trades | analytics | Fixture | api/client.ts:1547 → TradesTable |
| GET /api/analytics/equity-curve | get_equity_curve | analytics | Fixture | api/client.ts:1582 → ReportExplorer |
| GET /api/analytics/drawdown | get_drawdown | analytics | Fixture | api/client.ts:1593 → ReportExplorer |
| GET /api/analytics/benchmarks | get_benchmarks | analytics | Refusal | api/client.ts:1602 → Benchmarks |
| GET /api/analytics/export/pdf | export_analytics_pdf | analytics | Fixture | api/client.ts exportAnalytics → Analytics · file routing only. Confirm cookie forwarding and contents in staging |
| GET /api/analytics/positions/history | get_positions_history | analytics | Refusal | api/client.ts:1936 → AdvancedDashboard, CompletedTrades, CumulativePnlChart |
| GET /api/analytics/positions/history/export | export_positions_history_csv | analytics | Refusal | api/client.ts:1962 → CompletedTrades |
| GET /api/analytics/reconciliation | get_reconciliation | analytics | Refusal | api/client.ts:1571 → AdvancedDashboard |
| GET /api/v1/brokers/catalog | get_catalog | brokers | Fixture | api/client.ts:1275 → BrokerConnection |
| GET /api/v1/brokers/accounts | get_accounts | brokers | Fixture | api/client.ts:1283 → AccountReports, AdvancedDashboard, AutoPilot |
| POST /api/v1/brokers/connect | start_connection | brokers | Refusal | api/client.ts:1291 → BrokerConnection |
| POST /api/v1/brokers/{account_id}/credentials | submit_credentials | brokers | Refusal | api/client.ts:1317 → BrokerConnection |
| POST /api/v1/brokers/{account_id}/test | test_broker_connection | brokers | Refusal | api/client.ts testSavedBridge → BrokerConnection. Saved bridge test only |
| POST /api/v1/brokers/{account_id}/validate | validate_connection | brokers | Refusal | api/client.ts:1332 → BrokerConnection |
| POST /api/v1/brokers/{account_id}/disconnect | disconnect_broker | brokers | Refusal | api/client.ts:1343 → BrokerConnection |
| GET /api/v1/brokers/{account_id} | get_account_detail | brokers | Refusal | api/client.ts:1380 → MultiAssetPanel |
| DELETE /api/v1/brokers/{account_id} | delete_broker | brokers | Refusal | api/client.ts:1354 → BrokerConnection |
| GET /api/v1/brokers/{account_id}/summary | get_summary | brokers | Refusal | api/client.ts:1363 → BrokerConnection, Portfolio |
| POST /api/v1/brokers/test-connection | test_connection_endpoint | brokers | Refusal | api/client.ts:1414 → BrokerConnection |
| POST /api/v1/brokers/ibkr/link/start | start_ibkr_link | brokers | Refusal | api/client.ts dynamic brokerId link. Provider authorization untested |
| POST /api/v1/brokers/ibkr/link/callback | ibkr_link_callback | brokers | Service | Administrator, provider, connector or infrastructure |
| GET /api/v1/brokers/{account_id}/transfer-capabilities | transfer_capabilities | brokers | Fixture | api/client.ts:1378 → MultiAssetPanel |
| GET /api/v1/brokers/{account_id}/wallets | broker_wallets | brokers | Fixture | api/client.ts:1395 → MultiAssetPanel |
| GET /api/v1/brokers/{account_id}/transfer-settings | get_transfer_settings | brokers | Refusal | api/client.ts:1399 → MultiAssetPanel |
| PUT /api/v1/brokers/{account_id}/transfer-settings | put_transfer_settings | brokers | Refusal | api/client.ts:1401 → MultiAssetPanel |
| POST /api/v1/brokers/{account_id}/internal-transfers | create_internal_transfer | brokers | Fixture | api/client.ts:1409 → MultiAssetPanel |
| GET /api/v1/brokers/{account_id}/internal-transfers | list_internal_transfers | brokers | Fixture | api/client.ts:1405 → MultiAssetPanel |
| POST /api/v1/brokers/{account_id}/capital-transfer-plan | plan_capital_transfer | brokers | Fixture | api/client.ts:1403 → MultiAssetPanel |
| GET /api/v1/brokers/{account_id}/internal-transfers/{transfer_id} | get_internal_transfer | brokers | Refusal | api/client.ts:1390 → MultiAssetPanel |
| POST /api/v1/brokers/{account_id}/internal-transfers/reconcile | reconcile_internal_transfers | brokers | Refusal | api/client.ts:1397 → MultiAssetPanel |
| GET /api/v1/brokers/{account_id}/market-status | broker_market_status | brokers | Refusal | api/client.ts getMarketStatus → MultiAssetPanel |
| POST /api/v1/brokers/{account_id}/market-discovery/sync | broker_market_discovery_sync | brokers | Refusal | api/client.ts:1376 → MultiAssetPanel |
| GET /api/v1/reports/pnl/realized | proxy_realized_pnl | reports | Fixture | api/reports.ts:250 |
| GET /api/v1/reports/pnl/unrealized | proxy_unrealized_pnl | reports | Fixture | api/reports.ts:254 |
| GET /api/v1/reports/pnl/total | proxy_total_pnl | reports | Fixture | api/reports.ts:258 |
| GET /api/v1/reports/pnl/breakdown | proxy_pnl_breakdown | reports | Fixture | api/reports.ts:262 |
| GET /api/v1/reports/stats/summary | proxy_trade_summary | reports | Fixture | api/reports.ts:272 |
| GET /api/v1/reports/drawdown/current | proxy_current_drawdown | reports | Fixture | api/reports.ts:298 |
| GET /api/v1/reports/drawdown/max | proxy_max_drawdown | reports | Refusal | api/reports.ts:294 → AccountReports |
| GET /api/v1/reports/tax/report/{tax_year} | proxy_tax_report | reports | Fixture | api/reports.ts:308 → TaxReportExport |
| GET /api/v1/reports/tax/export/{tax_year}/csv | proxy_tax_export_csv | reports | Fixture | api/reports.ts dynamic format. Validate content and tax year in staging |
| GET /api/v1/reports/tax/export/{tax_year}/json | proxy_tax_export_json | reports | Fixture | api/reports.ts dynamic format. Validate content and tax year in staging |
| GET /api/v1/reports/tax/export/{tax_year}/pdf | proxy_tax_export_pdf | reports | Fixture | api/reports.ts dynamic format. Validate content and tax year in staging |
| GET /api/v1/reports/benchmark/sharpe-ratio | proxy_sharpe_ratio | reports | Fixture | api/reports.ts:334 |
| GET /api/v1/reports/stats/win-rate | proxy_stats_win_rate | reports | Fixture | api/reports.ts:268 |
| GET /api/v1/reports/stats/best-worst | proxy_stats_best_worst | reports | Fixture | api/reports.ts:276 |
| GET /api/v1/reports/stats/by-symbol | proxy_stats_by_symbol | reports | Refusal | api/reports.ts:280 → AccountReports |
| GET /api/v1/reports/stats/time-series | proxy_stats_time_series | reports | Refusal | api/reports.ts:284 → AccountReports |
| GET /api/v1/reports/drawdown/periods | proxy_drawdown_periods | reports | Fixture | api/reports.ts:302 |
| GET /api/v1/reports/benchmark/available | proxy_benchmark_available | reports | Fixture | api/reports.ts:326 |
| GET /api/v1/reports/benchmark/comparison | proxy_benchmark_comparison | reports | Fixture | api/reports.ts:330 |
| GET /public/home | get_home_content_public_home_get | public | Refusal | api/client.ts:1009 → LandingPage |
| GET /public/features | get_features_content_public_features_get | public | Refusal | api/client.ts:1015 → Features |
| GET /public/how-it-works | get_how_it_works_content_public_how_it_wor | public | Refusal | api/client.ts:1021 → HowItWorks |
| GET /public/pricing | get_pricing_data_public_pricing_get | public | Local | api/client.ts:1027 → Pricing, Register |
| POST /public/session | create_marketing_session_public_session_po | public | Refusal | api/client.ts:1033 → MarketingProvider |
| POST /public/track | track_event_public_track_post | public | Refusal | api/client.ts:1043 → MarketingProvider |
| POST /public/pricing/intent | create_pricing_intent_public_pricing_inten | public | Refusal | api/client.ts:1051 → MarketingProvider |
| GET /kyc/requirements | get_kyc_requirements_kyc_requirements_get | kyc | Local | api/client.ts:1088 → KYCIntro · api/client.ts:1089 → KYCIntro |
| POST /kyc/start | start_kyc_case_kyc_start_post | kyc | Local | api/client.ts:1098 → KYCIntro |
| GET /kyc/status | get_kyc_status_kyc_status_get | kyc | Local | api/client.ts:1107 → KYCIntro |
| GET /kyc/checklist | get_kyc_checklist_kyc_checklist_get | kyc | Local | api/client.ts:1115 → KYCIDUpload, KYCIntro, KYCStatus |
| GET /kyc/personal-info | get_personal_info_kyc_personal_info_get | kyc | Local | api/client.ts:1148 → KYCPersonalInfo |
| POST /kyc/personal-info | submit_personal_info_kyc_personal_info_pos | kyc | Local | api/client.ts:1133 → KYCPersonalInfo |
| POST /kyc/documents/upload-url | request_upload_url_kyc_documents_upload_ur | kyc | Local | api/client.ts:1161 → KYCIDUpload |
| POST /kyc/documents/confirm | confirm_document_upload_kyc_documents_conf | kyc | Local | api/client.ts:1176 → KYCIDUpload |
| GET /kyc/documents | list_documents_kyc_documents_get | kyc | Local | api/client.ts:1218 → KYCIDUpload |
| DELETE /kyc/documents/{doc_id} | delete_document_kyc_documents__doc_id__del | kyc | Refusal | api/client.ts:1213 → KYCIDUpload |
| PUT /kyc/documents/upload/{file_ref} | upload_document_file_kyc_documents_upload_ | kyc | Local | Server-issued signed upload URL → KYCIDUpload, KYCFaceVerification |
| GET /kyc/documents/download/{file_ref} | download_document_file_kyc_documents_downl | kyc | Blocked | KYC list returns presence flags without a reusable file reference. Never infer it |
| POST /kyc/face/start | start_face_verification_kyc_face_start_pos | kyc | Local | api/client.ts:1228 → KYCFaceVerification |
| POST /kyc/face/complete | complete_face_verification_kyc_face_comple | kyc | Local | api/client.ts:1245 → KYCFaceVerification |
| POST /kyc/submit | submit_kyc_for_review_kyc_submit_post | kyc | Local | api/client.ts:1260 → KYCStatus |
| POST /kyc/review | submit_review_decision_kyc_review_post | kyc | Service | Administrator, provider, connector or infrastructure |
| GET /api/billing/plans | get_plans | billing | Local | api/client.ts:1446 → Subscription |
| POST /api/billing/checkout | create_checkout | billing | Fixture | api/client.ts:1453 → Subscription |
| POST /api/billing/webhook | billing_webhook | billing | Service | Administrator, provider, connector or infrastructure |
| GET /api/billing/checkout-status | get_checkout_status | billing | Fixture | api/client.ts:1470 → PaymentSuccess |
| GET /api/billing/subscription | get_subscription | billing | Local | api/client.ts:1483 → Subscription |
| GET /api/billing/history | get_billing_history | billing | Local | api/client.ts:1491 → Subscription |
| POST /api/billing/subscription/manage | manage_subscription | billing | Refusal | api/client.ts:1499 → Subscription · api/billingPortal.ts:6 → Subscription |
| GET /api/onboarding/state | get_state | onboarding | Local | api/onboarding.ts:46 → OnboardingWizard |
| POST /api/onboarding/step | save_step | onboarding | Local | api/onboarding.ts:52 → OnboardingWizard |
| POST /api/onboarding/complete | complete_onboarding | onboarding | Local | api/onboarding.ts:64 → OnboardingWizard |
| GET /api/onboarding/strategies | get_strategies | onboarding | Local | api/onboarding.ts:58 → StrategyStep |
| GET /api/onboarding/next-steps | get_next_steps | onboarding | Local | api/onboarding.ts:70 → SummaryStep |
| POST /api/v1/auto-pilot/preview | preview_deployment | auto-pilot | Fixture | api/client.ts:1673 → CatiDeployment |
| GET /api/v1/auto-pilot/bots | list_bots | auto-pilot | Refusal | api/client.ts:1703 → MyBots |
| POST /api/v1/auto-pilot/deploy | deploy | auto-pilot | Refusal | api/client.ts:1652 → AutoPilot · api/client.ts:1689 → CatiDeployment |
| GET /api/v1/markets/availability | market_availability | markets | Refusal | api/client.ts:1724 → CatiDeployment |
| GET /api/v1/public/track-record | track_record | public | Refusal | api/trackRecord.ts getTrackRecordIndex → TrackRecord |
| GET /api/v1/events/stream | stream_events | events | Fixture | hooks/useAnalyticsStream.ts, hooks/useBotEventStream.ts |
| GET /api/v1/cati/runtime/status | runtime_status | cati | Refusal | api/client.ts:1386 → MultiAssetPanel |
| GET /api/v1/cati/runtime/dashboard | runtime_dashboard | cati | Fixture | components/Dashboard/CatiTrading.tsx:576 → AccountEquity, AccountReports, AdvancedDashboard |
| GET /api/v1/cati/bots/{bot_id}/status | bot_status | cati | Refusal | api/client.ts:1714 → CatiBotPanel |
| GET /api/v1/cati/bots/{bot_id}/positions | bot_positions | cati | Refusal | api/client.ts:1716 → CatiBotPanel |
| GET /api/v1/cati/bots/{bot_id}/trades | bot_trades | cati | Refusal | api/client.ts:1718 → CatiBotPanel |
| GET /api/v1/cati/bots/{bot_id}/summary | bot_summary | cati | Refusal | api/client.ts:1719 → CatiBotPanel |
| GET /api/v1/cati/bots/{bot_id}/equity | bot_equity | cati | Refusal | api/client.ts:1720 → AccountEquity |
| GET /api/v1/cati/bots/{bot_id}/events | bot_events | cati | Refusal | api/client.ts:1722 → CatiBotPanel |
| GET /api/legal/documents | get_current_documents | legal | Local | api/legal.ts getCurrentDocuments |
| GET /api/legal/documents/{doc_id} | get_document_version | legal | Refusal | api/legal.ts getPublishedVersion → LegalDocumentView |
| GET /api/legal/eligibility/{country_code} | get_country_eligibility | legal | Local | api/legal.ts:79 → KYCPersonalInfo |
| GET /api/legal/status | get_legal_status | legal | Local | api/legal.ts:39 → ConsentSettings, ReconsentPrompt |
| POST /api/legal/accept | accept_documents | legal | Refusal | api/legal.ts:50 → ReconsentPrompt |
| POST /api/legal/withdraw | withdraw_consent | legal | Fixture | api/legal.ts:65 → ConsentSettings |
| GET /api/support/categories | categories | support | Local | api/support.ts:30 → Support |
| GET /api/support/tickets | list_tickets | support | Local | api/support.ts:7 → Support |
| POST /api/support/tickets | create_ticket | support | Local | api/support.ts:17 → Support |
| GET /api/support/tickets/{ticket_id} | get_ticket | support | Local | api/support.ts:12 → Support |
| POST /api/support/tickets/{ticket_id}/replies | reply | support | Local | api/support.ts:24 → Support |
| GET /api/public/status | get_public_status | public | Refusal | api/status.ts:8 → Status |
| GET /api/v1/risk-profiles/templates | get_risk_profile_templates | risk-profiles | Blocked | Legacy preset service has hardcoded fallbacks. CATI preview supplies enforced risk |
| POST /api/v1/risk-profiles/calculate | calculate_position_size | risk-profiles | Blocked | RiskCheck handles rejection. The proxy sends risk_percentage but the engine requires risk_per_trade_pct |
| POST /api/v1/risk-profiles/validate | validate_risk_parameters | risk-profiles | Fixture | api/client.ts:1638 → RiskCheck |
| GET /api/portfolio/summary | get_portfolio | portfolio | Refusal | api/client.ts:1065 → AdvancedDashboard, Portfolio |
| GET /api/portfolio/transactions | get_transactions | portfolio | Refusal | api/client.ts:1073 → Portfolio |
| GET /api/notifications/preferences | get_preferences | notifications | Local | pages/NotificationSettings.tsx:85 → NotificationSettings |
| PUT /api/notifications/preferences | update_preferences | notifications | Local | pages/NotificationSettings.tsx:125 → NotificationSettings |
| GET /api/notifications/endpoints | get_endpoints | notifications | Local | pages/NotificationSettings.tsx:86 → NotificationSettings |
| GET /api/notifications/alerts | get_alerts | notifications | Fixture | api/alerts.ts:12 → NotificationBell |
| POST /api/notifications/alerts/{alert_id}/acknowledge | acknowledge_alert | notifications | Refusal | api/alerts.ts:21 → NotificationBell |
| POST /api/notifications/alerts/acknowledge-all | acknowledge_all_alerts | notifications | Fixture | api/alerts.ts:20 → NotificationBell |
| POST /api/notifications/telegram/link/start | telegram_link_start | notifications | Refusal | pages/NotificationSettings.tsx · provider verification required |
| POST /api/notifications/telegram/webhook | telegram_webhook | notifications | Service | Administrator, provider, connector or infrastructure |
| POST /api/notifications/token | register_fcm_token | notifications | Refusal | services/firebaseMessaging.ts:67 → NotificationSettings, firebaseMessaging |
| POST /api/notifications/test | send_test_notification | notifications | Refusal | pages/NotificationSettings.tsx · provider verification required |
| DELETE /api/notifications/token/{device_id} | remove_fcm_token | notifications | Refusal | services/firebaseMessaging.ts:101 → NotificationSettings · encoded device ID |
| GET /api/notifications/tokens | get_user_tokens | notifications | Blocked | NotificationSettings shows retry. Local GET returned 500. The SQLite schema lacks notification_endpoints.metadata_json |
| POST /api/notifications/push/register | register_push_token | notifications | Superseded | Backend legacy alias. Replaced by POST token |
| GET /api/signals | list_signals | signals | Fixture | api/signals.ts:133 → Signals |
| GET /api/signals/active | list_active_signals | signals | Refusal | api/signals.ts:138 → Signals |
| GET /api/signals/history | list_signal_history | signals | Refusal | api/signals.ts:143 → Signals |
| GET /api/signals/preferences | get_signal_preferences | signals | Refusal | api/signals.ts:158 → Signals |
| PUT /api/signals/preferences | update_signal_preferences | signals | Refusal | api/signals.ts:163 → Signals |
| POST /api/signals/preferences/favorites/{symbol} | add_signal_favorite | signals | Refusal | api/signals.ts:168 → Signals |
| DELETE /api/signals/preferences/favorites/{symbol} | remove_signal_favorite | signals | Refusal | api/signals.ts:173 → Signals |
| POST /api/signals/preferences/hidden/{symbol} | add_hidden_signal_symbol | signals | Refusal | api/signals.ts:178 → Signals |
| DELETE /api/signals/preferences/hidden/{symbol} | remove_hidden_signal_symbol | signals | Refusal | api/signals.ts:183 → Signals |
| GET /api/signals/notifications | get_signal_notifications | signals | Fixture | api/signals.ts:188 → Signals |
| POST /api/signals/notifications/{notification_id}/read | mark_signal_notification_as_read | signals | Fixture | api/signals.ts:193 → Signals |
| GET /api/signals/performance | get_signal_performance | signals | Refusal | api/signals.ts:153 → Signals |
| GET /api/signals/{signal_id} | get_signal_detail | signals | Refusal | api/signals.ts:148 → Signals |
| POST /api/v1/backtests/ | proxy_create_backtest | backtests | Blocked | Approved CATI artifact and compatible data required |
| GET /api/v1/backtests/ | proxy_list_backtests | backtests | Fixture | api/backtest.ts:93 → BacktestList |
| GET /api/v1/backtests/{run_id} | proxy_get_backtest | backtests | Fixture | api/backtest.ts:98 → BacktestDetails |
| GET /api/v1/backtests/{run_id}/equity | proxy_get_equity | backtests | Fixture | api/backtest.ts:103 → BacktestDetails |
| GET /api/v1/backtests/{run_id}/fills | proxy_get_fills | backtests | Fixture | api/backtest.ts:108 → BacktestDetails |
| POST /api/v1/backtests/{run_id}/cancel | proxy_cancel_backtest | backtests | Refusal | api/backtest.ts:113 → BacktestDetails |
| GET /api/v1/backtests/{run_id}/export | proxy_export_backtest | backtests | Refusal | api/backtest.ts:124 → BacktestDetails |
| GET /api/v1/bot-instances | get_bot_instances | bot-instances | Fixture | api/client.ts:1740 → MyBots, TradingModeBanner |
| POST /api/v1/bot-instances | create_bot_instance | bot-instances | Blocked | No matching generic create handler in bot-backend/app/api/bot_instances.py. Use Auto Pilot after risk review |
| GET /api/v1/bot-instances/inventory | get_bot_inventory | bot-instances | Service | Administrator, provider, connector or infrastructure |
| POST /api/v1/bot-instances/{instance_id}/start | start_bot_instance | bot-instances | Refusal | api/client.ts:1797 → BotDetails, MyBots |
| POST /api/v1/bot-instances/{instance_id}/pause | pause_bot_instance | bot-instances | Refusal | api/client.ts:1809 → BotDetails, MyBots |
| POST /api/v1/bot-instances/{instance_id}/stop | stop_bot_instance | bot-instances | Refusal | api/client.ts:1821 → BotDetails, MyBots |
| DELETE /api/v1/bot-instances/{instance_id} | delete_bot_instance | bot-instances | Refusal | api/client.ts:1838 → BotDetails, MyBots |
| GET /api/v1/bot-instances/{instance_id} | get_bot_instance | bot-instances | Fixture | api/client.ts:1753 → BotDetails, EditBot, MyBots |
| PATCH /api/v1/bot-instances/{instance_id} | update_bot_instance | bot-instances | Refusal | api/client.ts:1780 → EditBot |
| POST /api/v1/bot-instances/{instance_id}/archive | archive_bot_instance | bot-instances | Refusal | api/client.ts:1833 → MyBots |
| GET /api/v1/bot-instances/{instance_id}/effective-policy | get_effective_policy | bot-instances | Refusal | api/client.ts:1769 → EditBot |
| GET /api/v1/bot-instances/{instance_id}/engine-status | get_engine_status | bot-instances | Refusal | api/client.ts:1731 → BotInstanceRow |
| GET /api/v1/forex/instruments | get_forex_instruments | forex | Fixture | api/client.ts:1436 → AutoPilot |
| POST /api/v1/mt/pairing-sessions | create_pairing_session | mt | Fixture | api/client.ts:1859 → BrokerConnection |
| POST /api/v1/mt/connector/claim | claim_connector_token | mt | Service | Administrator, provider, connector or infrastructure |
| POST /api/v1/mt/connect/finish | finish_pairing | mt | Fixture | api/client.ts finishPairing → BrokerConnection. Compatible installed connector required |
| GET /api/v1/mt/pairing-sessions/{pairing_code} | get_pairing_status | mt | Superseded | Prefer connect/status by session ID. Browser never receives pairing code |
| GET /api/v1/mt/connect/status | get_pairing_status_by_id | mt | Fixture | api/client.ts:1887 → BrokerConnection |
| POST /api/v1/mt/pair | complete_pairing | mt | Service | Administrator, provider, connector or infrastructure |
| GET / | root__get |  | Service | Administrator, provider, connector or infrastructure |
| GET /health | health_health_get | health | Service | Administrator, provider, connector or infrastructure |

 201 operations. Service 13, Local 46, Refusal 77, Fixture 52, Superseded 5, Blocked 8.
