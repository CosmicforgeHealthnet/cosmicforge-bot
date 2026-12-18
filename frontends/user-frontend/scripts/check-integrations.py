"""Synthetic account tests. All API requests intercepted, including failed writes."""
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
import os,runpy
from playwright.sync_api import sync_playwright,expect
suite=runpy.run_path(str(Path(__file__).with_name("check-workspace.py")))
base=suite["base"]
out=Path(os.environ["REVIEW_DIR"])/"integration"
out.mkdir(exist_ok=True,parents=True)
ts="2026-01-01T00:00:00Z"
sample=dict(broker_account_id="review",currency="USDT",timestamp=ts,equity=82,unrealized_pnl=2)
rows=[dict(timestamp=f"2026-01-{i:02}T00:00:00Z",equity=100-i,peak_equity=100,drawdown_percent=i) for i in range(1,28)]
data=suite["fixtures"]
data.update({
 "/brokers/accounts":dict(accounts=[dict(id=id,label=id,broker_id="isolated",environment="demo",status="connected") for id in ["review","other"]]),
 "/analytics/drawdown":dict(drawdown_series=rows),
 "/api/analytics/equity-curve":dict(equity_curve=rows,metadata=dict(currency="USDT")),
 "/analytics/equity-latest":dict(accounts=[sample]),
 "/drawdown/current":dict(peak_timestamp=ts,current_drawdown_pct=11),
 "/drawdown/periods":dict(periods=[dict(peak_timestamp=ts,max_drawdown_pct=12,recovered=False)]),
 "/pnl/realized":dict(trade_count=4,total_pnl=15),
 "/pnl/unrealized":dict(accounts=[sample]),
 "/pnl/total":dict(currency="USDT",net_total_pnl=16),
 "/stats/summary":dict(total_trades=8,winning_trades=6),
 "/stats/win-rate":dict(total_trades=8,win_rate=75),
 "/stats/best-worst":dict(best_trades=[dict(symbol="TEST",timestamp=ts)],worst_trades=[]),
 "/benchmark/sharpe-ratio":dict(value=1.5,sample_size=5,data_quality_flag="ok"),
 "/benchmark/available":dict(benchmarks=[dict(symbol="TEST",name="Fixture")]),
 "/benchmark/comparison":dict(benchmark_symbol="TEST",benchmark_return_pct=9),
 "/pnl/breakdown":dict(breakdown=[dict(symbol="TEST",trade_count=5)]),
 "/legal/status":dict(current=["PRIVACY_POLICY"],pending=[],unpublished=[]),
 "/kyc/status":dict(status="in_progress",has_case=True),
 "/kyc/requirements":dict(kyc_required_for_trading=True,blocked_actions=["live_trading"]),
 "/kyc/checklist":dict(case_status="in_progress",checklist=[dict(step="face_verification",label="Selfie",is_complete=False)]),
 "/signals/notifications":dict(items=[dict(id="sample",status="unread",event_type="test",title="Review alert",message="Local test")]),
 "/api/signals":dict(items=[],count=0),
})
writes=[]
errors=[]
reads=[]
def respond(route):
    req=route.request
    url=urlsplit(req.url)
    if not req.url.startswith(base+"/"):return route.abort()
    if not url.path.startswith("/review-api/"):return route.continue_()
    if req.method!="GET":
        writes.append(url.path)
        if url.path.endswith("/validate"):
            assert req.post_data_json["portfolio_risk_pct"]==0.05
            return route.fulfill(json=dict(valid=True,errors=[],warnings=["Review warning"]))
        if url.path.endswith("/withdraw"):
            assert req.post_data_json["category"]=="PRIVACY_POLICY"
            data["/legal/status"]["current"]=[]
            return route.fulfill(json=dict(category="PRIVACY_POLICY",withdrawn=1,effects=[],has_current_acceptance=False))
        if url.path.endswith("/read"):
            data["/signals/notifications"]["items"][0]["status"]="read"
            return route.fulfill(json=dict(ok=True))
        return route.fulfill(status=422,json={})
    reads.append(url.path)
    if url.path.endswith("/events/stream"):
        assert not url.query and "authorization" not in req.headers
        return route.fulfill(content_type="text/event-stream",body="event: POSITION_CLOSED\ndata: {}\n\n")
    if url.path.endswith("/analytics/export"):
        ext=parse_qs(url.query)["format"][0]
        return route.fulfill(content_type="application/octet-stream",body="%PDF-1.4 trade" if ext=="pdf" else "test "+ext)
    if url.path.endswith("/analytics/export/pdf"):
        return route.fulfill(content_type="application/pdf",body="%PDF-1.4 fixture")
    if parse_qs(url.query).get("broker_account_id")==["other"]:
        return route.fulfill(status=503,json={})
    for key,value in data.items():
        if url.path.endswith(key):return route.fulfill(json=value)
    return route.fulfill(status=503,json={})

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path="/usr/bin/chromium")
    for theme,width in [("dark",390),("light",1440)]:
        data["/legal/status"]["current"]=["PRIVACY_POLICY"]
        data["/signals/notifications"]["items"][0]["status"]="unread"
        data["/kyc/checklist"]["case_status"]="in_progress"
        data.pop("/billing/checkout-status",None)
        page=browser.new_page(viewport=dict(width=width,height=950),color_scheme=theme,reduced_motion="reduce")
        page.set_default_timeout(12000)
        page.context.add_cookies([dict(name="cf_csrf",value="isolated",url=base)])
        page.add_init_script('localStorage.setItem("cf_session","1")')
        page.on("pageerror",lambda e: errors.append(str(e)[:110]))
        page.route("**/*",respond)
        def goto(path):page.goto(base+"/dashboard/"+path)
        def button(text):return page.get_by_role("button",name=text,exact=True)
        def capture(name):
            page.evaluate("document.fonts.ready")
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"),name
            suite["audit_state"](page,theme+" report")
            label = page.evaluate_handle("""() => {
                const label = document.createElement('div')
                label.textContent = 'TEST FIXTURE · Synthetic data'
                label.style.cssText = 'position:fixed;top:0;right:0;z-index:2147483647;font:600 12px sans-serif;background:#142340;color:white;padding:5px 10px'
                document.body.append(label)
                return label
            }""")
            page.screenshot(path=out/f"{name}-{theme}.png",full_page=True)
            label.evaluate("element => element.remove()")
        page.goto(base+"/dashboard")
        expect(button("Retry status")).to_be_visible()
        data["/cati/runtime/dashboard"]=dict(accounts=[],real_money_trading_possible=False)
        button("Retry status").click()
        expect(page.get_by_text("No account can trade real money")).to_be_visible()
        del data["/cati/runtime/dashboard"]
        data["/analytics/overview"]={}
        reads.clear()
        goto("analytics")
        button("Export").click()
        with page.expect_download() as save:
            button("Overview PDF").click()
        assert save.value.path().read_bytes()==b"%PDF-1.4 fixture"
        for label, ext in [("Trade report PDF","pdf"),("Export as CSV","csv"),("Export as Excel","xlsx")]:
            button("Export").click()
            with page.expect_download() as save:
                button(label).click()
            assert save.value.suggested_filename.endswith("."+ext)
        page.wait_for_timeout(600)
        assert any(p.endswith("/events/stream") for p in reads)
        assert sum(p.endswith("/analytics/overview") for p in reads)>=2, reads
        print(theme,"trading status recovery, SSE invalidation and PDF routing passed",flush=True)
        goto("analytics?tab=reports")
        table=page.get_by_role("region",name="Report values")
        for key,text in dict(drawdown="Peak equity",equity="Unrealized",latest="82",current="11",periods="12",realized="15",open="2",total="16",summary="6",win="75",extremes="TEST",sharpe="1.5",benchmark="9",breakdown="TEST").items():
            page.get_by_label("Detailed report").select_option(key)
            expect(table).to_contain_text(text)
            if key=="drawdown":
                capture("drawdown")
                button("Next").click()
                expect(table).to_contain_text("2026-01-27")
                button("Previous").click()
        page.get_by_label("Detailed report").select_option("sharpe")
        data["/benchmark/sharpe-ratio"].update(data_quality_flag="insufficient_data",value=0)
        page.reload()
        page.get_by_label("Detailed report").select_option("sharpe")
        expect(page.get_by_text("Insufficient daily",exact=False)).to_be_visible()
        data["/benchmark/sharpe-ratio"].update(data_quality_flag="ok",value=1.5)
        page.get_by_label("Reporting account").select_option("other")
        expect(button("Report unavailable. Retry")).to_be_visible()
        expect(page.get_by_label("Reporting account")).to_have_value("other")
        expect(table).to_have_count(0)
        # Sibling charts must never share React keys. A collision used to leave
        # detached report controls and stale values after repeated switches.
        report_selector = page.get_by_label("Detailed report")
        account_selector = page.get_by_label("Reporting account")
        expect(report_selector).to_have_count(1)
        for _ in range(5):
            account_selector.select_option("review")
            expect(table).to_contain_text("Peak equity")
            expect(report_selector).to_have_count(1)
            account_selector.select_option("other")
            expect(button("Report unavailable. Retry")).to_be_visible()
            expect(report_selector).to_have_count(1)
            expect(table).to_have_count(0)
        account_selector.select_option("review")
        expect(table).to_contain_text("Peak equity")
        for period in ("7","90","365","30"):
            page.get_by_label("Report period").select_option(period)
            expect(table).to_contain_text("Peak equity")
            expect(report_selector).to_have_count(1)
        print(theme,"14 reports, pagination, insufficient observations, repeated account and period isolation passed",flush=True)
        goto("portfolio")
        page.get_by_text("Check risk percentages",exact=True).click()
        for field in ["portfolio_risk_pct","per_trade_risk_pct","max_margin_usage_pct","max_drawdown_pct","daily_loss_limit_pct"]:
            page.locator(f'[name="{field}"]').fill("5")
        button("Check limits").click()
        expect(page.get_by_text("Review warning")).to_be_visible()
        page.locator('[name="portfolio_risk_pct"]').fill("4")
        expect(page.get_by_text("Review warning")).to_have_count(0)
        page.get_by_text("Position size estimate",exact=True).click()
        for field,val in zip(["account_balance","risk_percentage","entry_price","stop_loss_price"],["100","1","50","45"]):
            page.locator(f'[name="{field}"]').fill(val)
        button("Estimate size").click()
        expect(page.get_by_text("The risk service",exact=False)).to_be_visible()
        print(theme,"risk units, invalidation and refusal passed",flush=True)
        n=len(writes)
        goto("kyc")
        page.get_by_text("Why is this required?").click()
        expect(page.get_by_text("Restricted actions",exact=False)).to_be_visible()
        page.get_by_text("Continue verification").click()
        expect(page.get_by_role("heading",name="Face Verification",exact=True)).to_be_visible()
        data["/kyc/checklist"]["case_status"]="under_review"
        for path in ["personal-info","face-verification"]:
            goto("kyc/"+path)
            expect(page.get_by_text("Verification is unavailable for editing")).to_be_visible()
        assert len(writes)==n
        goto("profile")
        button("Withdraw consent").click()
        button("Cancel").click()
        assert len(writes)==n
        button("Withdraw consent").click()
        button("Confirm withdrawal").click()
        expect(page.get_by_text("Consent withdrawn.",exact=False)).to_be_visible()
        assert len(writes)==n+1
        print(theme,"case restrictions, no implicit selfie session, withdrawal cancellation and confirmation passed",flush=True)
        goto("signals")
        button("Mark as read").click()
        expect(button("Mark as read")).to_have_count(0)
        page.get_by_text("All signals",exact=True).click()
        expect(page.get_by_text("No signals match your filters.")).to_be_visible()
        page.goto(base+"/payment/success?session_id=fixture")
        expect(page.get_by_text("Payment status unavailable")).to_be_visible(timeout=12000)
        data["/billing/checkout-status"]=dict(status="pending")
        button("Check Again").click()
        expect(page.get_by_text("Confirming your payment...")).to_be_visible()
        expect(page.get_by_text("Your subscription is active",exact=False)).to_have_count(0)
        assert not errors,errors
        print(theme,"alerts, signal list, payment outage and retry passed",flush=True)
        page.close()
    browser.close()
