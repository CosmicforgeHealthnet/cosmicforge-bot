"""Offline-only Chromium checks for the review build. No trading service is contacted."""
import os
import sys
from pathlib import Path

base = "http://127.0.0.1:3000"
out = Path(os.environ.get("REVIEW_DIR", "review")) / "after"
routes = """
/ /features /how-it-works /markets /brokers/binance /technology /risk-management /track-record
/pricing /resources /guides/paper-trading /faq /about /status /risk-disclosure /terms /privacy
/login /register /verify-email /forgot-password /reset-password /payment/success /welcome /setup-2fa
/onboarding /dashboard /dashboard/bots /dashboard/bots/review /dashboard/bots/review/edit
/dashboard/auto-pilot /dashboard/signals /dashboard/backtests /dashboard/backtests/new
/dashboard/backtests/review /dashboard/strategies /dashboard/strategies/old /dashboard/brokers
/dashboard/portfolio /dashboard/analytics /dashboard/analytics?tab=reports /dashboard/analytics?tab=tax /dashboard/analytics?tab=trades /dashboard/analytics?tab=trades&sub=open /dashboard/analytics?tab=trades&sub=fills /dashboard/analytics?tab=benchmarks /dashboard/academy /dashboard/subscription /dashboard/security
/dashboard/developer /dashboard/support /dashboard/profile /dashboard/notifications /dashboard/kyc
/dashboard/kyc/personal-info /dashboard/kyc/id-upload /dashboard/kyc/face-verification /dashboard/kyc/status /missing
""".split()
bot = dict(id="review", name="Review bot", strategy_id="cati", market_type="crypto",
           status="stopped", mode="paper", broker_account_id="review", symbols=[])
fixtures = {
    "/auth/me":dict(id="review",email="review@example.test",name="Review",is_2fa_enabled=False),
    "/portfolio/summary":dict(summary={},positions=[],allocation=[],recent_activity=[]),
    "/portfolio/transactions":dict(transactions=[]),
    "/notifications/preferences":dict(preferences=[]), "/notifications/endpoints":dict(endpoints=[]),
    "/bot-instances":[], "/bot-instances/review":bot, "/brokers/accounts":dict(accounts=[]),
    "/auth/sessions":dict(sessions=[]), "/legal/status":dict(requires_reconsent=False,pending=[]),
    "/billing/subscription":dict(plan=None,usage={},entitlements={}),"/billing/history":dict(invoices=[]),
    "/onboarding/state":dict(status="not_started",steps_completed=[],data={}),
}
def mock(route):
    url = route.request.url.split("?")[0]
    if not url.startswith(base+"/"):
        return route.abort()
    if route.request.method=="GET" and ("/review-api/" not in url or "/public/" in url or "/billing/plans" in url):
        return route.continue_()
    for path,data in fixtures.items():
        if url.endswith(path):
            return route.fulfill(json=data)
    route.fulfill(status=503,json={"detail":"Unavailable in isolated review"})

def violations(page):
    page.add_script_tag(path=os.environ["AXE_PATH"])
    issues=page.evaluate("""async()=> (await axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})).violations.map(v=>[v.id,v.nodes.slice(0,4).map(n=>n.target[0])])""")
    return issues

def audit_state(page, label):
    if os.getenv("AXE_PATH"):
        issues=violations(page)
        print("axe",label,issues,flush=True)
        assert not issues,(label,issues)

def run(width):
    from playwright.sync_api import sync_playwright
    out.mkdir(exist_ok=True, parents=True)
    failures=[]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM","/usr/bin/chromium"))
        for theme in ["dark","light"]:
            page=browser.new_page(viewport=dict(width=width,height=950),color_scheme=theme,reduced_motion="reduce")
            page.add_init_script('localStorage.setItem("cf_session","1")')
            page.route("**/*",mock)
            page.on("pageerror",lambda e: failures.append(str(e)[:120]))
            for path in os.environ.get("CHECK_ROUTES"," ".join(routes)).split():
                page.goto(base+path)
                if path.startswith("/dashboard/strategies"):
                    page.wait_for_url(base+"/dashboard/auto-pilot",timeout=12000)
                page.wait_for_selector("main",timeout=12000)
                page.wait_for_timeout(2000 if width in [390,1440] and path.startswith(("/dashboard","/onboarding")) else 450)
                page.evaluate("document.fonts.ready")
                overflow=page.evaluate("document.documentElement.scrollWidth-innerWidth")
                expected="/dashboard/auto-pilot" if path.startswith("/dashboard/strategies") else path
                body=page.locator("#root").inner_text()
                if overflow or page.url!=base+expected or "Something went wrong" in body or page.locator("html").get_attribute("data-theme")!=theme:
                    failures.append([theme,path,overflow,page.url])
                if width in [390,1440]:
                    page.screenshot(path=out/(theme+str(width)+path.replace("/","_").replace("?","_")+".png"))
                issues=[]
                if width in [390,1440]:
                    issues=violations(page)
                    if issues:
                        failures.append([theme,path,issues])
                print(theme,width,path,overflow,body[:26].replace("\n"," "),issues,flush=True)
            page.close()
        browser.close()
    if failures:
        raise AssertionError(failures)
if __name__=="__main__":
    run(int(sys.argv[1]))
