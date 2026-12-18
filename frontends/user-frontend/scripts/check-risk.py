"""Offline-only, no backend mutations. Run from frontends/user-frontend with the local review service."""
import runpy,time,os
from playwright.sync_api import sync_playwright,expect
os.makedirs(os.path.join(os.environ["REVIEW_DIR"], "scenarios"), exist_ok=True)
suite=runpy.run_path("scripts/check-workspace.py")
base=suite["base"]
fixtures=suite["fixtures"]
bot=suite["bot"]
requests=[]
scenario="fresh"
def respond(route):
    req=route.request
    if req.method=="POST":
        requests.append(req.url.split("/")[-1])
        if req.url.endswith("/preview"):
            body=req.post_data_json
            now=int(time.time()*1000)
            row=dict(schema_version=body["schema_version"],request_id=body["request_id"],broker_account_id=body["broker_account_id"],evaluated_at=now,
                environment="DEMO",exchange="Test",effective_budget="100",can_deploy=True,blockers=[],requirements=[],
                account=dict(equity="500",observed_at=now),consent=dict(version="1",text="Isolated consent"),
                money=dict(risk_level=body["risk_level"],budget=dict(currency="USDT",amount="100"),max_positions=1,leverage_ceiling="1",
                    risk_per_trade="1",daily_loss_pause="1",drawdown_stop_threshold="5",max_open_risk="2",drawdown_reduce_threshold="2"))
            if scenario=="incomplete":row.pop("money")
            if scenario=="stale":row["account"]["observed_at"]=now-3600000
            if scenario=="refuse":row.update(can_deploy=False,blockers=[dict(code="BLOCKED",message="Test refusal")])
            if scenario=="mismatch":row["broker_account_id"]="wrong"
            return route.fulfill(json=row)
        if req.url.endswith("/one/stop"):return route.fulfill(json=dict(status="stopped"))
        return route.fulfill(status=409,json=dict(detail="Blocked in review"))
    return suite["mock"](route)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path="/usr/bin/chromium")
    ctx=browser.new_context(viewport=dict(width=1280,height=950),reduced_motion="reduce")
    ctx.add_cookies([dict(name="cf_csrf",value="isolated",url=base)])
    ctx.add_init_script('localStorage.setItem("cf_session","1")')
    ctx.route("**/*",respond)
    p=ctx.new_page()
    p.set_default_timeout(12000)
    p.on("pageerror",lambda e: print(str(e)[:110]))
    def capture(name):
        p.evaluate("""() => {
            const bar=document.querySelector('dialog[open]')||document.body;
            const label=document.createElement('div');
            label.innerText='TEST FIXTURE   /   No financial activity or live account';
            label.style='padding:8px;font:700 14px Arial;background:#fff0bf;color:#402000;text-align:center';
            bar.prepend(label)
        }""")
        p.wait_for_timeout(500)
        p.screenshot(path=os.path.join(os.environ["REVIEW_DIR"],"scenarios",name+".png"),full_page=True)
    fixtures["/bot-instances"]=[dict(bot,mode="live")]
    p.goto(base+"/dashboard/bots")
    p.get_by_title("Start",exact=True).click()
    dialog=p.locator("dialog[open]")
    expect(dialog.get_by_text("Start live bot",exact=True)).to_be_disabled()
    capture("unknown-environment")
    dialog.get_by_role("checkbox").check()
    expect(dialog.get_by_text("Start live bot",exact=True)).to_be_enabled()
    dialog.get_by_text("Cancel").click()
    assert "start" not in requests
    print("Unknown broker environment required live acknowledgement. Cancel sent no start.")
    fixtures["/bot-instances"]=[dict(bot,id="one",status="active"),dict(bot,id="two",status="paused")]
    p.reload()
    p.get_by_text("Stop all bots",exact=True).click()
    assert "stop" not in requests
    dialog.get_by_text("Stop all bots",exact=True).click()
    expect(p.get_by_text("could NOT be stopped",exact=False)).to_be_visible()
    capture("partial-stop")
    assert requests.count("stop")==2
    print("Mixed stop-all responses surfaced one failure after explicit confirmation.")
    fixtures["/brokers/accounts"]=dict(accounts=[dict(id="review",label="Test venue",broker_id="binance",market_type="crypto",status="connected",environment="demo")])
    p.goto(base+"/dashboard/auto-pilot")
    budget=p.get_by_placeholder("e.g. 1000")
    budget.fill("100")
    consent=p.get_by_label("Isolated consent")
    consent.check()
    deploy=p.get_by_text("Deploy demo bot",exact=True)
    expect(deploy).to_be_enabled()
    budget.fill("101")
    expect(consent).not_to_be_checked()
    expect(deploy).to_be_disabled()
    print("Changing budget reset deployment acknowledgement.")
    scenario="incomplete"
    budget.fill("101.5")
    expect(p.get_by_text("Risk limits are missing",exact=False)).to_be_visible()
    expect(p.get_by_text("Deploy bot",exact=True)).to_be_disabled()
    print("Incomplete risk preview blocked.")
    scenario="stale"
    budget.fill("102")
    expect(p.get_by_text("out of date",exact=False).first).to_be_visible()
    expect(deploy).to_be_disabled()
    capture("stale-preview")
    scenario="refuse"
    budget.fill("103")
    expect(p.get_by_text("Test refusal",exact=False).first).to_be_visible()
    expect(deploy).to_be_disabled()
    scenario="mismatch"
    budget.fill("104")
    expect(p.get_by_text("Account or request mismatch",exact=False).first).to_be_visible()
    assert "deploy" not in requests
    print("Stale, refused and account-mismatched previews blocked. No deployment sent.")
    browser.close()
