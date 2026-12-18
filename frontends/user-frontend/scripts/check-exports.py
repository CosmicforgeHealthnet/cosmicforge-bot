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
        page.add_init_script('localStorage.setItem("cf_session","1")')
        page.on("pageerror",lambda e: errors.append(str(e)[:110]))
        page.route("**/*",respond)
        def goto(path):page.goto(base+"/dashboard/"+path)
        def button(text):return page.get_by_role("button",name=text,exact=True)
        def capture(name):
            page.evaluate("document.fonts.ready")
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"),name
            page.screenshot(path=out/f"{name}-{theme}.png",full_page=True)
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
        goto("subscription")
        button("Choose Fixture").click()
        button("Cancel").click()
        assert len(writes)==n
        button("Choose Fixture").click()
        button("Continue").click()
        expect(page.get_by_text("Invalid checkout address",exact=False)).to_be_visible()
        assert page.url==base+"/dashboard/subscription"
        assert not errors,errors
        print(theme,"checkout cancellation and HTTP redirect refusal passed",flush=True)
        page.close()
    browser.close()
