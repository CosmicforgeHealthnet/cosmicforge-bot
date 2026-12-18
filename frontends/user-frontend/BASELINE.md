# User service contract inventory · baseline

Generated from mounted FastAPI OpenAPI operations excluding admin paths. Destination is the relevant feature family. Partial means a matching URL fragment exists in runtime source, including API adapters or dormant components. Missing means no literal match. Dynamic URLs can evade detection. Neither is evidence of end-to-end operation. Access lists declared security schemes or intended audience, with additional server dependencies and ownership checks in force.

|Operation|Handler|Access|Feature family|Evidence|
|---|---|---|---|---|
| GET /api/v1/monitoring/system-health | get_system_health | OAuth2PasswordBearer | Service | Missing / verify |
| GET /api/v1/monitoring/system-metrics | get_system_metrics | OAuth2PasswordBearer | Service | Missing / verify |
| GET /api/v1/monitoring/bots-overview | get_bots_overview | OAuth2PasswordBearer | Service | Partial · api/client.ts |
| GET /api/v1/monitoring/activity-events | get_activity_events | OAuth2PasswordBearer | Service | Missing / verify |
| POST /api/v1/auth/register | register | Session or handler-specific | Login, Register, VerifyEmail, ForgotPassword, ResetPassword, Profile, SecuritySettings, Setup2FA | Partial · App.tsx, pages/Login.tsx |
| POST /api/v1/auth/verify-email | verify_email | Session or handler-specific | Login, Register, VerifyEmail, ForgotPassword, ResetPassword, Profile, SecuritySettings, Setup2FA | Partial · App.tsx, pages/Register.tsx |
| POST /api/v1/auth/resend-verification | resend_verification | Session or handler-specific | Login, Register, VerifyEmail, ForgotPassword, ResetPassword, Profile, SecuritySettings, Setup2FA | Partial · api/client.ts, api/http.ts |
| POST /api/v1/auth/login | login | Session or handler-specific | Login, Register, VerifyEmail, ForgotPassword, ResetPassword, Profile, SecuritySettings, Setup2FA | Partial · App.tsx, auth/AuthContext.tsx |
| GET /api/v1/auth/csrf | csrf_token | Session or handler-specific | Login, Register, VerifyEmail, ForgotPassword, ResetPassword, Profile, SecuritySettings, Setup2FA | Partial · api/http.ts |
| POST /api/v1/auth/refresh | refresh | Session or handler-specific | Login, Register, VerifyEmail, ForgotPassword, ResetPassword, Profile, SecuritySettings, Setup2FA | Partial · api/client.ts, api/http.ts |
| POST /api/v1/auth/logout | logout | Session or handler-specific | Login, Register, VerifyEmail, ForgotPassword, ResetPassword, Profile, SecuritySettings, Setup2FA | Partial · api/client.ts, api/http.ts |
| GET /api/v1/auth/sessions | list_sessions | OAuth2PasswordBearer | Login, Register, VerifyEmail, ForgotPassword, ResetPassword, Profile, SecuritySettings, Setup2FA | Partial · api/client.ts |
| DELETE /api/v1/auth/sessions/{session_id} | revoke_session | OAuth2PasswordBearer | Login, Register, VerifyEmail, ForgotPassword, ResetPassword, Profile, SecuritySettings, Setup2FA | Partial · api/client.ts |
| POST /api/v1/auth/forgot-password | forgot_password | Session or handler-specific | Login, Register, VerifyEmail, ForgotPassword, ResetPassword, Profile, SecuritySettings, Setup2FA | Partial · App.tsx, pages/Login.tsx |
| POST /api/v1/auth/reset-password | reset_password | Session or handler-specific | Login, Register, VerifyEmail, ForgotPassword, ResetPassword, Profile, SecuritySettings, Setup2FA | Partial · App.tsx, pages/ForgotPassword.tsx |
| GET /api/v1/auth/me | get_me | OAuth2PasswordBearer | Login, Register, VerifyEmail, ForgotPassword, ResetPassword, Profile, SecuritySettings, Setup2FA | Partial · auth/AuthContext.tsx, services/firebaseMessaging.ts |
| PATCH /api/v1/auth/me | update_me | OAuth2PasswordBearer | Login, Register, VerifyEmail, ForgotPassword, ResetPassword, Profile, SecuritySettings, Setup2FA | Partial · auth/AuthContext.tsx, services/firebaseMessaging.ts |
| POST /api/v1/auth/logout-all | logout_all | OAuth2PasswordBearer | Login, Register, VerifyEmail, ForgotPassword, ResetPassword, Profile, SecuritySettings, Setup2FA | Missing / verify |
| POST /api/v1/auth/2fa/setup | setup_2fa | OAuth2PasswordBearer | Login, Register, VerifyEmail, ForgotPassword, ResetPassword, Profile, SecuritySettings, Setup2FA | Partial · pages/Setup2FA.tsx, api/client.ts |
| POST /api/v1/auth/2fa/verify | verify_2fa_setup | OAuth2PasswordBearer | Login, Register, VerifyEmail, ForgotPassword, ResetPassword, Profile, SecuritySettings, Setup2FA | Partial · pages/Setup2FA.tsx, api/client.ts |
| POST /api/v1/auth/2fa/disable | disable_2fa | OAuth2PasswordBearer | Login, Register, VerifyEmail, ForgotPassword, ResetPassword, Profile, SecuritySettings, Setup2FA | Partial · api/client.ts |
| POST /api/v1/auth/sessions/revoke | revoke_session_by_id | OAuth2PasswordBearer | Login, Register, VerifyEmail, ForgotPassword, ResetPassword, Profile, SecuritySettings, Setup2FA | Partial · api/client.ts |
| GET /api/v1/analytics/overview | get_overview | OAuth2PasswordBearer | Analytics, Dashboard | Partial · api/client.ts |
| GET /api/v1/analytics/leaderboard | get_leaderboard | OAuth2PasswordBearer | Analytics, Dashboard | Missing / verify |
| GET /api/v1/analytics/calibration | get_calibration | OAuth2PasswordBearer | Analytics, Dashboard | Missing / verify |
| GET /api/v1/analytics/export | export_analytics | OAuth2PasswordBearer | Analytics, Dashboard | Partial · api/reports.ts, api/client.ts |
| GET /api/v1/analytics/equity-curve | proxy_equity_curve | OAuth2PasswordBearer | Analytics, Dashboard | Partial · api/reports.ts, api/client.ts |
| GET /api/v1/analytics/equity-latest | proxy_equity_latest | OAuth2PasswordBearer | Analytics, Dashboard | Partial · api/client.ts |
| GET /api/v1/analytics/tax-report | get_tax_report | OAuth2PasswordBearer | Analytics, Dashboard | Partial · api/client.ts |
| GET /api/analytics/overview | get_analytics_overview | OAuth2PasswordBearer | Analytics, Dashboard | Partial · api/client.ts |
| GET /api/analytics/trades | get_analytics_trades | OAuth2PasswordBearer | Analytics, Dashboard | Partial · api/client.ts |
| GET /api/analytics/equity-curve | get_equity_curve | OAuth2PasswordBearer | Analytics, Dashboard | Partial · api/reports.ts, api/client.ts |
| GET /api/analytics/drawdown | get_drawdown | OAuth2PasswordBearer | Analytics, Dashboard | Partial · api/reports.ts, api/client.ts |
| GET /api/analytics/benchmarks | get_benchmarks | OAuth2PasswordBearer | Analytics, Dashboard | Partial · api/client.ts |
| GET /api/analytics/export/pdf | export_analytics_pdf | OAuth2PasswordBearer | Analytics, Dashboard | Partial · pages/analytics/AnalyticsOverview.tsx |
| GET /api/analytics/positions/history | get_positions_history | OAuth2PasswordBearer | Analytics, Dashboard | Partial · api/client.ts |
| GET /api/analytics/positions/history/export | export_positions_history_csv | OAuth2PasswordBearer | Analytics, Dashboard | Partial · api/client.ts |
| GET /api/analytics/reconciliation | get_reconciliation | OAuth2PasswordBearer | Analytics, Dashboard | Partial · api/client.ts |
| GET /api/v1/brokers/catalog | get_catalog | OAuth2PasswordBearer | BrokerConnection, AutoPilot | Partial · api/client.ts |
| GET /api/v1/brokers/accounts | get_accounts | OAuth2PasswordBearer | BrokerConnection, AutoPilot | Partial · utils/tradingMode.ts, api/client.ts |
| POST /api/v1/brokers/connect | start_connection | OAuth2PasswordBearer | BrokerConnection, AutoPilot | Partial · pages/BrokerConnection.tsx, api/client.ts |
| POST /api/v1/brokers/{account_id}/credentials | submit_credentials | OAuth2PasswordBearer | BrokerConnection, AutoPilot | Partial · api/client.ts |
| POST /api/v1/brokers/{account_id}/test | test_broker_connection | OAuth2PasswordBearer | BrokerConnection, AutoPilot | Partial · api/client.ts |
| POST /api/v1/brokers/{account_id}/validate | validate_connection | OAuth2PasswordBearer | BrokerConnection, AutoPilot | Partial · api/client.ts |
| POST /api/v1/brokers/{account_id}/disconnect | disconnect_broker | OAuth2PasswordBearer | BrokerConnection, AutoPilot | Partial · api/client.ts |
| GET /api/v1/brokers/{account_id} | get_account_detail | OAuth2PasswordBearer | BrokerConnection, AutoPilot | Partial · vite-env.d.ts, App.tsx |
| DELETE /api/v1/brokers/{account_id} | delete_broker | OAuth2PasswordBearer | BrokerConnection, AutoPilot | Partial · vite-env.d.ts, App.tsx |
| GET /api/v1/brokers/{account_id}/summary | get_summary | OAuth2PasswordBearer | BrokerConnection, AutoPilot | Partial · api/reports.ts, api/client.ts |
| POST /api/v1/brokers/test-connection | test_connection_endpoint | OAuth2PasswordBearer | BrokerConnection, AutoPilot | Partial · api/client.ts |
| POST /api/v1/brokers/ibkr/link/start | start_ibkr_link | OAuth2PasswordBearer | BrokerConnection, AutoPilot | Missing / verify |
| POST /api/v1/brokers/ibkr/link/callback | ibkr_link_callback | OAuth2PasswordBearer | BrokerConnection, AutoPilot | Missing / verify |
| GET /api/v1/brokers/{account_id}/transfer-capabilities | transfer_capabilities | OAuth2PasswordBearer | BrokerConnection, AutoPilot | Missing / verify |
| GET /api/v1/brokers/{account_id}/wallets | broker_wallets | OAuth2PasswordBearer | BrokerConnection, AutoPilot | Missing / verify |
| GET /api/v1/brokers/{account_id}/transfer-settings | get_transfer_settings | OAuth2PasswordBearer | BrokerConnection, AutoPilot | Partial · api/client.ts |
| PUT /api/v1/brokers/{account_id}/transfer-settings | put_transfer_settings | OAuth2PasswordBearer | BrokerConnection, AutoPilot | Partial · api/client.ts |
| POST /api/v1/brokers/{account_id}/internal-transfers | create_internal_transfer | OAuth2PasswordBearer | BrokerConnection, AutoPilot | Partial · api/client.ts |
| GET /api/v1/brokers/{account_id}/internal-transfers | list_internal_transfers | OAuth2PasswordBearer | BrokerConnection, AutoPilot | Partial · api/client.ts |
| POST /api/v1/brokers/{account_id}/capital-transfer-plan | plan_capital_transfer | OAuth2PasswordBearer | BrokerConnection, AutoPilot | Partial · api/client.ts |
| GET /api/v1/brokers/{account_id}/internal-transfers/{transfer_id} | get_internal_transfer | OAuth2PasswordBearer | BrokerConnection, AutoPilot | Missing / verify |
| POST /api/v1/brokers/{account_id}/internal-transfers/reconcile | reconcile_internal_transfers | OAuth2PasswordBearer | BrokerConnection, AutoPilot | Missing / verify |
| GET /api/v1/brokers/{account_id}/market-status | broker_market_status | OAuth2PasswordBearer | BrokerConnection, AutoPilot | Partial · api/client.ts |
| POST /api/v1/brokers/{account_id}/market-discovery/sync | broker_market_discovery_sync | OAuth2PasswordBearer | BrokerConnection, AutoPilot | Partial · api/client.ts |
| GET /api/v1/reports/pnl/realized | proxy_realized_pnl | OAuth2PasswordBearer | Analytics | Partial · api/reports.ts |
| GET /api/v1/reports/pnl/unrealized | proxy_unrealized_pnl | OAuth2PasswordBearer | Analytics | Partial · api/reports.ts |
| GET /api/v1/reports/pnl/total | proxy_total_pnl | OAuth2PasswordBearer | Analytics | Partial · api/reports.ts |
| GET /api/v1/reports/pnl/breakdown | proxy_pnl_breakdown | OAuth2PasswordBearer | Analytics | Partial · api/reports.ts |
| GET /api/v1/reports/stats/summary | proxy_trade_summary | OAuth2PasswordBearer | Analytics | Partial · api/reports.ts |
| GET /api/v1/reports/drawdown/current | proxy_current_drawdown | OAuth2PasswordBearer | Analytics | Partial · api/reports.ts |
| GET /api/v1/reports/drawdown/max | proxy_max_drawdown | OAuth2PasswordBearer | Analytics | Partial · api/reports.ts |
| GET /api/v1/reports/tax/report/{tax_year} | proxy_tax_report | OAuth2PasswordBearer | Analytics | Partial · api/reports.ts |
| GET /api/v1/reports/tax/export/{tax_year}/csv | proxy_tax_export_csv | OAuth2PasswordBearer | Analytics | Missing / verify |
| GET /api/v1/reports/tax/export/{tax_year}/json | proxy_tax_export_json | OAuth2PasswordBearer | Analytics | Missing / verify |
| GET /api/v1/reports/tax/export/{tax_year}/pdf | proxy_tax_export_pdf | OAuth2PasswordBearer | Analytics | Missing / verify |
| GET /api/v1/reports/benchmark/sharpe-ratio | proxy_sharpe_ratio | OAuth2PasswordBearer | Analytics | Partial · api/reports.ts |
| GET /api/v1/reports/stats/win-rate | proxy_stats_win_rate | OAuth2PasswordBearer | Analytics | Partial · api/reports.ts |
| GET /api/v1/reports/stats/best-worst | proxy_stats_best_worst | OAuth2PasswordBearer | Analytics | Partial · api/reports.ts |
| GET /api/v1/reports/stats/by-symbol | proxy_stats_by_symbol | OAuth2PasswordBearer | Analytics | Partial · api/reports.ts |
| GET /api/v1/reports/stats/time-series | proxy_stats_time_series | OAuth2PasswordBearer | Analytics | Partial · api/reports.ts |
| GET /api/v1/reports/drawdown/periods | proxy_drawdown_periods | OAuth2PasswordBearer | Analytics | Partial · api/reports.ts |
| GET /api/v1/reports/benchmark/available | proxy_benchmark_available | OAuth2PasswordBearer | Analytics | Partial · api/reports.ts |
| GET /api/v1/reports/benchmark/comparison | proxy_benchmark_comparison | OAuth2PasswordBearer | Analytics | Partial · api/reports.ts |
| GET /public/home | get_home_content_public_home_get | Public | LandingPage, Features, HowItWorks, Pricing, Status, TrackRecord | Partial · api/client.ts |
| GET /public/features | get_features_content_public_features_get | Public | LandingPage, Features, HowItWorks, Pricing, Status, TrackRecord | Partial · App.tsx, pages/Features.tsx |
| GET /public/how-it-works | get_how_it_works_content_public_how_it_wor | Public | LandingPage, Features, HowItWorks, Pricing, Status, TrackRecord | Partial · App.tsx, pages/LandingPage.tsx |
| GET /public/pricing | get_pricing_data_public_pricing_get | Public | LandingPage, Features, HowItWorks, Pricing, Status, TrackRecord | Partial · App.tsx, pages/LandingPage.tsx |
| POST /public/session | create_marketing_session_public_session_po | Public | LandingPage, Features, HowItWorks, Pricing, Status, TrackRecord | Partial · lib/sessionAuth.ts, api/client.ts |
| POST /public/track | track_event_public_track_post | Public | LandingPage, Features, HowItWorks, Pricing, Status, TrackRecord | Partial · App.tsx, pages/TrackRecord.tsx |
| POST /public/pricing/intent | create_pricing_intent_public_pricing_inten | Public | LandingPage, Features, HowItWorks, Pricing, Status, TrackRecord | Partial · api/client.ts |
| GET /kyc/requirements | get_kyc_requirements_kyc_requirements_get | OAuth2PasswordBearer | KYCIntro, KYCPersonalInfo, KYCIDUpload, KYCFaceVerification, KYCStatus | Partial · api/client.ts |
| POST /kyc/start | start_kyc_case_kyc_start_post | OAuth2PasswordBearer | KYCIntro, KYCPersonalInfo, KYCIDUpload, KYCFaceVerification, KYCStatus | Partial · pages/NotificationSettings.tsx, api/client.ts |
| GET /kyc/status | get_kyc_status_kyc_status_get | OAuth2PasswordBearer | KYCIntro, KYCPersonalInfo, KYCIDUpload, KYCFaceVerification, KYCStatus | Partial · App.tsx, pages/Status.tsx |
| GET /kyc/checklist | get_kyc_checklist_kyc_checklist_get | OAuth2PasswordBearer | KYCIntro, KYCPersonalInfo, KYCIDUpload, KYCFaceVerification, KYCStatus | Partial · api/client.ts |
| GET /kyc/personal-info | get_personal_info_kyc_personal_info_get | OAuth2PasswordBearer | KYCIntro, KYCPersonalInfo, KYCIDUpload, KYCFaceVerification, KYCStatus | Partial · pages/KYCStatus.tsx, pages/KYCIntro.tsx |
| POST /kyc/personal-info | submit_personal_info_kyc_personal_info_pos | OAuth2PasswordBearer | KYCIntro, KYCPersonalInfo, KYCIDUpload, KYCFaceVerification, KYCStatus | Partial · pages/KYCStatus.tsx, pages/KYCIntro.tsx |
| POST /kyc/documents/upload-url | request_upload_url_kyc_documents_upload_ur | OAuth2PasswordBearer | KYCIntro, KYCPersonalInfo, KYCIDUpload, KYCFaceVerification, KYCStatus | Partial · api/client.ts |
| POST /kyc/documents/confirm | confirm_document_upload_kyc_documents_conf | OAuth2PasswordBearer | KYCIntro, KYCPersonalInfo, KYCIDUpload, KYCFaceVerification, KYCStatus | Partial · api/client.ts |
| GET /kyc/documents | list_documents_kyc_documents_get | OAuth2PasswordBearer | KYCIntro, KYCPersonalInfo, KYCIDUpload, KYCFaceVerification, KYCStatus | Partial · api/legal.ts, api/client.ts |
| DELETE /kyc/documents/{doc_id} | delete_document_kyc_documents__doc_id__del | OAuth2PasswordBearer | KYCIntro, KYCPersonalInfo, KYCIDUpload, KYCFaceVerification, KYCStatus | Partial · api/client.ts |
| PUT /kyc/documents/upload/{file_ref} | upload_document_file_kyc_documents_upload_ | OAuth2PasswordBearer | KYCIntro, KYCPersonalInfo, KYCIDUpload, KYCFaceVerification, KYCStatus | Missing / verify |
| GET /kyc/documents/download/{file_ref} | download_document_file_kyc_documents_downl | OAuth2PasswordBearer | KYCIntro, KYCPersonalInfo, KYCIDUpload, KYCFaceVerification, KYCStatus | Missing / verify |
| POST /kyc/face/start | start_face_verification_kyc_face_start_pos | OAuth2PasswordBearer | KYCIntro, KYCPersonalInfo, KYCIDUpload, KYCFaceVerification, KYCStatus | Partial · api/client.ts |
| POST /kyc/face/complete | complete_face_verification_kyc_face_comple | OAuth2PasswordBearer | KYCIntro, KYCPersonalInfo, KYCIDUpload, KYCFaceVerification, KYCStatus | Partial · api/client.ts |
| POST /kyc/submit | submit_kyc_for_review_kyc_submit_post | OAuth2PasswordBearer | KYCIntro, KYCPersonalInfo, KYCIDUpload, KYCFaceVerification, KYCStatus | Partial · api/client.ts |
| POST /kyc/review | submit_review_decision_kyc_review_post | OAuth2PasswordBearer | KYCIntro, KYCPersonalInfo, KYCIDUpload, KYCFaceVerification, KYCStatus | Service only |
| GET /api/billing/plans | get_plans | Session or handler-specific | Pricing, Subscription, PaymentSuccess | Partial · api/client.ts |
| POST /api/billing/checkout | create_checkout | OAuth2PasswordBearer | Pricing, Subscription, PaymentSuccess | Partial · api/client.ts |
| POST /api/billing/webhook | billing_webhook | Session or handler-specific | Pricing, Subscription, PaymentSuccess | Service only |
| GET /api/billing/checkout-status | get_checkout_status | OAuth2PasswordBearer | Pricing, Subscription, PaymentSuccess | Partial · api/client.ts |
| GET /api/billing/subscription | get_subscription | OAuth2PasswordBearer | Pricing, Subscription, PaymentSuccess | Partial · pages/Setup2FA.tsx, pages/Subscription.tsx |
| GET /api/billing/history | get_billing_history | OAuth2PasswordBearer | Pricing, Subscription, PaymentSuccess | Partial · api/signals.ts, api/client.ts |
| POST /api/billing/subscription/manage | manage_subscription | OAuth2PasswordBearer | Pricing, Subscription, PaymentSuccess | Partial · api/client.ts, api/billingPortal.ts |
| GET /api/onboarding/state | get_state | OAuth2PasswordBearer | OnboardingWizard, Welcome | Partial · api/onboarding.ts, api/client.ts |
| POST /api/onboarding/step | save_step | OAuth2PasswordBearer | OnboardingWizard, Welcome | Partial · api/onboarding.ts, api/client.ts |
| POST /api/onboarding/complete | complete_onboarding | OAuth2PasswordBearer | OnboardingWizard, Welcome | Partial · api/onboarding.ts, api/client.ts |
| GET /api/onboarding/strategies | get_strategies | Session or handler-specific | OnboardingWizard, Welcome | Partial · api/onboarding.ts, api/client.ts |
| GET /api/onboarding/next-steps | get_next_steps | OAuth2PasswordBearer | OnboardingWizard, Welcome | Partial · api/onboarding.ts, api/client.ts |
| POST /api/v1/auto-pilot/preview | preview_deployment | OAuth2PasswordBearer | AutoPilot, MyBots | Partial · api/client.ts |
| GET /api/v1/auto-pilot/bots | list_bots | OAuth2PasswordBearer | AutoPilot, MyBots | Partial · pages/EditBot.tsx, pages/BotDetails.tsx |
| POST /api/v1/auto-pilot/deploy | deploy | OAuth2PasswordBearer | AutoPilot, MyBots | Partial · pages/OnboardingWizard.tsx, pages/AutoPilot.tsx |
| GET /api/v1/markets/availability | market_availability | OAuth2PasswordBearer | AutoPilot | Partial · lib/markets.ts, api/client.ts |
| GET /api/v1/public/track-record | track_record | Public | LandingPage, Features, HowItWorks, Pricing, Status, TrackRecord | Partial · App.tsx, lib/trackRecord.ts |
| GET /api/v1/events/stream | stream_events | Session or handler-specific | Analytics, Dashboard | Partial · hooks/useBotEventStream.ts, hooks/useAnalyticsStream.ts |
| GET /api/v1/cati/runtime/status | runtime_status | OAuth2PasswordBearer | Dashboard, MyBots, BotDetails | Missing / verify |
| GET /api/v1/cati/runtime/dashboard | runtime_dashboard | OAuth2PasswordBearer | Dashboard, MyBots, BotDetails | Partial · components/Dashboard/CatiTrading.tsx |
| GET /api/v1/cati/bots/{bot_id}/status | bot_status | OAuth2PasswordBearer | Dashboard, MyBots, BotDetails | Partial · api/client.ts |
| GET /api/v1/cati/bots/{bot_id}/positions | bot_positions | OAuth2PasswordBearer | Dashboard, MyBots, BotDetails | Partial · api/client.ts |
| GET /api/v1/cati/bots/{bot_id}/trades | bot_trades | OAuth2PasswordBearer | Dashboard, MyBots, BotDetails | Partial · api/client.ts |
| GET /api/v1/cati/bots/{bot_id}/summary | bot_summary | OAuth2PasswordBearer | Dashboard, MyBots, BotDetails | Partial · api/client.ts |
| GET /api/v1/cati/bots/{bot_id}/equity | bot_equity | OAuth2PasswordBearer | Dashboard, MyBots, BotDetails | Partial · api/client.ts |
| GET /api/v1/cati/bots/{bot_id}/events | bot_events | OAuth2PasswordBearer | Dashboard, MyBots, BotDetails | Partial · api/client.ts |
| GET /api/legal/documents | get_current_documents | Session or handler-specific | Terms, Privacy, RiskDisclosure, Register, ReconsentPrompt | Partial · api/legal.ts, api/client.ts |
| GET /api/legal/documents/{doc_id} | get_document_version | Session or handler-specific | Terms, Privacy, RiskDisclosure, Register, ReconsentPrompt | Partial · api/client.ts |
| GET /api/legal/eligibility/{country_code} | get_country_eligibility | Session or handler-specific | Terms, Privacy, RiskDisclosure, Register, ReconsentPrompt | Missing / verify |
| GET /api/legal/status | get_legal_status | OAuth2PasswordBearer | Terms, Privacy, RiskDisclosure, Register, ReconsentPrompt | Partial · App.tsx, pages/Status.tsx |
| POST /api/legal/accept | accept_documents | OAuth2PasswordBearer | Terms, Privacy, RiskDisclosure, Register, ReconsentPrompt | Partial · utils/legalDocuments.ts, api/legal.ts |
| POST /api/legal/withdraw | withdraw_consent | OAuth2PasswordBearer | Terms, Privacy, RiskDisclosure, Register, ReconsentPrompt | Partial · api/legal.ts, components/Dashboard/AdvancedDashboard.tsx |
| GET /api/support/categories | categories | OAuth2PasswordBearer | Support | Missing / verify |
| GET /api/support/tickets | list_tickets | OAuth2PasswordBearer | Support | Partial · lib/support.ts, api/support.ts |
| POST /api/support/tickets | create_ticket | OAuth2PasswordBearer | Support | Partial · lib/support.ts, api/support.ts |
| GET /api/support/tickets/{ticket_id} | get_ticket | OAuth2PasswordBearer | Support | Partial · api/support.ts |
| POST /api/support/tickets/{ticket_id}/replies | reply | OAuth2PasswordBearer | Support | Partial · api/support.ts |
| GET /api/public/status | get_public_status | Public | LandingPage, Features, HowItWorks, Pricing, Status, TrackRecord | Partial · App.tsx, pages/Status.tsx |
| GET /api/v1/risk-profiles/templates | get_risk_profile_templates | OAuth2PasswordBearer | AutoPilot | Partial · api/client.ts |
| POST /api/v1/risk-profiles/calculate | calculate_position_size | OAuth2PasswordBearer | AutoPilot | Partial · api/client.ts |
| POST /api/v1/risk-profiles/validate | validate_risk_parameters | OAuth2PasswordBearer | AutoPilot | Partial · api/client.ts |
| GET /api/portfolio/summary | get_portfolio | OAuth2PasswordBearer | Dashboard, Portfolio | Partial · pages/Portfolio.tsx, pages/BrokerConnection.tsx |
| GET /api/portfolio/transactions | get_transactions | OAuth2PasswordBearer | Dashboard, Portfolio | Partial · api/client.ts |
| GET /api/notifications/preferences | get_preferences | OAuth2PasswordBearer | NotificationBell, NotificationSettings | Partial · pages/NotificationSettings.tsx, api/signals.ts |
| PUT /api/notifications/preferences | update_preferences | OAuth2PasswordBearer | NotificationBell, NotificationSettings | Partial · pages/NotificationSettings.tsx, api/signals.ts |
| GET /api/notifications/endpoints | get_endpoints | OAuth2PasswordBearer | NotificationBell, NotificationSettings | Partial · pages/NotificationSettings.tsx |
| GET /api/notifications/alerts | get_alerts | OAuth2PasswordBearer | NotificationBell, NotificationSettings | Partial · components/Dashboard/NotificationBell.tsx |
| POST /api/notifications/alerts/{alert_id}/acknowledge | acknowledge_alert | OAuth2PasswordBearer | NotificationBell, NotificationSettings | Partial · components/Dashboard/NotificationBell.tsx |
| POST /api/notifications/alerts/acknowledge-all | acknowledge_all_alerts | OAuth2PasswordBearer | NotificationBell, NotificationSettings | Partial · components/Dashboard/NotificationBell.tsx |
| POST /api/notifications/telegram/link/start | telegram_link_start | OAuth2PasswordBearer | NotificationBell, NotificationSettings | Partial · pages/NotificationSettings.tsx |
| POST /api/notifications/telegram/webhook | telegram_webhook | Session or handler-specific | NotificationBell, NotificationSettings | Service only |
| POST /api/notifications/token | register_fcm_token | OAuth2PasswordBearer | NotificationBell, NotificationSettings | Partial · services/firebaseMessaging.ts, pages/NotificationSettings.tsx |
| POST /api/notifications/test | send_test_notification | OAuth2PasswordBearer | NotificationBell, NotificationSettings | Partial · lib/sessionAuth.ts, utils/tradingMode.ts |
| DELETE /api/notifications/token/{device_id} | remove_fcm_token | OAuth2PasswordBearer | NotificationBell, NotificationSettings | Partial · services/firebaseMessaging.ts |
| GET /api/notifications/tokens | get_user_tokens | OAuth2PasswordBearer | NotificationBell, NotificationSettings | Partial · services/firebaseMessaging.ts, pages/NotificationSettings.tsx |
| POST /api/notifications/push/register | register_push_token | OAuth2PasswordBearer | NotificationBell, NotificationSettings | Missing / verify |
| GET /api/signals | list_signals | OAuth2PasswordBearer | Signals | Partial · pages/Signals.tsx, api/signals.ts |
| GET /api/signals/active | list_active_signals | OAuth2PasswordBearer | Signals | Partial · api/signals.ts, api/client.ts |
| GET /api/signals/history | list_signal_history | OAuth2PasswordBearer | Signals | Partial · api/signals.ts, api/client.ts |
| GET /api/signals/preferences | get_signal_preferences | OAuth2PasswordBearer | Signals | Partial · pages/NotificationSettings.tsx, api/signals.ts |
| PUT /api/signals/preferences | update_signal_preferences | OAuth2PasswordBearer | Signals | Partial · pages/NotificationSettings.tsx, api/signals.ts |
| POST /api/signals/preferences/favorites/{symbol} | add_signal_favorite | OAuth2PasswordBearer | Signals | Partial · api/signals.ts |
| DELETE /api/signals/preferences/favorites/{symbol} | remove_signal_favorite | OAuth2PasswordBearer | Signals | Partial · api/signals.ts |
| POST /api/signals/preferences/hidden/{symbol} | add_hidden_signal_symbol | OAuth2PasswordBearer | Signals | Partial · api/signals.ts |
| DELETE /api/signals/preferences/hidden/{symbol} | remove_hidden_signal_symbol | OAuth2PasswordBearer | Signals | Partial · api/signals.ts |
| GET /api/signals/notifications | get_signal_notifications | OAuth2PasswordBearer | Signals | Partial · services/firebaseMessaging.ts, pages/NotificationSettings.tsx |
| POST /api/signals/notifications/{notification_id}/read | mark_signal_notification_as_read | OAuth2PasswordBearer | Signals | Partial · api/signals.ts |
| GET /api/signals/performance | get_signal_performance | OAuth2PasswordBearer | Signals | Partial · api/signals.ts |
| GET /api/signals/{signal_id} | get_signal_detail | OAuth2PasswordBearer | Signals | Partial · vite-env.d.ts, App.tsx |
| POST /api/v1/backtests/ | proxy_create_backtest | OAuth2PasswordBearer | BacktestList, CreateBacktest, BacktestDetails | Blocked · approved artifact required |
| GET /api/v1/backtests/ | proxy_list_backtests | OAuth2PasswordBearer | BacktestList, CreateBacktest, BacktestDetails | Partial · api/backtest.ts, components/Layout/DashboardLayout.tsx |
| GET /api/v1/backtests/{run_id} | proxy_get_backtest | OAuth2PasswordBearer | BacktestList, CreateBacktest, BacktestDetails | Partial · vite-env.d.ts, App.tsx |
| GET /api/v1/backtests/{run_id}/equity | proxy_get_equity | OAuth2PasswordBearer | BacktestList, CreateBacktest, BacktestDetails | Partial · api/reports.ts, api/client.ts |
| GET /api/v1/backtests/{run_id}/fills | proxy_get_fills | OAuth2PasswordBearer | BacktestList, CreateBacktest, BacktestDetails | Partial · api/backtest.ts |
| POST /api/v1/backtests/{run_id}/cancel | proxy_cancel_backtest | OAuth2PasswordBearer | BacktestList, CreateBacktest, BacktestDetails | Partial · api/backtest.ts |
| GET /api/v1/backtests/{run_id}/export | proxy_export_backtest | OAuth2PasswordBearer | BacktestList, CreateBacktest, BacktestDetails | Partial · api/reports.ts, api/client.ts |
| GET /api/v1/bot-instances | get_bot_instances | OAuth2PasswordBearer | MyBots, EditBot, BotDetails | Partial · api/client.ts |
| POST /api/v1/bot-instances | create_bot_instance | OAuth2PasswordBearer | MyBots, EditBot, BotDetails | Partial · api/client.ts |
| GET /api/v1/bot-instances/inventory | get_bot_inventory | OAuth2PasswordBearer | MyBots, EditBot, BotDetails | Missing / verify |
| POST /api/v1/bot-instances/{instance_id}/start | start_bot_instance | OAuth2PasswordBearer | MyBots, EditBot, BotDetails | Partial · pages/NotificationSettings.tsx, api/client.ts |
| POST /api/v1/bot-instances/{instance_id}/pause | pause_bot_instance | OAuth2PasswordBearer | MyBots, EditBot, BotDetails | Partial · api/client.ts |
| POST /api/v1/bot-instances/{instance_id}/stop | stop_bot_instance | OAuth2PasswordBearer | MyBots, EditBot, BotDetails | Partial · pages/BotDetails.tsx, pages/MyBots.tsx |
| DELETE /api/v1/bot-instances/{instance_id} | delete_bot_instance | OAuth2PasswordBearer | MyBots, EditBot, BotDetails | Partial · vite-env.d.ts, App.tsx |
| GET /api/v1/bot-instances/{instance_id} | get_bot_instance | OAuth2PasswordBearer | MyBots, EditBot, BotDetails | Partial · vite-env.d.ts, App.tsx |
| PATCH /api/v1/bot-instances/{instance_id} | update_bot_instance | OAuth2PasswordBearer | MyBots, EditBot, BotDetails | Partial · vite-env.d.ts, App.tsx |
| POST /api/v1/bot-instances/{instance_id}/archive | archive_bot_instance | OAuth2PasswordBearer | MyBots, EditBot, BotDetails | Missing / verify |
| GET /api/v1/bot-instances/{instance_id}/effective-policy | get_effective_policy | OAuth2PasswordBearer | MyBots, EditBot, BotDetails | Partial · api/client.ts |
| GET /api/v1/bot-instances/{instance_id}/engine-status | get_engine_status | OAuth2PasswordBearer | MyBots, EditBot, BotDetails | Partial · api/client.ts |
| GET /api/v1/forex/instruments | get_forex_instruments | OAuth2PasswordBearer | AutoPilot | Partial · api/client.ts |
| POST /api/v1/mt/pairing-sessions | create_pairing_session | OAuth2PasswordBearer | BrokerConnection | Partial · api/client.ts |
| POST /api/v1/mt/connector/claim | claim_connector_token | Session or handler-specific | BrokerConnection | Service only |
| POST /api/v1/mt/connect/finish | finish_pairing | OAuth2PasswordBearer | BrokerConnection | Service only |
| GET /api/v1/mt/pairing-sessions/{pairing_code} | get_pairing_status | OAuth2PasswordBearer | BrokerConnection | Missing / verify |
| GET /api/v1/mt/connect/status | get_pairing_status_by_id | OAuth2PasswordBearer | BrokerConnection | Partial · api/client.ts |
| POST /api/v1/mt/pair | complete_pairing | Session or handler-specific | BrokerConnection | Partial · api/client.ts |
| GET / | root__get | Session or handler-specific | Service | Service only |
| GET /health | health_health_get | Session or handler-specific | Service | Service only |

