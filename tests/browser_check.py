"""Browser smoke check. Requires Python Playwright and installed Chromium."""
import copy
import json
import os
import tempfile
import threading
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
now = int(time.time() * 1000)
status = {"set": False, "tail": "", "fromEnv": False}
settings = {"pushTargets": [], **{key: copy.copy(status) for key in ["openrouter", "jina", "decision"]}, "quietHours": "23-8", "decisionEndpoint": "https://openrouter.ai/api/alpha/decisions", "decisionModel": "default", "xAccounts": "example:Example", "xAccountsFromEnv": False}
titles = ["限时免费：一款让工作更轻松的效率工具", "Steam 游戏本体限时免费入库", "AI 开发者工具，现在开放免费额度", "云服务器年付优惠，适合个人项目", "会员订阅首月体验活动", "讨论：大家最近在用什么软件？"]
categories = ["限免", "游戏", "AI 相关", "VPS/云服务", "会员订阅", "讨论/资讯"]
deals = [dict(id=i+1, title=title, summary="精选社区的新优惠，查看原文了解活动规则与领取方式。数量与活动时间以原站说明为准。", source="NodeSeek" if i%2 else "小众软件", category=categories[i], categoryByAi=False, link="https://example.com/deal", publishedAt=now-i*3600000, expiresAt=now+86400000 if i%2 else None, isNew=True, claimed=False, favorite=i==0, aiScore=.42-i*.05, aiConfidence=.9) for i,title in enumerate(titles)]
dashboard = {"deals": deals, "stats": dict(lastRunAt=now, okSources=2, totalSources=2, onShelf=6, newCount=0, errors=[], sources=[dict(key="nodeseek", name="NodeSeek", count=3, push=True, ok=True), dict(key="appinn", name="小众软件", count=3, push=True, ok=True)], xAccounts=[], aiEnabled=False, aiPending=0)}

class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_): pass
    def do_GET(self):
        if self.path == "/auth/session": return self.reply({"enabled": False})
        super().do_GET()
    def reply(self, body):
        payload=json.dumps(body).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)
    def do_POST(self):
        req=json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        action,args=req["action"],req["args"]
        if action in ["getDashboard", "refreshDeals"]: return self.reply(dashboard)
        if action == "getSettings": return self.reply(settings)
        if action == "addPushTarget":
            settings["pushTargets"].append(dict(id=len(settings["pushTargets"])+1, channel=args["channel"], name=args["name"]))
            return self.reply({"ok": True, "message": "已添加接收端"})
        if action == "sendTestPush":
            assert args["id"] == 2
            return self.reply({"ok": True, "message": "Bark 已接受推送"})
        if action == "removePushTarget":
            settings["pushTargets"][:] = [target for target in settings["pushTargets"] if target["id"] != args["id"]]
            return self.reply({"ok": True, "message": "已移除接收端"})
        if action == "setDealState":
            next(d for d in deals if d["id"]==args["id"])[args["field"]]=args["value"]
            return self.reply({"ok": True})
        if action == "saveSettings":
            if "openrouterKey" in args:
                value=args["openrouterKey"]
                if value and not value.startswith("sk-or-"):
                    return self.reply({**settings, "error": "OpenRouter Key 格式不对"})
                settings["openrouter"]={"set": bool(value), "tail": value[-4:] if value else "", "fromEnv": False}
            for key in ["quietHours", "xAccounts", "decisionEndpoint", "decisionModel"]:
                if key in args: settings[key]=args[key]
            return self.reply({**settings, "error": None})
        raise AssertionError(action)

