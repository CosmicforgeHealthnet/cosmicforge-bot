"""Owner-scoped settings and connection maintenance. No broker or API access."""
import runpy
from urllib.parse import urlsplit, parse_qs
from playwright.sync_api import sync_playwright, expect
suite=runpy.run_path("scripts/check-workspace.py")
base=suite["base"]
data=suite["fixtures"]
account=dict(id="review",broker_id="binance",label="Fixture",market_type="crypto",environment="demo")
data.update({
    "/brokers/catalog":dict(brokers=[]),
    "/brokers/review":dict(account=account),
    "/cati/runtime/status":dict(accounts=[]),
    "/market-status":dict(markets={}),
    "/summary":dict(capital=dict(total_equity=0.005,available_balance=0.003,unrealized_pnl=0,currency="TEST")),
    "/transfer-capabilities":dict(environment="DEMO",internal_transfer=dict(usable=False)),
    "/internal-transfers":dict(transfers=[]),
})
writes=[]
errors=[]
def respond(route):
    req=route.request
    if not req.url.startswith(base+"/"):return route.abort()
    url=urlsplit(req.url)
    if req.method=="GET":
        if not url.path.startswith("/review-api/"):return route.continue_()
        if url.path.endswith("/wallets"):
            asset=parse_qs(url.query)["assets"][0]
            return route.fulfill(json=dict(wallets=[dict(native_type="Fixture",balances={asset:dict(transferable="0.001")})]))
        for key,value in data.items():
            if url.path.endswith(key):return route.fulfill(json=value)
        return route.fulfill(status=503,json={})
    assert req.headers.get("x-csrf-token")=="isolated"
    assert url.path.startswith("/review-api/api/v1/brokers/review")
    action=url.path.split("/")[-1]
    writes.append(action)
    if action=="sync":return route.abort("internetdisconnected")
    if action=="transfer-settings":
        assert req.method=="PUT"
        data["/transfer-settings"].update(req.post_data_json)
        return route.fulfill(json=data["/transfer-settings"])
    if action=="disconnect":account.update(status="disconnected")
    if action=="review":
        assert req.method=="DELETE"
        data["/brokers/accounts"]["accounts"]=[]
    return route.fulfill(json=dict(success=True))
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path="/usr/bin/chromium")
    for theme,width in [("dark",390),("light",1440)]:
        writes.clear()
        account.update(status="connected")
        data["/brokers/accounts"]=dict(accounts=[account])
        policy=data["/transfer-settings"]=dict(mode="MANUAL_TRANSFER",max_transfer_pct="0.25")
        page=browser.new_page(viewport=dict(width=width,height=950),color_scheme=theme,reduced_motion="reduce")
        page.context.add_cookies([dict(name="cf_csrf",value="isolated",url=base)])
        page.add_init_script('localStorage.setItem("cf_session","1")')
        page.on("pageerror",lambda e: errors.append(str(e)[:110]))
        page.route("**/*",respond)
        def button(text):return page.get_by_role("button",name=text,exact=True)
        def confirm(text):page.locator("dialog[open]").get_by_role("button",name=text,exact=True).click()
        page.goto(base+"/dashboard/brokers")
        menu=button("Account actions for Fixture")
        suite["audit_state"](page,theme+" broker actions")
        menu.click()
        page.keyboard.press("Escape")
        expect(menu).to_be_focused()
        menu.click()
        button("Check Connection").click()
        confirm("Revalidate")
        expect(page.get_by_text("Connection check passed.",exact=False)).to_be_visible()
        page.get_by_text("Markets, permissions",exact=False).first.click()
        save=button("Save policy")
        expect(save).to_be_disabled()
        page.get_by_label("Minimum free margin").fill("0x10")
        expect(save).to_be_disabled()
        page.get_by_label("Minimum free margin").fill("25")
        page.get_by_label("Allowed assets").fill("test, b")
        page.get_by_label("Allowed wallets").fill("a,b")
        page.get_by_label("Allowed routes").fill("a->")
        expect(save).to_be_disabled()
        page.get_by_label("Allowed routes").fill("a->b")
        suite["audit_state"](page,theme+" routing policy")
        save.click()
        confirm("Cancel")
        assert writes==["validate"]
        save.click()
        confirm("Apply policy")
        expect(page.get_by_text("Policy saved")).to_be_visible()
        assert policy==dict(mode="MANUAL_TRANSFER",max_transfer_pct="0.25",min_free_margin="25",
                            asset_allowlist=["TEST","B"],wallet_allowlist=["A","B"],allowed_routes=["A->B"]),policy
        page.get_by_label("Emergency disable").check()
        button("Discard edits").click()
        expect(page.get_by_label("Emergency disable")).not_to_be_checked()
        page.get_by_label("asset",exact=True).fill("TEST")
        button("Check wallet balances for TEST").click()
        expect(page.get_by_text("transferable 0.001 TEST",exact=False)).to_be_visible()
        page.evaluate("window.dispatchEvent(new Event('offline'))")
        button("Sync instruments").click()
        expect(page.get_by_text("Instrument sync failed.",exact=False)).to_be_visible()
        page.evaluate("window.dispatchEvent(new Event('online'))")
        button("Reconcile transfers").click()
        expect(page.get_by_text("Reconciliation returned.",exact=False)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        menu.click()
        button("Disconnect").click()
        confirm("Disconnect")
        expect(page.get_by_text("Markets, permissions",exact=False)).to_have_count(0)
        menu.click()
        button("Remove").click()
        confirm("Remove account")
        expect(menu).to_have_count(0)
        assert not errors,errors
        assert writes==["validate","transfer-settings","sync","reconcile","disconnect","review"],writes
        print(theme,"revalidation, policy validation, cancellation, limits, wallet scope, reconciliation, disconnect and removal passed",flush=True)
        page.close()
    browser.close()
