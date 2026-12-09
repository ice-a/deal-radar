"""Check a built Pages site under a repository subpath. Requires Playwright."""
import json
import os
import tempfile
import threading
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        if self.path.startswith("/deal-radar/"):
            self.path = self.path[len("/deal-radar"):]
        super().do_GET()


now = int(time.time() * 1000)
def deal(title, **kwargs):
    return dict(title=title, summary="优惠测试摘要", source="小众软件", category="限免",
                link="https://example.com/" + title, publishedAt=now, expiresAt=None, aiScore=None, **kwargs)


fixture = {
    "generatedAt": now,
    "stats": {"totalSources": 11, "okSources": 9},
    "deals": [
        deal("软件限免") | {"aiScore": .2},
        deal("Steam 游戏") | {"source": "GamerPower", "category": "游戏", "aiScore": .45, "publishedAt": now - 3600000},
        deal("已到期优惠") | {"expiresAt": now - 1},
        deal("八天前优惠") | {"publishedAt": now - 8 * 86400000},
        deal("讨论帖子") | {"category": "讨论/资讯"},
    ],
}
server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=str(ROOT / "site")))
threading.Thread(target=server.serve_forever, daemon=True).start()
artifacts = Path(tempfile.mkdtemp(prefix="deal-radar-pages-"))

try:
    with sync_playwright() as playwright:
        cached = Path(os.environ.get("LOCALAPPDATA", "")) / "ms-playwright/chromium-1248/chrome-win64/chrome.exe"
        browser = playwright.chromium.launch(headless=True, executable_path=str(cached) if cached.exists() else None)
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        errors, requests = [], []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("request", lambda request: requests.append(request.url))
        page.goto(f"http://127.0.0.1:{server.server_port}/deal-radar/")
        page.locator(".deal-card").first.wait_for()
        assert any(url.endswith("/deal-radar/data.json") for url in requests), requests
        assert all(url.startswith(f"http://127.0.0.1:{server.server_port}/deal-radar/") for url in requests), requests
        page.screenshot(path=str(artifacts / "real-data-desktop.png"), full_page=True)

        page.route("**/data.json", lambda route: route.fulfill(json=fixture))
        page.reload()
        expect(page.locator(".deal-card")).to_have_count(2)
        expect(page.get_by_text("已到期优惠", exact=True)).to_have_count(0)
        expect(page.get_by_text("八天前优惠", exact=True)).to_have_count(0)
        page.get_by_label("搜索优惠").fill("Steam")
        expect(page.locator(".deal-card")).to_have_count(1)
        page.get_by_role("button", name="重置筛选").click()
        page.get_by_label("来源", exact=True).select_option("小众软件")
        expect(page.locator(".deal-card")).to_have_count(1)
        page.get_by_role("button", name="重置筛选").click()
        page.get_by_label("类别", exact=True).select_option("讨论/资讯")
        expect(page.locator(".deal-card")).to_have_count(1)
        page.get_by_role("button", name="重置筛选").click()
        page.get_by_text("AI 价值优先", exact=True).click()
        expect(page.locator(".deal-card h2").first).to_have_text("Steam 游戏")
        for width in [320, 375, 768, 1440]:
            page.set_viewport_size({"width": width, "height": 900})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
        page.emulate_media(color_scheme="dark", reduced_motion="reduce")
        page.set_viewport_size({"width": 375, "height": 900})
        page.screenshot(path=str(artifacts / "dark-mobile.png"), full_page=True)
        page.get_by_label("搜索优惠").fill("no-results")
        expect(page.get_by_role("heading", name="没有符合条件的优惠")).to_be_visible()
        assert not errors, errors
        browser.close()
        print(f"PASS: real JSON, repository subpath, search, filters, expiry, sorting, 320-1440px, dark mode; screenshots: {artifacts}")
finally:
    server.shutdown()
    server.server_close()
