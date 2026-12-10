import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { createStaticFeed } from "../../standalone/static-feed";
import { FeedOverview } from "./FeedOverview";
import "./theme.css";

type Feed = ReturnType<typeof createStaticFeed>;
const NON_DEALS = new Set(["交易/求购", "讨论/资讯"]);
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const icons = {
  radar: <><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="m12 12 7-7"/></>,
  search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></>,
  tag: <><path d="M5 5h7l8 8-7 7-8-8z"/><circle cx="9" cy="9" r="1"/></>,
  down: <path d="m6 9 6 6 6-6"/>,
  refresh: <><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6.1 7a7 7 0 0 1 11.6-1L20 9M4 15l2.3 3A7 7 0 0 0 18 17"/></>,
};
function Icon({ name }: { name: keyof typeof icons }) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{icons[name]}</svg>;
}

function timeLabel(value: number | null) {
  if (!value) return "时间未知";
  const minutes = Math.max(0, Math.floor((Date.now() - value) / 60000));
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return `${minutes} 分钟前`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} 小时前`;
  return new Intl.DateTimeFormat("zh-CN", { month: "short", day: "numeric" }).format(value);
}

export function StaticApp() {
  const [search, setSearch] = useState("");
  const [source, setSource] = useState("");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState<"latest" | "value">("latest");
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const query = useQuery({ queryKey: ["public-feed"], queryFn: async (): Promise<Feed> => {
    const response = await fetch("./data.json", { cache: "no-store" });
    if (!response.ok) throw new Error("优惠数据暂时不可用");
    return response.json();
  } });
  const data = query.data;
  const activeDeals = useMemo(() => (data?.deals ?? []).filter(deal =>
    (deal.expiresAt == null || deal.expiresAt > now) &&
    (deal.publishedAt ?? data!.generatedAt) >= now - SEVEN_DAYS_MS,
  ), [data, now]);
  const categories = [...new Set(activeDeals.map(deal => deal.category))].sort();
  const sources = [...new Set(activeDeals.map(deal => deal.source))].sort();
  const filtered = Boolean(search || source || category);
  function resetFilters() { setSearch(""); setSource(""); setCategory(""); }
  const visible = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return activeDeals.filter(deal => (!source || deal.source === source) && (category ? deal.category === category : !NON_DEALS.has(deal.category)) && (!term || `${deal.title} ${deal.summary} ${deal.source}`.toLocaleLowerCase().includes(term)))
      .sort((a, b) => sort === "value" ? (b.aiScore ?? -1) - (a.aiScore ?? -1) || (b.publishedAt ?? 0) - (a.publishedAt ?? 0) : (b.publishedAt ?? 0) - (a.publishedAt ?? 0));
  }, [activeDeals, search, source, category, sort]);
  return <div className="app static-app">
    <a className="skip-link" href="#main">跳到内容</a>
    <header className="sidebar"><a className="brand" href="./"><span className="brand-icon"><Icon name="radar"/></span><span>Deal Radar</span></a><p className="navigation-label">你的优惠空间</p><nav className="app-navigation" aria-label="主导航"><a className="navigation-link" href="./" aria-current="page"><Icon name="tag"/>最新优惠</a></nav><div className="sidebar-footer"><span className="sidebar-caption">发现好物，轻松一点。</span></div></header>
    <main id="main" className="main-content" tabIndex={-1}><header className="page-heading"><div><p className="page-eyebrow">DISCOVER</p><h1>最新优惠</h1>{data && <p className="last-updated">上次更新 {timeLabel(data.generatedAt)}</p>}</div><button className="primary-button" disabled={query.isFetching} onClick={() => query.refetch()}><span className={query.isFetching ? "spinning" : ""}><Icon name="refresh"/></span>{query.isFetching ? "正在更新…" : "更新优惠"}</button></header>
      {data && <FeedOverview count={activeDeals.filter(deal => !NON_DEALS.has(deal.category)).length} sources={data.stats.okSources} totalSources={data.stats.totalSources}/>}
      <div className="feed-layout"><section className="feed-content" aria-label="最新优惠">
        <div className="filter-bar"><div className="search-field"><Icon name="search"/><input type="search" aria-label="搜索优惠" placeholder="搜索标题、摘要或来源" value={search} onChange={event => setSearch(event.target.value)}/></div>
          <div className="filter-selects"><label><select aria-label="来源" value={source} onChange={event => setSource(event.target.value)}><option value="">全部来源</option>{sources.map(item => <option key={item}>{item}</option>)}</select><Icon name="down"/></label><label><select aria-label="类别" value={category} onChange={event => setCategory(event.target.value)}><option value="">全部类别</option>{categories.map(item => <option key={item}>{item}</option>)}</select><Icon name="down"/></label></div></div>
        <div className="results-heading"><div className="results-count"><span aria-live="polite">{query.isPending ? "正在加载" : `${visible.length} 条优惠`}</span>{filtered && <button className="text-button" onClick={resetFilters}>重置筛选</button>}</div>{activeDeals.some(deal => deal.aiScore !== null) && <fieldset className="sort-control"><legend className="sr-only">排序</legend><div className="segments"><label><input className="sr-only" name="sort" type="radio" checked={sort === "latest"} onChange={() => setSort("latest")}/><span>最新发布</span></label><label><input className="sr-only" name="sort" type="radio" checked={sort === "value"} onChange={() => setSort("value")}/><span>AI 价值优先</span></label></div></fieldset>}</div>
        {query.isError ? <div className="inline-error" role="alert">加载失败，请稍后重试。</div> : query.isPending ? <div className="deal-list surface">加载优惠中…</div> : visible.length ? <div className="deal-list surface">{visible.map(deal => <article className="deal-card" key={deal.link}><span className="symbol-tile"><Icon name="tag"/></span><div className="deal-copy"><h2><a href={deal.link} target="_blank" rel="noreferrer"><span>{deal.title}</span></a></h2><div className="deal-meta"><span>{deal.source}</span><span>·</span><time>{timeLabel(deal.publishedAt)}</time></div>{deal.summary && <p className="deal-summary">{deal.summary}</p>}<div className="deal-flags"><span className="badge">{deal.category}</span>{deal.aiScore !== null && <span className="badge">AI {Math.round(deal.aiScore * 200)}</span>}{deal.expiresAt !== null && <span className="expiry">{deal.expiresAt <= Date.now() ? "已过期" : `${new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric" }).format(deal.expiresAt)} 到期`}</span>}</div></div></article>)}</div> : <div className="empty-state surface"><h2>没有符合条件的优惠</h2></div>}
        {query.isError && <button className="text-button" onClick={() => query.refetch()}>重新加载</button>}
      </section></div>
    </main>
  </div>;
}
