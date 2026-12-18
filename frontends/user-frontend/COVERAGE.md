# User API coverage
Generated from the mounted user service OpenAPI schema. Administration namespaces are excluded. Compare BASELINE.md for the initial fragment inventory. Rows cover distinct methods, including aliases. Evidence references source lines under src and candidate consumers by symbol. Path templates are normalized and method detection uses nearby request syntax. Generated links, helpers and aliases need manual verification. A consumer match alone cannot establish reachability, API authorization, business correctness or successful use. Missing means no direct binding identified. Partial includes unverified adapters. Verified refers only to the local happy path with an isolated database and captured email. Service rows must stay outside the ordinary user action set.

|Operation|Handler|Feature|Status|Evidence or constraint|
|---|---|---|---|---|
| GET /api/v1/monitoring/system-health | get_system_health | monitoring | Service | Administrator, provider, connector or infrastructure |
| GET /api/v1/monitoring/system-metrics | get_system_metrics | monitoring | Service | Administrator, provider, connector or infrastructure |
| GET /api/v1/monitoring/bots-overview | get_bots_overview | monitoring | Service | Administrator, provider, connector or infrastructure |
| GET /api/v1/monitoring/activity-events | get_activity_events | monitoring | Service | Administrator, provider, connector or infrastructure |
| POST /api/v1/auth/register | register | auth | Verified | Local browser and user API |
| POST /api/v1/auth/verify-email | verify_email | auth | Verified | Local browser and user API |
| POST /api/v1/auth/resend-verification | resend_verification | auth | Partial | api/client.ts:894 → VerifyEmail |
| POST /api/v1/auth/login | login | auth | Verified | Local browser and user API |
| GET /api/v1/auth/csrf | csrf_token | auth | Partial | api/http.ts:19 |
| POST /api/v1/auth/refresh | refresh | auth | Partial | api/http.ts single-flight cookie refresh |
| POST /api/v1/auth/logout | logout | auth | Partial | api/client.ts:924 → AuthContext, DashboardLayout, DeviceManagement |
| GET /api/v1/auth/sessions | list_sessions | auth | Verified | Local browser and user API |
| DELETE /api/v1/auth/sessions/{session_id} | revoke_session | auth | Obsolete | Session UI uses POST sessions/revoke |
| POST /api/v1/auth/forgot-password | forgot_password | auth | Partial | api/client.ts:903 → ForgotPassword |
| POST /api/v1/auth/reset-password | reset_password | auth | Partial | api/client.ts:912 → ResetPassword |
| GET /api/v1/auth/me | get_me | auth | Verified | Local browser and user API |
| PATCH /api/v1/auth/me | update_me | auth | Partial | api/client.ts:943 → Profile |
| POST /api/v1/auth/logout-all | logout_all | auth | Verified | Local browser and user API |
| POST /api/v1/auth/2fa/setup | setup_2fa | auth | Partial | api/client.ts:954 → TwoFA |
| POST /api/v1/auth/2fa/verify | verify_2fa_setup | auth | Partial | api/client.ts:963 → TwoFA |
| POST /api/v1/auth/2fa/disable | disable_2fa | auth | Partial | api/client.ts:975 → SecuritySettings |
| POST /api/v1/auth/sessions/revoke | revoke_session_by_id | auth | Partial | api/client.ts:1000 → DeviceManagement |
| GET /api/v1/analytics/overview | get_overview | analytics | Obsolete | Use /api/analytics/overview for scoped filtering. Old proxy forwards Authorization only |
| GET /api/v1/analytics/leaderboard | get_leaderboard | analytics | Blocked | Global analytics defaults to a shared account. No owner-specific publication contract |
| GET /api/v1/analytics/calibration | get_calibration | analytics | Blocked | Global analytics defaults to a shared account. No owner-specific publication contract |
| GET /api/v1/analytics/export | export_analytics | analytics | Partial | api/client.ts:1716 → Analytics |
| GET /api/v1/analytics/equity-curve | proxy_equity_curve | analytics | Partial | api/reports.ts:292 → BacktestDetails, EquityCurve |
| GET /api/v1/analytics/equity-latest | proxy_equity_latest | analytics | Partial | api/client.ts:1665 |
| GET /api/v1/analytics/tax-report | get_tax_report | analytics | Partial | api/client.ts:1731 |
| GET /api/analytics/overview | get_analytics_overview | analytics | Partial | api/client.ts:1625 → AnalyticsOverview |
| GET /api/analytics/trades | get_analytics_trades | analytics | Partial | api/client.ts:1653 → TradesTable |
| GET /api/analytics/equity-curve | get_equity_curve | analytics | Partial | api/client.ts:1688 |
| GET /api/analytics/drawdown | get_drawdown | analytics | Partial | api/client.ts:1699 |
| GET /api/analytics/benchmarks | get_benchmarks | analytics | Partial | api/client.ts:1708 → Benchmarks |
| GET /api/analytics/export/pdf | export_analytics_pdf | analytics | Partial | pages/analytics/AnalyticsOverview.tsx:27 → Analytics, AnalyticsOverview |
| GET /api/analytics/positions/history | get_positions_history | analytics | Partial | api/client.ts:2200 → AdvancedDashboard, CompletedTrades, CumulativePnlChart |
| GET /api/analytics/positions/history/export | export_positions_history_csv | analytics | Partial | api/client.ts:2226 → CompletedTrades |
| GET /api/analytics/reconciliation | get_reconciliation | analytics | Partial | api/client.ts:1677 → AdvancedDashboard |
| GET /api/v1/brokers/catalog | get_catalog | brokers | Partial | api/client.ts:1279 → BrokerConnection |
| GET /api/v1/brokers/accounts | get_accounts | brokers | Partial | api/client.ts:1287 → AccountReports, AdvancedDashboard, AutoPilot |
| POST /api/v1/brokers/connect | start_connection | brokers | Partial | api/client.ts:1295 → BrokerConnection |
| POST /api/v1/brokers/{account_id}/credentials | submit_credentials | brokers | Partial | api/client.ts:1322 → BrokerConnection |
| POST /api/v1/brokers/{account_id}/test | test_broker_connection | brokers | Partial | api/client.ts testSavedBridge → BrokerConnection for stored bridge accounts. Other accounts use validate with an activation warning |
| POST /api/v1/brokers/{account_id}/validate | validate_connection | brokers | Partial | api/client.ts:1337 → BrokerConnection · api/client.ts:1419 |
| POST /api/v1/brokers/{account_id}/disconnect | disconnect_broker | brokers | Partial | api/client.ts:1348 → BrokerConnection |
| GET /api/v1/brokers/{account_id} | get_account_detail | brokers | Partial | api/client.ts:1385 → MultiAssetPanel |
| DELETE /api/v1/brokers/{account_id} | delete_broker | brokers | Partial | api/client.ts:1359 → BrokerConnection |
| GET /api/v1/brokers/{account_id}/summary | get_summary | brokers | Partial | api/client.ts:1368 → BrokerConnection, Portfolio |
| POST /api/v1/brokers/test-connection | test_connection_endpoint | brokers | Partial | api/client.ts:1428 → BrokerConnection |
| POST /api/v1/brokers/ibkr/link/start | start_ibkr_link | brokers | Partial | api/client.ts dynamic brokerId link. Provider authorization untested |
| POST /api/v1/brokers/ibkr/link/callback | ibkr_link_callback | brokers | Service | Administrator, provider, connector or infrastructure |
| GET /api/v1/brokers/{account_id}/transfer-capabilities | transfer_capabilities | brokers | Partial | api/client.ts:1383 → MultiAssetPanel |
| GET /api/v1/brokers/{account_id}/wallets | broker_wallets | brokers | Partial | api/client.ts:1400 → MultiAssetPanel |
| GET /api/v1/brokers/{account_id}/transfer-settings | get_transfer_settings | brokers | Partial | api/client.ts:1404 → MultiAssetPanel |
| PUT /api/v1/brokers/{account_id}/transfer-settings | put_transfer_settings | brokers | Partial | api/client.ts:1406 → MultiAssetPanel |
| POST /api/v1/brokers/{account_id}/internal-transfers | create_internal_transfer | brokers | Partial | api/client.ts:1414 → MultiAssetPanel |
| GET /api/v1/brokers/{account_id}/internal-transfers | list_internal_transfers | brokers | Partial | api/client.ts:1410 → MultiAssetPanel |
| POST /api/v1/brokers/{account_id}/capital-transfer-plan | plan_capital_transfer | brokers | Partial | api/client.ts:1408 → MultiAssetPanel |
| GET /api/v1/brokers/{account_id}/internal-transfers/{transfer_id} | get_internal_transfer | brokers | Partial | api/client.ts:1395 → MultiAssetPanel |
| POST /api/v1/brokers/{account_id}/internal-transfers/reconcile | reconcile_internal_transfers | brokers | Partial | api/client.ts:1402 → MultiAssetPanel |
| GET /api/v1/brokers/{account_id}/market-status | broker_market_status | brokers | Partial | api/client.ts getMarketStatus → MultiAssetPanel |
| POST /api/v1/brokers/{account_id}/market-discovery/sync | broker_market_discovery_sync | brokers | Partial | api/client.ts:1381 → MultiAssetPanel |
| GET /api/v1/reports/pnl/realized | proxy_realized_pnl | reports | Partial | api/reports.ts:252 |
| GET /api/v1/reports/pnl/unrealized | proxy_unrealized_pnl | reports | Partial | api/reports.ts:256 |
| GET /api/v1/reports/pnl/total | proxy_total_pnl | reports | Partial | api/reports.ts:260 |
| GET /api/v1/reports/pnl/breakdown | proxy_pnl_breakdown | reports | Partial | api/reports.ts:264 |
| GET /api/v1/reports/stats/summary | proxy_trade_summary | reports | Partial | api/reports.ts:274 |
| GET /api/v1/reports/drawdown/current | proxy_current_drawdown | reports | Partial | api/reports.ts:300 |
| GET /api/v1/reports/drawdown/max | proxy_max_drawdown | reports | Partial | api/reports.ts:296 → AccountReports |
| GET /api/v1/reports/tax/report/{tax_year} | proxy_tax_report | reports | Partial | api/reports.ts:310 |
| GET /api/v1/reports/tax/export/{tax_year}/csv | proxy_tax_export_csv | reports | Partial | api/reports.ts dynamic format. Validate content and tax year in staging |
| GET /api/v1/reports/tax/export/{tax_year}/json | proxy_tax_export_json | reports | Partial | api/reports.ts dynamic format. Validate content and tax year in staging |
| GET /api/v1/reports/tax/export/{tax_year}/pdf | proxy_tax_export_pdf | reports | Partial | api/reports.ts dynamic format. Validate content and tax year in staging |
| GET /api/v1/reports/benchmark/sharpe-ratio | proxy_sharpe_ratio | reports | Partial | api/reports.ts:336 |
| GET /api/v1/reports/stats/win-rate | proxy_stats_win_rate | reports | Partial | api/reports.ts:270 |
| GET /api/v1/reports/stats/best-worst | proxy_stats_best_worst | reports | Partial | api/reports.ts:278 |
| GET /api/v1/reports/stats/by-symbol | proxy_stats_by_symbol | reports | Partial | api/reports.ts:282 → AccountReports |
| GET /api/v1/reports/stats/time-series | proxy_stats_time_series | reports | Partial | api/reports.ts:286 → AccountReports |
| GET /api/v1/reports/drawdown/periods | proxy_drawdown_periods | reports | Partial | api/reports.ts:304 |
| GET /api/v1/reports/benchmark/available | proxy_benchmark_available | reports | Partial | api/reports.ts:328 |
| GET /api/v1/reports/benchmark/comparison | proxy_benchmark_comparison | reports | Partial | api/reports.ts:332 |
| GET /public/home | get_home_content_public_home_get | public | Partial | api/client.ts:1013 → LandingPage |
| GET /public/features | get_features_content_public_features_get | public | Partial | api/client.ts:1019 → Features |
| GET /public/how-it-works | get_how_it_works_content_public_how_it_wor | public | Partial | api/client.ts:1025 → HowItWorks |
| GET /public/pricing | get_pricing_data_public_pricing_get | public | Partial | api/client.ts:1031 → Pricing, Register |
| POST /public/session | create_marketing_session_public_session_po | public | Partial | api/client.ts:1037 → MarketingContext |
| POST /public/track | track_event_public_track_post | public | Partial | api/client.ts:1047 → LandingPage, MarketingContext, Pricing |
| POST /public/pricing/intent | create_pricing_intent_public_pricing_inten | public | Partial | api/client.ts:1055 → MarketingContext, Pricing |
| GET /kyc/requirements | get_kyc_requirements_kyc_requirements_get | kyc | Partial | api/client.ts:1092 · api/client.ts:1093 |
| POST /kyc/start | start_kyc_case_kyc_start_post | kyc | Partial | api/client.ts:1102 → KYCIntro |
| GET /kyc/status | get_kyc_status_kyc_status_get | kyc | Partial | api/client.ts:1111 |
| GET /kyc/checklist | get_kyc_checklist_kyc_checklist_get | kyc | Partial | api/client.ts:1119 → KYCIDUpload, KYCStatus |
| GET /kyc/personal-info | get_personal_info_kyc_personal_info_get | kyc | Partial | api/client.ts:1152 |
| POST /kyc/personal-info | submit_personal_info_kyc_personal_info_pos | kyc | Partial | api/client.ts:1137 → KYCPersonalInfo |
| POST /kyc/documents/upload-url | request_upload_url_kyc_documents_upload_ur | kyc | Partial | api/client.ts:1165 → KYCIDUpload |
| POST /kyc/documents/confirm | confirm_document_upload_kyc_documents_conf | kyc | Partial | api/client.ts:1180 → KYCIDUpload |
| GET /kyc/documents | list_documents_kyc_documents_get | kyc | Partial | api/client.ts:1222 → KYCIDUpload |
| DELETE /kyc/documents/{doc_id} | delete_document_kyc_documents__doc_id__del | kyc | Partial | api/client.ts:1217 → KYCIDUpload |
| PUT /kyc/documents/upload/{file_ref} | upload_document_file_kyc_documents_upload_ | kyc | Partial | Server-issued upload URL |
| GET /kyc/documents/download/{file_ref} | download_document_file_kyc_documents_downl | kyc | Blocked | KYC list returns presence flags without a reusable file reference. Never infer it |
| POST /kyc/face/start | start_face_verification_kyc_face_start_pos | kyc | Partial | api/client.ts:1232 → KYCFaceVerification |
| POST /kyc/face/complete | complete_face_verification_kyc_face_comple | kyc | Partial | api/client.ts:1249 → KYCFaceVerification |
| POST /kyc/submit | submit_kyc_for_review_kyc_submit_post | kyc | Partial | api/client.ts:1264 → KYCStatus |
| POST /kyc/review | submit_review_decision_kyc_review_post | kyc | Service | Administrator, provider, connector or infrastructure |
| GET /api/billing/plans | get_plans | billing | Partial | api/client.ts:1460 → Subscription |
| POST /api/billing/checkout | create_checkout | billing | Partial | api/client.ts:1467 → Subscription |
| POST /api/billing/webhook | billing_webhook | billing | Service | Administrator, provider, connector or infrastructure |
| GET /api/billing/checkout-status | get_checkout_status | billing | Partial | api/client.ts:1484 → PaymentSuccess |
| GET /api/billing/subscription | get_subscription | billing | Partial | api/client.ts:1497 → Subscription |
| GET /api/billing/history | get_billing_history | billing | Partial | api/client.ts:1505 → Subscription |
| POST /api/billing/subscription/manage | manage_subscription | billing | Partial | api/client.ts:1513 → Subscription · api/billingPortal.ts:6 → Subscription |
| GET /api/onboarding/state | get_state | onboarding | Partial | api/onboarding.ts:47 → OnboardingWizard · api/client.ts:1568 |
| POST /api/onboarding/step | save_step | onboarding | Partial | api/onboarding.ts:53 → OnboardingWizard · api/client.ts:1576 |
| POST /api/onboarding/complete | complete_onboarding | onboarding | Partial | api/onboarding.ts:65 → CatiDeployment, CompletedTrades, KYCStatus · api/client.ts:1591 |
| GET /api/onboarding/strategies | get_strategies | onboarding | Partial | api/onboarding.ts:59 → StrategyStep · api/client.ts:1603 |
| GET /api/onboarding/next-steps | get_next_steps | onboarding | Partial | api/onboarding.ts:71 → SummaryStep · api/client.ts:1611 |
| POST /api/v1/auto-pilot/preview | preview_deployment | auto-pilot | Partial | api/client.ts:1937 → CatiDeployment |
| GET /api/v1/auto-pilot/bots | list_bots | auto-pilot | Partial | api/client.ts:1967 → MyBots |
| POST /api/v1/auto-pilot/deploy | deploy | auto-pilot | Partial | api/client.ts:1916 → AutoPilot · api/client.ts:1953 → CatiDeployment |
| GET /api/v1/markets/availability | market_availability | markets | Partial | api/client.ts:1988 → CatiDeployment |
| GET /api/v1/public/track-record | track_record | public | Partial | api/trackRecord.ts:5 · api/trackRecord.ts:16 |
| GET /api/v1/events/stream | stream_events | events | Partial | hooks/useAnalyticsStream.ts, hooks/useBotEventStream.ts |
| GET /api/v1/cati/runtime/status | runtime_status | cati | Partial | api/client.ts:1391 → MultiAssetPanel |
| GET /api/v1/cati/runtime/dashboard | runtime_dashboard | cati | Partial | components/Dashboard/CatiTrading.tsx:576 → AccountEquity, AccountReports, AdvancedDashboard |
| GET /api/v1/cati/bots/{bot_id}/status | bot_status | cati | Partial | api/client.ts:1978 → CatiBotPanel |
| GET /api/v1/cati/bots/{bot_id}/positions | bot_positions | cati | Partial | api/client.ts:1980 → CatiBotPanel |
| GET /api/v1/cati/bots/{bot_id}/trades | bot_trades | cati | Partial | api/client.ts:1982 → CatiBotPanel |
| GET /api/v1/cati/bots/{bot_id}/summary | bot_summary | cati | Partial | api/client.ts:1983 → CatiBotPanel |
| GET /api/v1/cati/bots/{bot_id}/equity | bot_equity | cati | Partial | api/client.ts:1984 → AccountEquity |
| GET /api/v1/cati/bots/{bot_id}/events | bot_events | cati | Partial | api/client.ts:1986 → CatiBotPanel |
| GET /api/legal/documents | get_current_documents | legal | Partial | api/legal.ts getCurrentDocuments |
| GET /api/legal/documents/{doc_id} | get_document_version | legal | Partial | api/legal.ts:97 → LegalDocumentView |
| GET /api/legal/eligibility/{country_code} | get_country_eligibility | legal | Partial | api/legal.ts:79 → KYCPersonalInfo |
| GET /api/legal/status | get_legal_status | legal | Partial | api/legal.ts:39 → ReconsentPrompt |
| POST /api/legal/accept | accept_documents | legal | Partial | api/legal.ts:50 → ReconsentPrompt |
| POST /api/legal/withdraw | withdraw_consent | legal | Partial | api/legal.ts:65 |
| GET /api/support/categories | categories | support | Partial | api/support.ts:30 → Support |
| GET /api/support/tickets | list_tickets | support | Partial | api/support.ts:7 → Support |
| POST /api/support/tickets | create_ticket | support | Partial | api/support.ts:17 → Support |
| GET /api/support/tickets/{ticket_id} | get_ticket | support | Partial | api/support.ts:12 → Support |
| POST /api/support/tickets/{ticket_id}/replies | reply | support | Partial | api/support.ts:24 → Support |
| GET /api/public/status | get_public_status | public | Partial | api/status.ts:8 → Status |
| GET /api/v1/risk-profiles/templates | get_risk_profile_templates | risk-profiles | Blocked | Legacy preset service has hardcoded fallbacks. CATI preview supplies enforced risk |
| POST /api/v1/risk-profiles/calculate | calculate_position_size | risk-profiles | Partial | api/client.ts:1890 |
| POST /api/v1/risk-profiles/validate | validate_risk_parameters | risk-profiles | Partial | api/client.ts:1902 |
| GET /api/portfolio/summary | get_portfolio | portfolio | Partial | api/client.ts:1069 → AdvancedDashboard, Portfolio |
| GET /api/portfolio/transactions | get_transactions | portfolio | Partial | api/client.ts:1077 → Portfolio |
| GET /api/notifications/preferences | get_preferences | notifications | Partial | pages/NotificationSettings.tsx:96 → NotificationSettings |
| PUT /api/notifications/preferences | update_preferences | notifications | Partial | pages/NotificationSettings.tsx:136 → NotificationSettings |
| GET /api/notifications/endpoints | get_endpoints | notifications | Partial | pages/NotificationSettings.tsx:97 → NotificationSettings |
| GET /api/notifications/alerts | get_alerts | notifications | Partial | components/Dashboard/NotificationBell.tsx:27 |
| POST /api/notifications/alerts/{alert_id}/acknowledge | acknowledge_alert | notifications | Partial | components/Dashboard/NotificationBell.tsx:76 → AnalyticsOverview, AuthContext, AutoPilot |
| POST /api/notifications/alerts/acknowledge-all | acknowledge_all_alerts | notifications | Partial | components/Dashboard/NotificationBell.tsx:87 → AnalyticsOverview, AuthContext, AutoPilot |
| POST /api/notifications/telegram/link/start | telegram_link_start | notifications | Partial | pages/NotificationSettings.tsx · provider verification required |
| POST /api/notifications/telegram/webhook | telegram_webhook | notifications | Service | Administrator, provider, connector or infrastructure |
| POST /api/notifications/token | register_fcm_token | notifications | Partial | services/firebaseMessaging.ts:75 → NotificationSettings, firebaseMessaging |
| POST /api/notifications/test | send_test_notification | notifications | Partial | pages/NotificationSettings.tsx · provider verification required |
| DELETE /api/notifications/token/{device_id} | remove_fcm_token | notifications | Partial | services/firebaseMessaging.ts:101 → NotificationSettings, firebaseMessaging |
| GET /api/notifications/tokens | get_user_tokens | notifications | Partial | services/firebaseMessaging.ts:89 → firebaseMessaging · pages/NotificationSettings.tsx:99 → NotificationSettings |
| POST /api/notifications/push/register | register_push_token | notifications | Obsolete | Backend legacy alias. Replaced by POST token |
| GET /api/signals | list_signals | signals | Partial | api/signals.ts:133 |
| GET /api/signals/active | list_active_signals | signals | Partial | api/signals.ts:138 → Signals |
| GET /api/signals/history | list_signal_history | signals | Partial | api/signals.ts:143 → Signals |
| GET /api/signals/preferences | get_signal_preferences | signals | Partial | api/signals.ts:158 → Signals |
| PUT /api/signals/preferences | update_signal_preferences | signals | Partial | api/signals.ts:163 → Signals |
| POST /api/signals/preferences/favorites/{symbol} | add_signal_favorite | signals | Partial | api/signals.ts:168 → Signals |
| DELETE /api/signals/preferences/favorites/{symbol} | remove_signal_favorite | signals | Partial | api/signals.ts:173 → Signals |
| POST /api/signals/preferences/hidden/{symbol} | add_hidden_signal_symbol | signals | Partial | api/signals.ts:178 → Signals |
| DELETE /api/signals/preferences/hidden/{symbol} | remove_hidden_signal_symbol | signals | Partial | api/signals.ts:183 → Signals |
| GET /api/signals/notifications | get_signal_notifications | signals | Partial | api/signals.ts:188 → Signals |
| POST /api/signals/notifications/{notification_id}/read | mark_signal_notification_as_read | signals | Partial | api/signals.ts:193 |
| GET /api/signals/performance | get_signal_performance | signals | Partial | api/signals.ts:153 → Signals |
| GET /api/signals/{signal_id} | get_signal_detail | signals | Partial | api/signals.ts:148 → Signals |
| POST /api/v1/backtests/ | proxy_create_backtest | backtests | Blocked | Approved CATI artifact and compatible data required |
| GET /api/v1/backtests/ | proxy_list_backtests | backtests | Partial | api/backtest.ts:93 → AccountReports, BacktestList, BotDetails |
| GET /api/v1/backtests/{run_id} | proxy_get_backtest | backtests | Partial | api/backtest.ts:98 → Analytics, AutoPilot, BacktestDetails |
| GET /api/v1/backtests/{run_id}/equity | proxy_get_equity | backtests | Partial | api/backtest.ts:103 → BacktestDetails, EquityCurve |
| GET /api/v1/backtests/{run_id}/fills | proxy_get_fills | backtests | Partial | api/backtest.ts:108 → BacktestDetails |
| POST /api/v1/backtests/{run_id}/cancel | proxy_cancel_backtest | backtests | Partial | api/backtest.ts:113 → BacktestDetails, Subscription, feedback |
| GET /api/v1/backtests/{run_id}/export | proxy_export_backtest | backtests | Partial | api/backtest.ts:124 → BacktestDetails |
| GET /api/v1/bot-instances | get_bot_instances | bot-instances | Partial | api/client.ts:2004 → MyBots, TradingModeBanner |
| POST /api/v1/bot-instances | create_bot_instance | bot-instances | Missing | No corresponding POST handler found in bot-backend/app/api/bot_instances.py. Use authorized auto-pilot deployment. |
| GET /api/v1/bot-instances/inventory | get_bot_inventory | bot-instances | Service | Administrator, provider, connector or infrastructure |
| POST /api/v1/bot-instances/{instance_id}/start | start_bot_instance | bot-instances | Partial | api/client.ts:2061 → BotDetails, MyBots |
| POST /api/v1/bot-instances/{instance_id}/pause | pause_bot_instance | bot-instances | Partial | api/client.ts:2073 → BotDetails, MyBots |
| POST /api/v1/bot-instances/{instance_id}/stop | stop_bot_instance | bot-instances | Partial | api/client.ts:2085 → BotDetails, MyBots |
| DELETE /api/v1/bot-instances/{instance_id} | delete_bot_instance | bot-instances | Partial | api/client.ts:2102 → BotDetails, MyBots |
| GET /api/v1/bot-instances/{instance_id} | get_bot_instance | bot-instances | Partial | api/client.ts:2017 → BotDetails, EditBot, MyBots |
| PATCH /api/v1/bot-instances/{instance_id} | update_bot_instance | bot-instances | Partial | api/client.ts:2044 → EditBot |
| POST /api/v1/bot-instances/{instance_id}/archive | archive_bot_instance | bot-instances | Partial | api/client.ts:2097 → MyBots |
| GET /api/v1/bot-instances/{instance_id}/effective-policy | get_effective_policy | bot-instances | Partial | api/client.ts:2033 → EditBot |
| GET /api/v1/bot-instances/{instance_id}/engine-status | get_engine_status | bot-instances | Partial | api/client.ts:1995 → BotInstanceRow |
| GET /api/v1/forex/instruments | get_forex_instruments | forex | Partial | api/client.ts:1450 → AutoPilot |
| POST /api/v1/mt/pairing-sessions | create_pairing_session | mt | Partial | api/client.ts:2123 → BrokerConnection |
| POST /api/v1/mt/connector/claim | claim_connector_token | mt | Service | Administrator, provider, connector or infrastructure |
| POST /api/v1/mt/connect/finish | finish_pairing | mt | Partial | api/client.ts finishPairing → BrokerConnection. Compatible installed connector required |
| GET /api/v1/mt/pairing-sessions/{pairing_code} | get_pairing_status | mt | Obsolete | Prefer connect/status by session ID. Browser never receives pairing code |
| GET /api/v1/mt/connect/status | get_pairing_status_by_id | mt | Partial | api/client.ts:2151 → BrokerConnection |
| POST /api/v1/mt/pair | complete_pairing | mt | Service | Administrator, provider, connector or infrastructure |
| GET / | root__get |  | Service | Administrator, provider, connector or infrastructure |
| GET /health | health_health_get | health | Service | Administrator, provider, connector or infrastructure |

201 operations. Service 13, Verified 6, Partial 172, Obsolete 4, Blocked 5, Missing 1.
