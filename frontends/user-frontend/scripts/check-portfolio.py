"""Simulated wallet transfers and incomplete portfolio totals. No provider traffic."""
from pathlib import Path
import runpy
from playwright.sync_api import sync_playwright,expect
suite=runpy.run_path(str(Path(__file__).with_name("check-workspace.py")))
base=suite["base"]
tx=dict(account_id="fixture",broker="Example",type="INTERNAL_TRANSFER",timestamp=1767225600000,
        asset="TEST",status="SUCCESS",amount=0.00000017)
def check(browser,theme,width):
    errors=[]
    partial=True
    summary=dict(environment="LIVE",mixed_environments=True,total_portfolio_value=27,
                 total_unrealized_pnl=-3,total_day_pnl_percent=-10)
    data=suite["fixtures"]
    data["/portfolio/summary"]=dict(summary=summary,allocation=[],positions=[],recent_activity=[],
            account_errors=[dict(account_id="error",broker_id="test")],
            by_environment=dict(DEMO=dict(equity=257,available=230),LIVE=dict(equity=27,available=20)),
            account_details=dict(wallet_balance=30,margin_balance=27,available_balance=20,unrealized_pnl=-3))
    def respond(route):
        if route.request.method!="GET":
            return route.abort()
        if route.request.url==base+"/review-api/api/portfolio/transactions":
            return route.fulfill(json=dict(transactions=[dict(tx,direction=x,tx_id=x) for x in ["IN","OUT"]],
                                           errors=dict(fixture="failure") if partial else {}))
        return suite["mock"](route)
    page=browser.new_page(viewport=dict(width=width,height=950),color_scheme=theme,reduced_motion="reduce",locale="en-US")
    page.set_default_timeout(12000)
    page.add_init_script('localStorage.setItem("cf_session","1")')
    page.on("pageerror",lambda e: errors.append(str(e)[:80]))
    page.route("**/*",respond)
    page.goto(base+"/dashboard/portfolio")
    for label in ["+0.00000017 TEST","−0.00000017 TEST","DEMO equity","LIVE equity","-10.00% of wallet balance"]:
        expect(page.get_by_text(label,exact=True)).to_be_visible(timeout=12000)
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    suite["audit_state"](page,theme+" portfolio")
    warning=page.get_by_role("alert").filter(has_text="History is incomplete")
    partial=False
    warning.get_by_role("button",name="Retry").click()
    expect(warning).to_have_count(0)
    page.get_by_title("Hide balances").click()
    expect(page.get_by_text("+0.00000017 TEST",exact=True)).to_have_count(0)
    page.get_by_role("button",name="Show balances").click()
    summary.update(environment=None,total_portfolio_value=0,mixed_environments=False)
    page.reload()
    expect(page.get_by_text("No verified account reading.",exact=False)).to_be_visible()
    expect(page.get_by_text("Margin Balance",exact=True)).to_have_count(0)
    assert not errors,errors
    print(theme,"internal transfers, small values, unavailable balances, partial errors, privacy and retry passed",flush=True)
    page.close()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path="/usr/bin/chromium")
    for mode,size in [("dark",320),("light",1440)]:
        check(browser,mode,size)
    browser.close()
