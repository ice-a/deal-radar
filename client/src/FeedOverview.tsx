type FeedOverviewProps = { count: number; sources: number; totalSources: number; favorites?: boolean };

export function FeedOverview({ count, sources, totalSources, favorites = false }: FeedOverviewProps) {
  return <section className="feed-overview" aria-label={favorites ? "收藏概览" : "优惠概览"}>
    <div className="overview-intro"><span className="overview-symbol" aria-hidden="true">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M10 3c0 5-2 7-7 7 5 0 7 2 7 7 0-5 2-7 7-7-5 0-7-2-7-7Zm8 11c0 2.8-1.2 4-4 4 2.8 0 4 1.2 4 4 0-2.8 1.2-4 4-4-2.8 0-4-1.2-4-4Z"/></svg>
    </span><div><h2>{favorites ? "好优惠，留着慢慢看。" : "值得发现的，都在这里。"}</h2><p>{favorites ? "收藏感兴趣的优惠，随时回来查看。" : "汇集各处优惠，让每一次发现都更有价值。"}</p></div></div>
    <dl className="overview-stats"><div><dt>{favorites ? "已收藏" : "优惠情报"}</dt><dd>{count}<span> 条</span></dd></div><div><dt>正常来源</dt><dd>{sources}<span> / {totalSources}</span></dd></div></dl>
  </section>;
}
