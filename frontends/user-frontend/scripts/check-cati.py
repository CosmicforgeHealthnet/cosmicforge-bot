"""Synthetic account observations only. Browser API requests stay in memory."""
from pathlib import Path
import runpy
from urllib.parse import urlsplit, parse_qs
from playwright.sync_api import sync_playwright, expect

suite = runpy.run_path(str(Path(__file__).with_name("check-workspace.py")))
base = suite["base"]
stamp = 1767225600000
cursor = "test+page/2="
results = dict(by_asset={
    "USDC":dict(trades=1, wins=1, losses=0, net_pnl="0.00000019"),
    "FDUSD":dict(trades=1, wins=0, losses=1, net_pnl="-0.00000013")
})
payloads = {
    "status":dict(status="stopped",environment="DEMO",kill_switch=dict(engaged=True),
                  engine=dict(last_cycle_at=stamp,stale=True),protection_uncertain=[dict(symbol="TESTUSDC")]),
    "summary":dict(asset=None,windows=dict(today=results,all_time=results)),
    "positions":dict(positions=[dict(trade_plan_id="fixture",symbol="TESTUSDC",side="LONG",
                                    entry_price="100",stop_price="90",target_price="105",quantity="1")]),
    "equity":dict(points=[dict(observed_at=stamp+i*60000,asset="USDC",equity=str(i+100))
                          for i in range(60)],latest=dict(stale=True)),
    "events":dict(events=[dict(event_id="test",at=stamp,event_type="Review event")])
}

def check(browser,theme,width):
    seen=set()
    errors=[]
    def respond(route):
        req=route.request
        url=urlsplit(req.url)
        if not req.url.startswith(base+"/") or req.method!="GET":
            return route.abort()
        prefix="/review-api/api/v1/cati/bots/review/"
        if not url.path.startswith(prefix):
            return suite["mock"](route)
        path=url.path[len(prefix):]
        seen.add(path)
        if path=="trades":
            query=parse_qs(url.query)
            older="cursor" in query
            if older:
                assert query["cursor"]==[cursor]
            trade=dict(trade_id="test",symbol="OLDER" if older else "NEWEST",side="LONG",
                       entry_time=stamp,asset="USDC",state="CLOSED",exit_time=stamp+60000,
                       fees="0.00000017",net_pnl="0.00000019")
            return route.fulfill(json=dict(bot_id="review",trades=[trade],has_more=not older,
                                           next_cursor=None if older else cursor))
        return route.fulfill(json=dict(bot_id="review",**payloads[path]))

    page=browser.new_page(viewport=dict(width=width,height=950),color_scheme=theme,reduced_motion="reduce")
    page.set_default_timeout(10000)
    page.add_init_script('localStorage.setItem("cf_session","1")')
    page.on("pageerror",lambda e: errors.append(str(e)[:80]))
    page.route("**/*",respond)
    page.goto(base+"/dashboard/bots/review")
    def button(name):
        return page.get_by_role("button",name=name,exact=True)
    def visible(text):
        expect(page.get_by_text(text,exact=True).first).to_be_visible()
    for label in ["kill switch engaged","engine data is stale","Stop 90","Target 105",
                  "USDC","0.00000019","FDUSD","-0.00000013","Broker account equity · USDC"]:
        visible(label)
    page.get_by_label("Equity sample size").select_option("50")
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    suite["audit_state"](page,theme+" bot results")
    button("Trade History").click()
    visible("NEWEST")
    visible("0.00000017")
    button("Older").click()
    visible("OLDER")
    expect(button("Older")).to_be_disabled()
    suite["audit_state"](page,theme+" bot history")
    if width < 1024:
        assert page.get_by_role("region",name="Trade history").evaluate("el=>el.scrollWidth<=el.clientWidth")
    button("Newer").click()
    visible("NEWEST")
    button("Activity").click()
    visible("Review event")
    assert seen==set(payloads)|{"trades"}, seen
    assert not errors,errors
    page.close()
    print(theme,"bot monitoring, stale equity, asset separation, precision, cursor and activity passed",flush=True)

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path="/usr/bin/chromium")
    for mode,size in [("dark",390),("light",1440)]:
        check(browser,mode,size)
    browser.close()
