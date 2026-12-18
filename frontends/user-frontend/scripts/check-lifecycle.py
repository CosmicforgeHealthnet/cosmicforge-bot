"""Loopback-only UI exercise with synthetic responses. All API traffic is intercepted."""
import runpy
from urllib.parse import urlsplit, parse_qs
from playwright.sync_api import sync_playwright,expect
suite=runpy.run_path("scripts/check-workspace.py")
base=suite["base"]
data=suite["fixtures"]
bot=suite["bot"]
writes=[]
errors=[]
plan=dict(id="plan_test",name="Fixture",price=100,currency="USD",interval="month",features=[])
data["/billing/plans"]=dict(plans=[plan])
data["/brokers/accounts"]=dict(accounts=[dict(id="review",broker_id="isolated",label="Fixture",status="connected",environment="demo")])
def handle(route):
    req=route.request
    if not req.url.startswith(base+"/"):return route.abort()
    path=urlsplit(req.url).path
    if req.method=="GET":
        if not path.startswith("/review-api/"):return route.continue_()
        if path.endswith("/billing/checkout-status"):
            case=parse_qs(urlsplit(req.url).query)["session_id"][0]
            if case=="wrong":return route.fulfill(status=404,json={})
            if case=="active":return route.fulfill(json={"status":"active"})
            return route.fulfill(status=503,json={})
        for key,value in data.items():
            if path.endswith(key):return route.fulfill(json=value)
        return route.fulfill(status=503,json={})
    assert req.headers.get("x-csrf-token")=="isolated"
    if path.endswith("/subscription/manage"):
        action=req.post_data_json["action"]
        writes.append(action)
        if action=="portal":return route.fulfill(json={"portal_url":"http://example.invalid/refused"})
        assert action in {"cancel","resume"}
        data["/billing/subscription"]["cancel_at_period_end"]=action=="cancel"
        return route.fulfill(json=dict(status="canceled" if action=="cancel" else "resumed"))
    assert path.startswith("/review-api/api/v1/bot-instances/review")
    action="delete" if req.method=="DELETE" else path.split("/")[-1]
    writes.append(action)
    if action in ["archive","delete"]:data["/bot-instances"]=[]
    else:bot["status"]={"start":"active","stop":"stopped","pause":"paused"}[action]
    return route.fulfill(json=dict(status=bot["status"]))
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path="/usr/bin/chromium")
    for theme,width in [("light",390),("dark",1440)]:
        page=browser.new_page(viewport=dict(width=width,height=950),color_scheme=theme,reduced_motion="reduce")
        page.context.add_cookies([dict(name="cf_csrf",value="isolated",url=base)])
        page.add_init_script('localStorage.setItem("cf_session","1")')
        page.on("pageerror",lambda e: errors.append(str(e)[:110]))
        page.route("**/*",handle)
        def button(text):return page.get_by_role("button",name=text,exact=True)
        def action(text):page.get_by_title(text,exact=True).click()
        def confirm(text):page.locator("dialog[open]").get_by_role("button",name=text,exact=True).click()
        writes.clear()
        bot.update(status="stopped",mode="paper")
        data["/bot-instances"]=[bot]
        page.goto(base+"/dashboard/bots")
        page.evaluate("""Object.defineProperty(navigator,'clipboard',{value:{
            writeText: async value => {
                if (!window.allowCopy) throw Error('Denied')
                window.copiedValue = value
            }
        }})""")
        copy=button("Copy Bot ID review")
        copy.focus()
        page.keyboard.press("Enter")
        expect(page.get_by_text("Clipboard unavailable.",exact=False)).to_be_visible()
        expect(page.get_by_text("Copied",exact=True)).to_have_count(0)
        page.evaluate("window.allowCopy=true")
        copy.click()
        expect(page.get_by_text("Copied",exact=True)).to_be_visible()
        assert page.evaluate("window.copiedValue")=="review"
        print(theme,"keyboard copy, denied permission and explicit retry passed",flush=True)
        action("Start")
        expect(page.get_by_title("Delete",exact=True)).to_be_disabled()
        suite["audit_state"](page,theme+" active bot")
        action("Pause")
        action("Start")
        expect(page.get_by_title("Pause",exact=True)).to_be_visible()
        action("Stop")
        confirm("Cancel")
        assert writes==["start","pause","start"]
        action("Stop")
        confirm("Stop Instance")
        action("Archive stopped bot")
        bot["status"]="active"
        confirm("Archive")
        expect(page.get_by_text("Only a stopped bot can be archived.",exact=False)).to_be_visible()
        assert "archive" not in writes
        bot["status"]="stopped"
        page.reload()
        action("Archive stopped bot")
        confirm("Archive")
        expect(page.get_by_title("Start",exact=True)).to_have_count(0)
        data["/bot-instances"]=[bot]
        page.reload()
        action("Delete")
        confirm("Cancel")
        assert "delete" not in writes
        action("Delete")
        suite["audit_state"](page,theme+" remove dialog")
        confirm("Remove bot")
        expect(page.get_by_title("Start",exact=True)).to_have_count(0)
        assert writes==["start","pause","start","stop","archive","delete"],writes
        print(theme,"paper lifecycle, cancellation, stale archive guard, archive and deletion passed",flush=True)
        writes.clear()
        data["/billing/subscription"]=dict(plan=plan,status="active",usage={},entitlements={},portal_available=True)
        page.goto(base+"/dashboard/subscription")
        suite["audit_state"](page,theme+" billing")
        button("Cancel Renewal").click()
        confirm("Cancel")
        assert not writes
        button("Cancel Renewal").click()
        confirm("Confirm")
        button("Resume Renewal").click()
        confirm("Resume")
        expect(button("Cancel Renewal")).to_be_visible()
        button("Manage payment & receipts").click()
        expect(page.get_by_text("The billing portal is not available.",exact=False)).to_be_visible()
        assert writes==["cancel","resume","portal"],writes
        for key,title in [("wrong","We could not verify this payment"),("active","Payment confirmed"),("fail","Payment status unavailable")]:
            page.goto(base+"/payment/success?session_id="+key)
            expect(page.get_by_role("heading",name=title)).to_be_visible(timeout=12000)
        assert not errors,errors
        print(theme,"renewal cancel and resume, unsafe portal rejection, wrong, active and unavailable payment fixtures passed",flush=True)
        page.close()
    browser.close()
