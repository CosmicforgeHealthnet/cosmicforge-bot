"""Simulate a 1440x1000 display at doubled pixel density with 720 CSS pixels. Check anonymous access."""
import runpy, os
from playwright.sync_api import sync_playwright
suite=runpy.run_path("scripts/check-workspace.py")
base=suite["base"]
paths=[path for path in suite["routes"] if path.startswith("/dashboard")]
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path="/usr/bin/chromium")
    page=browser.new_page(viewport=dict(width=720,height=500),device_scale_factor=2,reduced_motion="reduce")
    page.route("**/*",suite["mock"])
    for path in paths:
        page.goto(base+path)
        page.wait_for_url(base+"/login",timeout=12000)
        assert page.locator("meta[name=robots]").get_attribute("content")=="noindex"
        print(path,"anonymous redirect and noindex passed")
    page.evaluate('localStorage.setItem("cf_session","1")')
    for path in ["/","/register","/dashboard","/dashboard/brokers","/dashboard/auto-pilot","/dashboard/notifications","/dashboard/security","/dashboard/kyc/id-upload","/dashboard/analytics"]:
        page.goto(base+path)
        page.wait_for_timeout(1600)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert "Something went wrong" not in page.locator("#root").inner_text()
        print(path,"reflow at 720 CSS px, DPR 2 passed")
    browser.close()
