import { describe, expect, test } from "bun:test";
import { SOURCES, classify, parseFeed, parseGameGiveaways } from "../server/src/actions";
import { mapConcurrent } from "../server/src/concurrency";

describe("additional deal channels", () => {
  test("registers four channels with unique keys and native category rules", () => {
    expect(new Set(SOURCES.map(s => s.key)).size).toBe(SOURCES.length);
    expect(SOURCES.length).toBe(11);
    for (const key of ["lowendbox", "lowendtalk", "vpsgo"]) {
      const source = SOURCES.find(s => s.key === key)!;
      const deals = parseFeed('<rss><channel><item><title><![CDATA[Black Friday VPS]]></title><link>https://example.com/offer</link><description>Save &amp; enjoy</description><pubDate>Tue, 01 Dec 2026 00:00:00 GMT</pubDate></item></channel></rss>', source, Date.now());
      expect(deals[0]?.category).toBe("VPS/云服务");
      expect(deals[0]?.summary).toBe("Save & enjoy");
    }
    expect(classify("gamerpower", "Free title", "")).toBe("游戏");
  });
  test("accepts only active game giveaways with safe provider links", () => {
    const valid = { title: "Free Game", type: "Game", status: "Active", gamerpower_url: "https://www.gamerpower.com/free-game", published_date: "2026-12-01 13:00:00", description: "<p>Claim free</p>", platforms: "PC", end_date: "N/A" };
    const deals = parseGameGiveaways(JSON.stringify([valid, { ...valid, status: "Expired" }, { ...valid, type: "Loot" }, { ...valid, gamerpower_url: "javascript:alert(1)" }, null]));
    expect(deals).toHaveLength(1);
    expect(deals[0]?.publishedAt).toBe(Date.parse("2026-12-01T13:00:00Z"));
    expect(deals[0]?.expiresAt).toBeNull();
    expect(deals[0]?.summary).toBe("PC · Claim free");
    expect(() => parseGameGiveaways('{"status":0}')).toThrow();
    expect(parseGameGiveaways("[]")).toEqual([]);
    expect(parseGameGiveaways('{"status":0,"status_message":"No active giveaways found at the moment."}')).toEqual([]);
  });
  test("worker pool bounds concurrency and preserves results in source order", async () => {
    let active = 0, peak = 0;
    const output = await mapConcurrent([25, 5, 10, 1], 2, async (delay, i) => {
      peak = Math.max(peak, ++active);
      await Bun.sleep(delay);
      active--;
      return i;
    });
    expect(peak).toBe(2);
    expect(output).toEqual([0, 1, 2, 3]);
    expect(await mapConcurrent([], 2, async () => 0)).toEqual([]);
  });
});
