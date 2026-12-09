import { expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { createHmac } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { Actions, refreshDealsForStaticExport } from "../server/src/actions";
import { makeCtx } from "../standalone/space-sdk/server";

test("multiple Feishu and Bark recipients are managed and retried independently", async () => {
  const db = new Database(":memory:");
  const originalFetch = globalThis.fetch;
  try {
    db.run("PRAGMA foreign_keys = ON");
    const migration = "0009_push_targets.sql";
    const priorMigrations = readdirSync("drizzle").filter(file => file.endsWith(".sql") && file < migration).sort();
    for (const file of priorMigrations) db.exec(readFileSync("drizzle/" + file, "utf8"));
    db.run("INSERT INTO app_settings VALUES ('xizhi_key', 'retired-key')");
    const oldPost = "https://example.com/old-topic";
    const now = Date.now();
    db.run("INSERT INTO deals (link, title, source, category, first_seen_at, last_seen_at, pushed_at) VALUES (?, '限免旧软件', '指定帖子', '限免', ?, ?, ?)", [oldPost, now, now, now]);
    db.exec(readFileSync("drizzle/" + migration, "utf8"));
    expect(db.query("SELECT 1 FROM app_settings WHERE key = 'xizhi_key'").get()).toBeNull();

    const ctx = makeCtx(db);
    const webhook = "https://open.feishu.cn/open-apis/bot/v2/hook/";
    const secret = "mock-feishu-signing-secret";
    const post = "https://example.com/new-topic";
    const targets = [
      { channel: "feishu", name: "优惠群", address: webhook + "group-a", secret },
      { channel: "feishu", name: "另一个群", address: webhook + "group-b" },
      { channel: "bark", name: "个人手机", address: "https://api.day.app/phone-a" },
      { channel: "bark", name: "备用手机", address: "https://bark.example.com/bark/phone-b" },
    ] as const;
    for (const target of targets) expect((await Actions.addPushTarget.handler(ctx, target)).ok).toBe(true);
    expect((await Actions.addPushTarget.handler(ctx, { ...targets[0], address: targets[0].address + "/" })).ok).toBe(false);
    expect((await Actions.addPushTarget.handler(ctx, { ...targets[0], address: "https://open.feishu.cn.example.com/open-apis/bot/v2/hook/group" })).ok).toBe(false);
    const { pushTargets } = await Actions.getSettings.handler(ctx, {});
    expect(pushTargets.map(({ id, ...target }) => target)).toEqual(targets.map(({ channel, name }) => ({ channel, name })));
    const [group, , , backup] = pushTargets;

    let backupWorks = false;
    let expectedLink = "https://linux.do/";
    const calls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, options?: RequestInit) => {
      const url = String(input);
      if (url === oldPost || url === post) return new Response("<html><head><title>限免软件</title></head><body>免费领取</body></html>");
      expect(options?.method).toBe("POST");
      const payload = JSON.parse(String(options?.body));
      if (url.startsWith(webhook)) {
        calls.push(url.slice(webhook.length));
        expect(payload.content.post.zh_cn.content[0][0]).toMatchObject({ tag: "a", href: expectedLink });
        if (url.endsWith("group-a")) {
          const sign = createHmac("sha256", payload.timestamp + "\n" + secret).digest("base64");
          expect(payload.sign).toBe(sign);
        } else {
          expect(payload.sign).toBeUndefined();
        }
        return Response.json({ code: 0 });
      }
      expect(payload.url).toBe(expectedLink);
      expect(url).toBe(payload.device_key === "phone-a" ? "https://api.day.app/push" : "https://bark.example.com/bark/push");
      calls.push(payload.device_key);
      return Response.json({ code: payload.device_key === "phone-a" || backupWorks ? 200 : 500 });
    }) as typeof fetch;

    expect((await Actions.sendTestPush.handler(ctx, { id: group!.id })).ok).toBe(true);
    expect(calls.splice(0)).toEqual(["group-a"]);
    await Actions.saveSettings.handler(ctx, { watchUrl: oldPost, quietHours: "off" });
    await Actions.refreshDeals.handler(ctx, {});
    expect(calls).toHaveLength(0);

    expectedLink = post;
    await Actions.saveSettings.handler(ctx, { watchUrl: post });
    await Actions.refreshDeals.handler(ctx, {});
    expect(calls.splice(0).sort()).toEqual(["group-a", "group-b", "phone-a", "phone-b"]);
    backupWorks = true;
    await Actions.refreshDeals.handler(ctx, {});
    expect(calls.splice(0)).toEqual(["phone-b"]);
    await Actions.refreshDeals.handler(ctx, {});
    expect(calls).toHaveLength(0);

    expect((await Actions.removePushTarget.handler(ctx, { id: backup!.id })).ok).toBe(true);
    expect((await Actions.sendTestPush.handler(ctx, { id: backup!.id })).ok).toBe(false);
    expect(db.query("SELECT 1 FROM push_deliveries WHERE target_id = ?").get(backup!.id)).toBeNull();
  } finally {
    globalThis.fetch = originalFetch;
    db.close();
  }
});

test("static refresh never sends push notifications even when targets exist", async () => {
  const db = new Database(":memory:");
  const originalFetch = globalThis.fetch;
  try {
    db.run("PRAGMA foreign_keys = ON");
    for (const file of readdirSync("drizzle").filter(file => file.endsWith(".sql")).sort()) {
      db.exec(readFileSync("drizzle/" + file, "utf8"));
    }
    const ctx = makeCtx(db);
    const added = await Actions.addPushTarget.handler(ctx, {
      channel: "bark",
      name: "测试设备",
      address: "https://api.day.app/static-export-test-device",
    });
    expect(added.ok).toBe(true);
    const watched = "https://example.com/static-export";
    await Actions.saveSettings.handler(ctx, { watchUrl: watched, quietHours: "off" });

    const requests: Array<{ url: string; method: string }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, options?: RequestInit) => {
      requests.push({ url: String(input), method: options?.method ?? "GET" });
      if (String(input) === watched) {
        return new Response("<html><head><title>静态部署优惠</title></head><body>免费领取</body></html>");
      }
      throw new Error("static export must not send notifications");
    }) as typeof fetch;

    const result = await refreshDealsForStaticExport(ctx);
    expect(result.stats.okSources).toBe(1);
    expect(requests).toEqual([{ url: watched, method: "GET" }]);
  } finally {
    globalThis.fetch = originalFetch;
    db.close();
  }
});
