const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_STATIC_DEALS = 300;

export interface StaticDealInput {
  title: string;
  summary: string;
  source: string;
  category: string;
  link: string;
  publishedAt: number | null;
  expiresAt: number | null;
  aiScore: number | null;
  claimed?: boolean;
}

export interface StaticFeedInput {
  stats: { totalSources: number; okSources: number };
  deals: StaticDealInput[];
}

export function createStaticFeed(input: StaticFeedInput, generatedAt = Date.now()) {
  const cutoff = generatedAt - SEVEN_DAYS_MS;
  const deals = input.deals
    .filter((deal) => deal.claimed !== true)
    .filter((deal) => deal.publishedAt == null || deal.publishedAt >= cutoff)
    .filter((deal) => deal.expiresAt == null || deal.expiresAt > generatedAt)
    .sort((a, b) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0))
    .slice(0, MAX_STATIC_DEALS)
    .map(({ title, summary, source, category, link, publishedAt, expiresAt, aiScore }) => ({
      title, summary, source, category, link, publishedAt, expiresAt, aiScore,
    }));

  return {
    generatedAt,
    stats: { totalSources: input.stats.totalSources, okSources: input.stats.okSources },
    deals,
  };
}
