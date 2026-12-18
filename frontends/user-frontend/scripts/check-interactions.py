"""Run only on the /review-api build with the isolated review server."""
from pathlib import Path
import runpy
import time
from playwright.sync_api import sync_playwright, expect

suite = runpy.run_path(str(Path(__file__).with_name("check-workspace.py")))
base = suite["base"]
fixtures = suite["fixtures"]
fixtures["/brokers/accounts"] = dict(accounts=[dict(
    id="review", label="Test venue", broker_id="binance",
    market_type="crypto", status="connected", environment="demo")])
fixtures["/wallets"] = dict(wallets=[])
fixtures["/transfer-capabilities"] = dict(environment="DEMO", internal_transfer=dict(usable=True))
fixtures["/internal-transfers"] = dict(transfers=[])
fixtures["/brokers/catalog"]=dict(brokers=[dict(id="mt5",name="MetaTrader 5",market_types=["forex"],features=[],is_available=True)])
session=dict(session_id="test-only",expires_at="2099-01-01T00:00:00Z",status="pending")
fixtures["/mt/connect/status"]=dict(status="paired",broker_id="mt5",environment="demo",account=dict(login="1234"),expires_at=session["expires_at"])
finishes=[]
sent = []
def respond(route):
    req = route.request
    if req.url.startswith(base+"/review-api/") and req.method == "POST":
        if req.url.endswith("/mt/pairing-sessions"):
            assert req.post_data_json==dict(broker_id="mt5",environment="demo")
            return route.fulfill(json=session)
        if req.url.endswith("/mt/connect/finish"):
            finishes.append(req.post_data_json)
            return route.fulfill(json=dict(account_id="review"))
        if req.url.endswith("/capital-transfer-plan"):
            now = int(time.time()*1000)
            return route.fulfill(json=dict(plan_id="dry", broker_account_id="review",
                broker="review", environment="DEMO", amount="1.25", asset="USDT",
                physical_transfer_required=True, dry_run=True, observed_at_ms=now-20,
                valid_until_ms=now+60000, route=dict(source_wallet="funding", destination_wallet="trading"),
                policy_decision=dict(eligible=True)))
        if req.url.endswith("/internal-transfers"):
            sent.append(req.headers.get("idempotency-key"))
            return route.fulfill(json=dict(status="pending"))
    return suite["mock"](route)

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    ctx = browser.new_context(viewport=dict(width=390,height=844),color_scheme="light",reduced_motion="reduce")
    ctx.route("**/*", respond)
    p = ctx.new_page()
    p.set_default_timeout(12000)
    p.goto(base+"/")
    p.emulate_media(color_scheme="dark")
    expect(p.locator("html")).to_have_attribute("data-theme","dark")
    other = ctx.new_page()
    other.goto(base+"/login")
    p.get_by_label("Appearance").first.select_option("light")
    expect(other.locator("html")).to_have_attribute("data-theme","light")
    p.reload()
    expect(p.locator("html")).to_have_attribute("data-theme","light")
    print("System change, explicit preference, cross-tab and reload passed")
    other.close()
    p.goto(base+"/dashboard/security")
    p.wait_for_url(base+"/login")
    print("Signed-out security deep link redirected to login")
    ctx.add_cookies([dict(name="cf_csrf",value="isolated",url=base)])
    p.evaluate('localStorage.setItem("cf_session","1")')
    p.goto(base+"/dashboard")
    p.get_by_label("Open navigation").click()
    p.keyboard.press("Escape")
    expect(p.locator("dialog.rail")).not_to_be_visible()
    p.get_by_label("Find a page").first.click()
    p.get_by_label("Search navigation").fill("Security")
    p.locator("dialog[open]").get_by_text("Security",exact=True).first.click()
    p.wait_for_url(base+"/dashboard/security")
    print("Mobile drawer, Escape and navigation search passed")
    p.goto(base+"/dashboard/brokers")
    p.get_by_text("Markets, permissions",exact=False).first.click()
    for label,value in [("amount","1.25"),("source wallet","funding"),("destination wallet","trading")]:
        p.get_by_label(label,exact=True).fill(value)
    p.get_by_text("Plan (dry run)").click()
    approve = p.get_by_text("Approve & execute")
    approve.click()
    p.locator("dialog[open]").get_by_text("Cancel").click()
    expect(p.locator("dialog[open]")).to_have_count(0)
    assert not sent
    approve.click()
    p.locator("dialog[open]").get_by_text("Approve transfer").click()
    expect(approve).to_be_disabled()
    p.wait_for_timeout(500)
    assert len(sent)==1 and sent[0].startswith("dry-"), sent
    print("Mocked transfer cancellation, confirmation, idempotency key and duplicate guard passed")
    p.get_by_text("Connect New Broker").first.click()
    p.get_by_role("button",name="Forex",exact=True).click()
    p.get_by_label("Connect MetaTrader 5").click()
    verify=p.get_by_text("Verify and link account")
    expect(verify).to_be_enabled()
    assert not finishes
    verify.click()
    p.locator("dialog[open]").get_by_text("Cancel").click()
    assert not finishes
    verify.click()
    p.locator("dialog[open]").get_by_text("Link account",exact=True).click()
    expect(p.get_by_text("Account saved",exact=True)).to_be_visible()
    assert finishes==[dict(session_id="test-only")]
    print("Mocked demo connector registration, cancellation and explicit completion passed")
    p.goto(base+"/dashboard/backtests/new")
    expect(p.get_by_text("Awaiting CATI artifact")).to_be_disabled()
    print("Simulation gate passed")
    fixtures["/kyc/checklist"]=dict(case_status="under_review")
    fixtures["/kyc/documents"]=dict(documents=[dict(id="doc",doc_type="passport",has_front=True,status="uploaded")])
    p.goto(base+"/dashboard/kyc/id-upload")
    expect(p.get_by_text("Documents are locked",exact=False)).to_be_visible()
    expect(p.get_by_text("Remove for replacement")).to_have_count(0)
    fixtures["/kyc/checklist"]=dict(case_status="in_progress")
    p.reload()
    p.get_by_text("Remove for replacement").click()
    p.locator("dialog[open]").get_by_text("Cancel").click()
    expect(p.get_by_text("Remove for replacement")).to_be_visible()
    print("KYC review lock and replacement cancellation passed")
    fixtures["/bot-instances"]=[suite["bot"]]
    p.goto(base+"/dashboard/bots")
    p.get_by_label("Archive stopped bot").click()
    p.locator("dialog[open]").get_by_text("Cancel").click()
    expect(p.get_by_label("Archive stopped bot")).to_be_visible()
    print("Stopped bot archive cancellation passed")
    browser.close()
