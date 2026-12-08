import { afterEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { makeCtx } from "../standalone/space-sdk/server";
import { Actions, SOURCES } from "../server/src/actions";

const originalFetch = globalThis.fetch;
let sqlite: Database | undefined;
afterEach(() => { globalThis.fetch = originalFetch; sqlite?.close(); sqlite = undefined; });

test("refresh persists new channels, isolates failures and preserves favorites", async () => {
  sqlite = new Database(":memory:");
  for (const file of readdirSync("drizzle").filter(v => v.endsWith(".sql")).sort()) sqlite.exec(readFileSync(`drizzle/${file}`, "utf8"));
  const ctx = makeCtx(sqlite);
  let emptyGames = false;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("lowendtalk.com")) return new Response("upstream unavailable", { status: 403 });
    if (url.includes("gamerpower.com")) {
      if (emptyGames) return Response.json({ status: 0, status_message: "No active giveaways found" }, { status: 201 });
      return Response.json([{ title: "Free Test Game", status: "Active", type: "Game", gamerpower_url: "https://www.gamerpower.com/free-test", published_date: new Date().toISOString().slice(0, 19).replace("T", " "), platforms: "PC" }]);
    }
    const source = SOURCES.find(s => s.url === url);
    if (!source || source.kind === "x") return new Response("no profile posts");
    return new Response(`<rss><channel><item><title>限免测试 ${source.key}</title><link>https://example.com/${source.key}</link><description>免费领取测试优惠</description><pubDate>${new Date().toUTCString()}</pubDate></item></channel></rss>`);
  }) as typeof fetch;

  const first = await Actions.refreshDeals.handler(ctx, {});
  expect(first.stats.totalSources).toBe(11);
  for (const name of ["LowEndBox", "VPS GO", "GamerPower 免费游戏"]) expect(first.deals.some(d => d.source === name)).toBe(true);
  expect(first.stats.sources.find(s => s.key === "lowendtalk")?.ok).toBe(false);
  const game = first.deals.find(d => d.source === "GamerPower 免费游戏")!;
  sqlite.run("UPDATE deals SET favorite = 1, claimed = 1 WHERE id = ?", [game.id]);
  const second = await Actions.refreshDeals.handler(ctx, {});
  expect(second.deals.find(d => d.id === game.id)?.favorite).toBe(true);
  expect(second.deals.find(d => d.id === game.id)?.claimed).toBe(true);
  expect(second.deals.filter(d => d.link === game.link)).toHaveLength(1);
  emptyGames = true;
  const third = await Actions.refreshDeals.handler(ctx, {});
  expect(third.stats.sources.find(s => s.key === "gamerpower")?.ok).toBe(true);
});

test("watches one configured post instead of all sources", async () => {
  sqlite = new Database(":memory:");
  for (const file of readdirSync("drizzle").filter(v => v.endsWith(".sql")).sort()) sqlite.exec(readFileSync(`drizzle/${file}`, "utf8"));
  const ctx = makeCtx(sqlite);
  const watched = "https://example.com/topic/123";
  const saved = await Actions.saveSettings.handler(ctx, { watchUrl: watched });
  expect(saved.error).toBeNull();
  expect(saved.watchUrl).toBe(watched);
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    expect(String(input)).toBe(watched);
    return new Response(`<html><head><title>指定帖子优惠</title><meta name="description" content="只监控这一个帖子"></head><body>帖子内容</body></html>`);
  }) as typeof fetch;
  const dashboard = await Actions.refreshDeals.handler(ctx, {});
  expect(dashboard.stats.totalSources).toBe(1);
  expect(dashboard.stats.sources).toEqual([expect.objectContaining({ key: "watch", name: "指定帖子", ok: true })]);
  expect(dashboard.deals).toHaveLength(1);
  expect(dashboard.deals[0]?.link).toBe(watched);
  expect(dashboard.deals[0]?.title).toBe("指定帖子优惠");
  expect(dashboard.deals[0]?.summary).toBe("只监控这一个帖子");
  const cleared = await Actions.saveSettings.handler(ctx, { watchUrl: "" });
  expect(cleared.error).toBeNull();
  expect(cleared.watchUrl).toBe("");
  const restored = await Actions.getDashboard.handler(ctx, {});
  expect(restored.stats.totalSources).toBe(11);
  expect(restored.deals).toHaveLength(0);
});

test("keeps the latest LINUX DO first-post edit across replies, stale snapshots and failed checks", async () => {
  sqlite = new Database(":memory:");
  for (const file of readdirSync("drizzle").filter(v => v.endsWith(".sql")).sort()) sqlite.exec(readFileSync("drizzle/" + file, "utf8"));
  const ctx = makeCtx(sqlite);
  const watched = "https://linux.do/t/topic/3314673";
  await Actions.saveSettings.handler(ctx, { watchUrl: watched });
  let title = "监控样例";
  let first = { post_number: 1, created_at: "2024-08-01T00:00:00Z", cooked: "<p>" + "首帖".repeat(100) + "</p><pre>第一版</pre>", version: 1, last_wiki_edit: null as string | null };
  let newestReply = 2;
  let failed = false;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    if (String(input) === "https://r.jina.ai/" + watched + ".json" && failed) return new Response("", { status: 503 });
    expect(String(input)).toBe(watched + ".json");
    if (failed) return new Response("", { status: 403 });
    return Response.json({
      id: 3314673, title, last_posted_at: new Date().toISOString(),
      post_stream: { posts: [{ post_number: newestReply }, first] },
    });
  }) as typeof fetch;

  const baseline = await Actions.refreshDeals.handler(ctx, {});
  expect(baseline.stats.watchEvent).toBeNull();
  expect(baseline.deals[0]?.publishedAt).toBe(Date.parse(first.created_at));
  newestReply++;
  expect((await Actions.refreshDeals.handler(ctx, {})).stats.watchEvent).toBeNull();

  const baselinePost = first;
  first = { ...first, cooked: first.cooked.replace("第一版", "第二版"), version: 2, last_wiki_edit: "2024-09-01T00:00:00Z" };
  const bodyEdit = await Actions.refreshDeals.handler(ctx, {});
  expect(bodyEdit.deals[0]?.summary).toBe(baseline.deals[0]?.summary);
  expect(bodyEdit.stats.watchEvent).toEqual({ kind: "body", at: Date.parse(first.last_wiki_edit!), timeSource: "site" });
  const editedPost = first;
  first = baselinePost;
  expect((await Actions.refreshDeals.handler(ctx, {})).stats.watchEvent).toEqual(bodyEdit.stats.watchEvent);

  first = editedPost;
  title = "修改后的标题";
  const titleEdit = await Actions.refreshDeals.handler(ctx, {});
  expect(titleEdit.stats.watchEvent).toEqual({ kind: "title", at: titleEdit.stats.watchCheckedAt!, timeSource: "detected" });
  expect(titleEdit.deals[0]?.id).toBe(baseline.deals[0]?.id);

  failed = true;
  const unavailable = await Actions.refreshDeals.handler(ctx, {});
  expect(unavailable.stats.watchEvent).toEqual(titleEdit.stats.watchEvent);
  expect(unavailable.stats.errors[0]?.error).toContain("LINUX DO HTTP 403");
  expect(unavailable.deals[0]?.title).toBe(title);

  await Actions.saveSettings.handler(ctx, { watchUrl: "https://linux.do/t/topic/3320000" });
  const switched = await Actions.getDashboard.handler(ctx, {});
  expect(switched.stats.watchEvent).toBeNull();
  expect(switched.stats.watchCheckedAt).toBeNull();
  expect(switched.stats.errors).toHaveLength(0);
});