server=ThreadingHTTPServer(("127.0.0.1",0),partial(Handler,directory=str(ROOT/"client/dist")))
threading.Thread(target=server.serve_forever,daemon=True).start()
artifacts=Path(tempfile.mkdtemp(prefix="deal-radar-ui-"))
try:
    with sync_playwright() as p:
        cached = Path(os.environ.get("LOCALAPPDATA", "")) / "ms-playwright/chromium-1248/chrome-win64/chrome.exe"
        browser=p.chromium.launch(headless=True, executable_path=str(cached) if cached.exists() else None)
        page=browser.new_page(viewport={"width":1440,"height":1000},device_scale_factor=1)
        errors=[]
        page.on("pageerror",lambda error: errors.append(str(error)))
        page.goto(f"http://127.0.0.1:{server.server_port}")
        page.get_by_role("heading",name=titles[0],exact=True).wait_for()
        assert page.locator(".deal-card").count()==5
        page.screenshot(path=str(artifacts/"desktop.png"),full_page=True)
        page.get_by_role("searchbox").fill("Steam")
        assert page.locator(".deal-card").count()==1
        page.get_by_role("button",name="重置筛选").click()
        page.get_by_role("button",name="收藏："+titles[1],exact=True).click()
        page.get_by_role("button",name="我的收藏").click()
        assert page.locator(".deal-card").count()==2
        page.get_by_role("button",name="标记已领",exact=True).first.click()
        page.get_by_role("button",name="已领取",exact=True).wait_for()
        page.get_by_role("button",name="最新优惠",exact=True).click()
        for width in [320,375,768,1024,1440]:
            page.set_viewport_size({"width":width,"height":900})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"),f"feed overflow {width}"
        page.set_viewport_size({"width":375,"height":900})
        page.screenshot(path=str(artifacts/"mobile.png"),full_page=True)
        page.get_by_role("button",name="设置",exact=True).click()
        page.get_by_label("OpenRouter Key").fill("invalid")
        page.locator("form").filter(has=page.get_by_label("OpenRouter Key")).get_by_role("button",name="保存",exact=True).click()
        page.get_by_role("alert").wait_for()
        assert not settings["openrouter"]["set"]
        page.get_by_label("OpenRouter Key").fill("sk-or-browser-test-secret")
        page.locator("form").filter(has=page.get_by_label("OpenRouter Key")).get_by_role("button",name="保存",exact=True).click()
        page.get_by_text("已配置 · 末尾 cret",exact=True).wait_for()
        page.get_by_label("接收端名称").fill("优惠群")
        page.get_by_label("飞书 Webhook 地址").fill("https://open.feishu.cn/open-apis/bot/v2/hook/test-group")
        page.get_by_role("button",name="添加接收端").click()
        page.get_by_role("button",name="发送测试通知：优惠群").wait_for()
        page.get_by_label("推送渠道").select_option("bark")
        page.get_by_label("接收端名称").fill("个人手机")
        page.get_by_label("Bark 推送地址").fill("https://api.day.app/test-device")
        page.get_by_role("button",name="添加接收端").click()
        page.get_by_role("button",name="发送测试通知：个人手机").click()
        page.get_by_text("Bark 已接受推送",exact=True).wait_for()
        page.get_by_role("button",name="移除接收端：优惠群").click()
        page.get_by_role("button",name="发送测试通知：优惠群").wait_for(state="detached")
        page.get_by_text("更多设置",exact=True).click()
        for width in [320,375,768,1440]:
            page.set_viewport_size({"width":width,"height":900})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"),f"settings overflow {width}"
        page.set_viewport_size({"width":375,"height":900})
        page.evaluate("document.activeElement?.blur(); window.scrollTo(0, 0)")
        page.screenshot(path=str(artifacts/"settings-mobile.png"),full_page=True)
        page.emulate_media(color_scheme="dark",reduced_motion="reduce")
        page.get_by_role("button",name="最新优惠",exact=True).click()
        page.evaluate("document.activeElement?.blur(); window.scrollTo(0, 0)")
        page.screenshot(path=str(artifacts/"dark-mobile.png"),full_page=True)
        assert not errors,errors
        browser.close()
        print(f"PASS: search, reset, favorites, claimed, settings, Feishu/Bark recipients, 320-1440px overflow, dark/reduced motion; screenshots: {artifacts}")
finally:
    server.shutdown()