## Router declarations

```tsx
<Route path="/" element={<LandingPage />} />
<Route path="/features" element={<Features />} />
<Route path="/how-it-works" element={<HowItWorks />} />
<Route path="/pricing" element={<Pricing />} />
<Route path="/risk-disclosure" element={<RiskDisclosure />} />
<Route path="/terms" element={<Terms />} />
<Route path="/privacy" element={<Privacy />} />
<Route path="/status" element={<Status />} />
<Route path="/track-record" element={<TrackRecord />} />
<Route path="/login" element={<Login />} />
<Route path="/register" element={<Register />} />
<Route path="/verify-email" element={<VerifyEmail />} />
<Route path="/forgot-password" element={<ForgotPassword />} />
<Route path="/reset-password" element={<ResetPassword />} />
<Route path="/payment/success" element={<PaymentSuccess />} />
<Route path="/welcome" element={<Welcome />} />
<Route path="/setup-2fa" element={<Setup2FA />} />
<Route path="/onboarding" element={<OnboardingWizard />} />
<Route path="/dashboard" element={<DashboardLayout />}>
<Route index element={<Dashboard />} />
<Route path="bots" element={<MyBots />} />
<Route path="bots/:id" element={<BotDetails />} />
<Route path="bots/:id/edit" element={<EditBot />} />
<Route path="auto-pilot" element={<AutoPilot />} />
<Route path="signals" element={<Signals />} />
<Route path="backtests" element={<BacktestList />} />
<Route path="backtests/new" element={<CreateBacktest />} />
<Route path="backtests/:id" element={<BacktestDetails />} />
<Route path="strategies" element={<Navigate to="/dashboard/auto-pilot" replace />} />
<Route path="strategies/*" element={<Navigate to="/dashboard/auto-pilot" replace />} />
<Route path="brokers" element={<BrokerConnection />} />
<Route path="portfolio" element={<Portfolio />} />
<Route path="analytics" element={<Analytics />} />
<Route path="academy" element={<Academy />} />
<Route path="subscription" element={<Subscription />} />
<Route path="security" element={<SecuritySettings />} />
<Route path="developer" element={<DeveloperSettings />} />
<Route path="support" element={<Support />} />
<Route path="profile" element={<Profile />} />
<Route path="kyc">
<Route index element={<KYCIntro />} />
<Route path="personal-info" element={<KYCPersonalInfo />} />
<Route path="id-upload" element={<KYCIDUpload />} />
<Route path="face-verification" element={<KYCFaceVerification />} />
<Route path="status" element={<KYCStatus />} />
<Route path="*" element={<Navigate to="/" replace />} />
```
