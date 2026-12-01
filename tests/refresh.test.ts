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
