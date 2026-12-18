"""Loopback only. Exercise signal filtering and preference writes in memory."""
from pathlib import Path
import runpy
from urllib.parse import urlsplit, parse_qs
from playwright.sync_api import sync_playwright, expect

suite = runpy.run_path(str(Path(__file__).with_name('check-workspace.py')))
base = suite['base']
signal = dict(id="sample", symbol="TEST", asset_class="crypto", side="BUY", status="ACTIVE",
              entry_price=100, stop_loss=95, take_profit_1=105, risk_reward=1,
              confidence_score=90, expires_at="2099-12-01T00:00:00Z")

def check(browser, theme, width):
    prefs = dict(user_id="fixture", favorite_symbols=[], hidden_symbols=[], minimum_confidence=70,
                 risk_style="balanced", majors_only=False, notifications_enabled=False)
    writes, errors = [], []
    def respond(route):
        req = route.request
        url = urlsplit(req.url)
        if not req.url.startswith(base+"/"):
            return route.abort()
        prefix = "/review-api/api/signals/"
        if not url.path.startswith(prefix):
            if req.method != "GET":
                return route.fulfill(status=403,json={})
            return suite["mock"](route)
        path = url.path[len(prefix):]
        if req.method != "GET":
            assert req.headers.get("x-csrf-token") == "isolated"
            writes.append((req.method,path))
            if path == "preferences":
                value = req.post_data_json["minimum_confidence"]
                if value == 80:
                    return route.fulfill(status=422,json={})
                prefs["minimum_confidence"] = value
            else:
                key = {"preferences/favorites/TEST":"favorite_symbols",
                       "preferences/hidden/TEST":"hidden_symbols"}[path]
                prefs[key] = ["TEST"] if req.method == "POST" else []
            return route.fulfill(json=prefs)
        q = parse_qs(url.query)
        if path in ("active","history"):
            offset = int(q["offset"][0])
            assert q["asset_class"] == ["crypto"] and q["limit"] == ["24"]
            status = q.get("status",["ACTIVE"])[0]
            if path == "history":
                assert status in ("TP1_HIT","EXPIRED")
            else:
                assert status == "ACTIVE"
            items = [dict(signal,status=status,symbol="SECOND" if offset else "TEST")]
            if prefs["hidden_symbols"]:
                items = []
            return route.fulfill(json=dict(items=items,offset=offset,limit=24,count=25))
        if path == "performance":
            return route.fulfill(json=dict(active_signals=25,win_rate=42))
        if path == "preferences":
            return route.fulfill(json=prefs)
        if path == "sample":
            return route.fulfill(json=signal)
        return route.fulfill(json=dict(items=[],count=0))

    page = browser.new_page(viewport=dict(width=width,height=950),color_scheme=theme,reduced_motion="reduce")
    page.context.add_cookies([dict(name="cf_csrf",value="isolated",url=base)])
    page.add_init_script('localStorage.setItem("cf_session","1")')
    page.on("pageerror",lambda e: errors.append(str(e)[:80]))
    page.route("**/*",respond)
    page.set_default_timeout(7000)
    page.goto(base+"/dashboard/signals")
    def button(name):
        return page.get_by_role("button",name=name,exact=True)
    expect(page.get_by_text("42%",exact=True)).to_be_visible()
    expect(button("Details")).to_be_visible()
    suite["audit_state"](page,theme+" signal")
    button("Next").click()
    expect(page.get_by_text("SECOND",exact=True)).to_be_visible()
    button("Previous").click()
    expect(page.get_by_text("TEST",exact=True)).to_be_visible()
    button("Details").click()
    dialog = page.get_by_role("dialog",name="Signal details")
    expect(dialog.get_by_text("TEST",exact=True)).to_be_visible()
    suite["audit_state"](page,theme+" signal detail")
    page.keyboard.press("Escape")
    expect(button("Details")).to_be_focused()
    button("Save").click()
    button("Saved").click()
    button("Hide").click()
    expect(button("Details")).to_have_count(0)
    button("Show TEST").click()
    expect(button("Details")).to_be_visible()
    field = page.locator("#confidence")
    field.fill("80")
    button("Apply").click()
    expect(page.get_by_text("Could not save",exact=False)).to_be_visible()
    field.fill("75")
    button("Apply").click()
    expect(page.get_by_text("Min confidence 75%")).to_be_visible()
    page.get_by_label("Signal status",exact=True).select_option("TP1_HIT")
    expect(page.get_by_text("Target reached",exact=True)).to_be_visible()
    suite["audit_state"](page,theme+" signal history")
    expect(page.get_by_text("Entry window remaining",exact=False)).to_have_count(0)
    button("Expired").click()
    expect(page.get_by_text("Entry window expired",exact=True)).to_be_visible()
    assert [w[0] for w in writes]==["POST","DELETE","POST","DELETE","PUT","PUT"]
    assert not errors, errors
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    page.close()
    print(theme,"signal pages, status, keyboard, preferences and refusal recovery passed",flush=True)

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path="/usr/bin/chromium")
    for mode,size in [("dark",390),("light",1440)]:
        check(browser,mode,size)
    browser.close()
