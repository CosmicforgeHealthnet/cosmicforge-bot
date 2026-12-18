"""Historical results, export scope, draft safety and checkout safeguards on isolated credentials."""
import json,os,runpy
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
from playwright.sync_api import sync_playwright,expect
suite=runpy.run_path(str(Path(__file__).with_name("check-workspace.py")))
base=suite["base"]
out=Path(os.environ["REVIEW_DIR"])/"integration"
out.mkdir(exist_ok=True,parents=True)
ts="2026-01-01T00:00:00Z"
run=dict(id="review",name="Historical fixture",symbols=["TEST"],timeframe="1h",strategy_id="test",status="completed",initial_capital=100,created_at=ts,start_date=ts,end_date=ts,metrics=dict(win_rate=60,max_drawdown=4.75,net_pnl=5,gross_pnl=6,total_fees=1,total_trades=5))
data=suite["fixtures"]
data.update({
 "/backtests/":dict(items=[run],total=1,page=1,size=20),
 "/backtests/review":run,
 "/review/equity":dict(datapoints=[dict(timestamp=ts,equity=105)]),
 "/review/fills":dict(items=[dict(timestamp=ts,price=10,quantity=1,fee_usdt=1,pnl=0,symbol="TEST",side="BUY")],total=1,page=1,size=50),
 "/brokers/accounts":dict(accounts=[dict(id="review",label="Fixture",broker_id="isolated",environment="demo")]),
 "/billing/plans":dict(plans=[dict(id="plan_test",name="Fixture",price=100,currency="USD",interval="month",features=[])]),
})
writes=[]
errors=[]
def respond(route):
    req=route.request
    url=urlsplit(req.url)
    if not req.url.startswith(base+"/"):return route.abort()
    if not url.path.startswith("/review-api/"):return route.continue_()
    if req.method!="GET":
        writes.append(url.path)
        if url.path.endswith("/alerts/acknowledge-all"):
            data["/notifications/alerts"]["alerts"][0]["acknowledged"]=True
            return route.fulfill(json={})
        if url.path.endswith("/billing/checkout"):return route.fulfill(json=dict(checkout_url="http://example.invalid/blocked"))
        return route.fulfill(status=403,json={})
    if "/tax/report/" in url.path:
        year=int(url.path.split("/")[-1])
        return route.fulfill(json=dict(tax_year=year,currency="USDT",method="execution_based",summary=dict(total_trades=7 if "broker_account_id" in url.query else 10,net_pnl=1),trades=[]))
    if "/tax/export/" in url.path:
        assert parse_qs(url.query)=={"broker_account_id":["review"]}
        ext=url.path.split("/")[-1]
        return route.fulfill(content_type={"csv":"text/csv","pdf":"application/pdf","json":"application/json"}[ext],body="{}")
    for key,value in data.items():
        if url.path.endswith(key):return route.fulfill(json=value)
    return route.fulfill(status=503,json={})
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path="/usr/bin/chromium")
    for theme,width in [("dark",390),("light",1440)]:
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
            suite["audit_state"](page,theme+" download view")
            label = page.evaluate_handle("""() => {
                const label = document.createElement('div')
                label.textContent = 'TEST FIXTURE · Synthetic data'
                label.style.cssText = 'position:fixed;top:0;right:0;z-index:2147483647;font:600 12px sans-serif;background:#142340;color:white;padding:5px 10px'
                document.body.append(label)
                return label
            }""")
            page.screenshot(path=out/f"{name}-{theme}.png",full_page=True)
            label.evaluate("element => element.remove()")
        n=len(writes)
        goto("backtests/new")
        with page.expect_download() as save:
            button("Download draft").click()
        assert json.loads(save.value.path().read_text())["strategy_id"]=="cati"
        expect(button("Awaiting CATI artifact")).to_be_disabled()
        goto("backtests")
        expect(page.get_by_text("60.0%",exact=True)).to_be_visible()
        button("View").click()
        expect(page.get_by_text("60.0%",exact=True)).to_be_visible()
        expect(page.get_by_text("4.75%",exact=True)).to_be_visible()
        capture("history")
        button("Trades (5)").click()
        expect(page.get_by_text("0.00",exact=True)).to_be_visible()
        button("Setup").click()
        expect(page.get_by_text("Run Configuration")).to_be_visible()
        print(theme,"local draft, run metrics in percentage points, zero P&L and setup passed",flush=True)
        goto("analytics?tab=tax")
        expect(page.get_by_text("10 executions",exact=False)).to_be_visible()
        page.get_by_role("combobox",name="Account",exact=True).select_option("review")
        expect(page.get_by_text("7 executions",exact=False)).to_be_visible()
        capture("tax")
        for ext in ["csv","pdf","json"]:
            with page.expect_download() as save:button("Export "+ext.upper()).click()
            assert save.value.suggested_filename.endswith("."+ext)
        assert len(writes)==n
        print(theme,"tax year, account scope, CSV, PDF and JSON download routing passed",flush=True)
        data["/analytics/trades"]=dict(trades=[dict(id="f1",timestamp_utc=ts,symbol="TEST",quote_currency="USDT",action="CLOSE",side="SELL",qty=2,price=10,realized_pnl=-3,fee=0)],pagination=dict(total_pages=1))
        goto("analytics?tab=trades&sub=fills")
        with page.expect_download() as save:button("Export page CSV").click()
        text=save.value.path().read_text()
        assert '"TEST"' in text and ',-3,' in text and 'broker_account' not in text
        button("View").click()
        expect(page.get_by_role("dialog",name="Fill details")).to_be_visible()
        page.keyboard.press("Escape")
        expect(button("View")).to_be_focused()
        data["/brokers/accounts"]["accounts"][0].update(market_type="forex",broker_id="oanda",status="connected")
        data["/forex/instruments"]=dict(source="fallback",instruments=[dict(symbol="TESTPAIR")])
        goto("auto-pilot")
        page.get_by_text("Forex",exact=True).click()
        expect(page.get_by_text("No verified broker instruments available.")).to_be_visible()
        expect(button("Start Paper Trading")).to_be_disabled()
        data["/forex/instruments"]["source"]="broker"
        page.reload()
        page.get_by_text("Forex",exact=True).click()
        button("TESTPAIR").click()
        page.get_by_label("Trade amount in USDT").fill("20")
        button("Start Paper Trading").click()
        expect(page.get_by_text("The minimum fixed amount",exact=False)).to_be_visible()
        assert len(writes)==n
        print(theme,"fill CSV, keyboard focus restoration, FX fallback and minimum gate passed",flush=True)
        goto("subscription")
        button("Choose Fixture").click()
        button("Cancel").click()
        assert len(writes)==n
        button("Choose Fixture").click()
        button("Continue").click()
        expect(page.get_by_text("Invalid checkout address",exact=False)).to_be_visible()
        assert page.url==base+"/dashboard/subscription"
        data["/notifications/alerts"]=dict(alerts=[dict(id=12,ts=ts,severity="info",message="Test notice",acknowledged=False)])
        page.reload()
        bell=button("Notifications").first
        bell.click()
        expect(page.get_by_text("Test notice")).to_be_visible()
        suite["audit_state"](page,theme+" alert menu")
        button("Mark all read").click()
        expect(button("Mark all read")).to_have_count(0)
        assert writes[-1].endswith("/alerts/acknowledge-all")
        page.keyboard.press("Escape")
        expect(bell).to_be_focused()
        assert not errors,errors
        print(theme,"checkout cancellation and HTTP redirect refusal passed",flush=True)
        page.close()
    browser.close()
