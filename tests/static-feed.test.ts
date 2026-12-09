import { expect, test } from "bun:test";
import { createStaticFeed, MAX_STATIC_DEALS, type StaticDealInput } from "../standalone/static-feed";

const now = Date.parse("2026-12-09T00:00:00Z");
const deal = (overrides: Partial<StaticDealInput> = {}): StaticDealInput => ({
  title: "测试优惠",
  summary: "优惠摘要",
  source: "NodeSeek",
  category: "限免",
  link: "https://example.com/deal",
  publishedAt: now,
  expiresAt: null,
  aiScore: null,
  ...overrides,
});

test("static feed drops expired and older offers, then keeps newest first", () => {
  const feed = createStaticFeed({
    stats: { totalSources: 11, okSources: 10 },
    deals: [
      deal({ link: "https://example.com/old", publishedAt: now - 7 * 24 * 60 * 60 * 1000 - 1 }),
      deal({ link: "https://example.com/expired", expiresAt: now }),
      deal({ link: "https://example.com/claimed", claimed: true }),
      deal({ link: "https://example.com/yesterday", publishedAt: now - 86_400_000 }),
      deal({ link: "https://example.com/newest", publishedAt: now + 1_000 }),
    ],
  }, now);

  expect(feed.generatedAt).toBe(now);
  expect(feed.stats).toEqual({ totalSources: 11, okSources: 10 });
  expect(feed.deals.map(item => item.link)).toEqual([
    "https://example.com/newest",
    "https://example.com/yesterday",
  ]);
  expect(feed.deals[0]).not.toHaveProperty("id");
});

test("static feed caps its payload at the newest 300 offers", () => {
  const deals = Array.from({ length: MAX_STATIC_DEALS + 5 }, (_, index) => deal({
    title: `优惠 ${index}`,
    link: `https://example.com/${index}`,
    publishedAt: now - index * 1_000,
  }));
  const feed = createStaticFeed({ stats: { totalSources: 11, okSources: 11 }, deals }, now);

  expect(feed.deals).toHaveLength(MAX_STATIC_DEALS);
  expect(feed.deals[0]?.title).toBe("优惠 0");
  expect(feed.deals.at(-1)?.title).toBe("优惠 299");
});
