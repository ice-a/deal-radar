import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import { SessionButton } from "./SessionButton";

type Dashboard = ApiResponse<typeof api, "getDashboard">;
type Deal = Dashboard["deals"][number];
type Settings = ApiResponse<typeof api, "getSettings">;
type Notice = { ok: boolean; text: string };
type KeyField = "openrouterKey" | "xizhiKey" | "jinaKey" | "decisionKey";
const NON_DEALS = new Set(["交易/求购", "讨论/资讯"]);

function Icon({ name, size = 20 }: { name: "radar" | "search" | "star" | "refresh" | "settings" | "back" | "arrow" | "check"; size?: number }) {
  const paths = { radar: <><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="m12 12 7-7"/></>, search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></>, star: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z"/>, refresh: <><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6.1 7a7 7 0 0 1 11.6-1L20 9M4 15l2.3 3A7 7 0 0 0 18 17"/></>, settings: <><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/></>, back: <path d="m14 6-6 6 6 6"/>, arrow: <path d="M6 18 18 6M7 6h11v11"/>, check: <path d="m5 12 4 4L19 6"/> };
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

function timeLabel(value: number | null) {
  if (!value) return "时间未知";
  const minutes = Math.floor((Date.now() - value) / 60000);
  if (minutes >= 0 && minutes < 1) return "刚刚";
  if (minutes >= 1 && minutes < 60) return `${minutes} 分钟前`;
  if (minutes >= 60 && minutes < 1440) return `${Math.floor(minutes / 60)} 小时前`;
  return new Intl.DateTimeFormat("zh-CN", { month: "short", day: "numeric" }).format(value);
}

function WatchDetails({ stats }: { stats: Dashboard["stats"] }) {
  const event = stats.watchEvent;
  const error = stats.errors[0]?.error;
  const labels = { title: "标题已修改", body: "首帖正文已修改", both: "标题和首帖正文已修改", edit: "帖子已编辑" };
  return <div className="watch-details" aria-live="polite">
    <h3>最近修改</h3>
    {event ? <p><strong>{labels[event.kind]}</strong><br/>
      {event.timeSource === "site" ? "原站修改时间" : "检测时间"}{" "}
      <time dateTime={new Date(event.at).toISOString()}>
        {new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" }).format(event.at)}
      </time>
    </p> : <p>{stats.watchCheckedAt == null ? "等待首次检查" : error ? "暂无可显示的修改记录" : "暂未发现修改"}</p>}
    {error && <p className="destructive">检查失败。{error}</p>}
  </div>;
}

function SettingsGroup({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return <section className="settings-group"><h2>{title}</h2><div className="group-surface">{children}</div>{hint && <p className="group-hint">{hint}</p>}</section>;
}

function SettingsPage({ dashboard, onNotice }: { dashboard?: Dashboard; onNotice: (v: Notice) => void }) {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ["settings"], queryFn: () => api.getSettings({}) });
  const [draft, setDraft] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: (args: Parameters<typeof api.saveSettings>[0]) => api.saveSettings(args),
    onSuccess: (value, args) => {
      if (value.error) { onNotice({ ok: false, text: value.error }); return; }
      qc.setQueryData(["settings"], value);
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
      setDraft(current => Object.fromEntries(Object.entries(current).filter(([k]) => !(k in args))));
      onNotice({ ok: true, text: "已保存，立即生效" });
    },
    onError: (e: Error) => onNotice({ ok: false, text: e.message }),
  });
  const test = useMutation({
    mutationFn: (kind: "ai" | "push") => kind === "ai" ? api.testAi({}) : api.sendTestPush({}),
    onSuccess: onNoticeResult, onError: (e: Error) => onNotice({ ok: false, text: e.message }),
  });
  function onNoticeResult(v: { ok: boolean; message: string }) { onNotice({ ok: v.ok, text: v.message }); }
  const source = useMutation({
    mutationFn: (args: { key: string; enabled: boolean }) => api.setPushSource(args),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["dashboard"] }),
    onError: (e: Error) => onNotice({ ok: false, text: e.message }),
  });
  if (query.isPending) return <div className="empty-state" role="status">正在读取设置…</div>;
  if (!query.data) return <div className="empty-state" role="alert"><h2>设置暂时无法加载</h2><button onClick={() => query.refetch()}>重新加载</button></div>;
  const settings = query.data;
  const edit = (key: string, value: string) => setDraft(d => ({ ...d, [key]: value }));
  const keyInput = (field: KeyField, status: Settings["openrouter"], label: string) => <form className="setting-row" onSubmit={e => { e.preventDefault(); if (draft[field]?.trim()) save.mutate({ [field]: draft[field] }); }}>
    <label htmlFor={field}>{label}<small>{status.set ? `已配置${status.tail ? ` · 末尾 ${status.tail}` : ""}` : "未配置 · 可选"}</small></label>
    <div className="setting-control"><input id={field} type="password" autoComplete="new-password" value={draft[field] ?? ""} placeholder={status.set ? "输入新密钥以替换" : "粘贴密钥"} onChange={e => edit(field, e.target.value)} maxLength={300}/><button className="text-button" disabled={save.isPending || !draft[field]?.trim()}>保存</button>{status.set && <button type="button" className="text-button destructive" disabled={save.isPending} onClick={() => save.mutate({ [field]: "" })}>移除</button>}</div>
  </form>;
  return <div className="settings-content">
    <SettingsGroup title="指定帖子监控" hint="填写一个帖子地址后，更新时只抓取这个帖子；清空并保存即可恢复全部来源。">
      <form className="setting-stack" onSubmit={e => { e.preventDefault(); save.mutate({ watchUrl: draft.watchUrl ?? settings.watchUrl }); }}>
        <label htmlFor="watchUrl">帖子地址<small>{settings.watchUrl ? "已启用单帖监控" : "未启用"}</small></label>
        <input id="watchUrl" type="url" inputMode="url" maxLength={500} placeholder="https://example.com/topic/123" value={draft.watchUrl ?? settings.watchUrl} onChange={e => edit("watchUrl", e.target.value)} />
        <div className="setting-control"><button className="text-button" disabled={save.isPending || draft.watchUrl === undefined}>保存监控</button>{settings.watchUrl && <button type="button" className="text-button destructive" disabled={save.isPending} onClick={() => save.mutate({ watchUrl: "" })}>恢复全部来源</button>}</div>
      </form>
    </SettingsGroup>
    <SettingsGroup title="AI 评分" hint="填一个 OpenRouter Key 即可自动评分与分类。不配置也能正常浏览优惠。">
      {keyInput("openrouterKey", settings.openrouter, "OpenRouter Key")}
      <div className="setting-row"><span>连接验证</span><button className="text-button" disabled={test.isPending || (!settings.openrouter.set && !settings.decision.set)} onClick={() => test.mutate("ai")}>{test.isPending && test.variables === "ai" ? "验证中…" : "测试 AI"}</button></div>
    </SettingsGroup>
    <SettingsGroup title="通知" hint="仅推送符合规则的新优惠，同一条不会重复发送。静默时段使用北京时间。">
      {settings.pushProvider === "pushdeer" ? <div className="setting-row"><span>自建 PushDeer<small>连接由服务器管理</small></span><span className="badge">已启用</span></div> : keyInput("xizhiKey", settings.xizhi, "息知 Key")}
      <form className="setting-row" onSubmit={e => { e.preventDefault(); save.mutate({ quietHours: draft.quietHours ?? settings.quietHours }); }}><label htmlFor="quietHours">夜间静默</label><div className="setting-control"><select id="quietHours" value={draft.quietHours ?? settings.quietHours} onChange={e => edit("quietHours", e.target.value)}><option value="23-8">23:00 – 08:00</option><option value="22-8">22:00 – 08:00</option><option value="off">不静默</option>{!["23-8", "22-8", "off"].includes(settings.quietHours) && <option value={settings.quietHours}>{settings.quietHours}</option>}</select><button className="text-button" disabled={save.isPending || draft.quietHours === undefined}>保存</button></div></form>
      <div className="setting-row"><span>通知验证</span><button className="text-button" disabled={test.isPending || settings.pushProvider === "none"} onClick={() => test.mutate("push")}>{test.isPending && test.variables === "push" ? "发送中…" : "发送测试通知"}</button></div>
    </SettingsGroup>
    <details className="advanced"><summary>更多设置</summary>
      <SettingsGroup title="抓取辅助" hint="仅在 LINUX DO 或 X 来源被限流时填写 Jina Key。">{keyInput("jinaKey", settings.jina, "Jina Key")}</SettingsGroup>
      <SettingsGroup title="推送来源">{dashboard?.stats.sources.map(s => <label className="setting-row" key={s.key}><span>{s.name}</span><input className="switch" type="checkbox" checked={s.push} disabled={source.isPending} onChange={e => source.mutate({ key: s.key, enabled: e.target.checked })}/></label>)}</SettingsGroup>
      <SettingsGroup title="X 账号" hint="每行一个 用户名:备注；清空并保存可恢复默认账号。"><form className="setting-stack" onSubmit={e => { e.preventDefault(); save.mutate({ xAccounts: draft.xAccounts ?? settings.xAccounts }); }}><label htmlFor="xAccounts">监听名单</label><textarea id="xAccounts" rows={5} maxLength={2000} value={draft.xAccounts ?? settings.xAccounts} onChange={e => edit("xAccounts", e.target.value)}/><button className="text-button" disabled={save.isPending || draft.xAccounts === undefined}>保存账号</button></form></SettingsGroup>
      <SettingsGroup title="自定义 AI 接口" hint="使用兼容的决策接口时再填写。留空保存可恢复默认。">
        {keyInput("decisionKey", settings.decision, "接口 Key")}
        <form className="setting-stack" onSubmit={e => { e.preventDefault(); save.mutate({ decisionEndpoint: draft.decisionEndpoint ?? settings.decisionEndpoint, decisionModel: draft.decisionModel ?? settings.decisionModel }); }}><label htmlFor="decisionEndpoint">接口地址</label><input id="decisionEndpoint" type="url" maxLength={300} value={draft.decisionEndpoint ?? settings.decisionEndpoint} onChange={e => edit("decisionEndpoint", e.target.value)}/><label htmlFor="decisionModel">模型名称</label><input id="decisionModel" maxLength={200} value={draft.decisionModel ?? settings.decisionModel} onChange={e => edit("decisionModel", e.target.value)}/><button className="text-button" disabled={save.isPending || (draft.decisionEndpoint === undefined && draft.decisionModel === undefined)}>保存接口</button></form>
      </SettingsGroup>
    </details>
  </div>;
}

function DealCard({ deal, onToggle, pending, watch }: { deal: Deal; onToggle: (deal: Deal, field: "favorite" | "claimed") => void; pending: boolean; watch?: Dashboard["stats"] }) {
  const expired = deal.expiresAt !== null && deal.expiresAt <= Date.now();
  const points = deal.aiScore === null ? null : Math.min(100, Math.max(0, Math.round(deal.aiScore * 200)));
  return <article className={`deal-card${deal.claimed ? " is-claimed" : ""}`}>
    <div className="card-top"><span className="category-label">{deal.category}</span><button className={`icon-button favorite${deal.favorite ? " selected" : ""}`} aria-label={`${deal.favorite ? "取消收藏" : "收藏"}：${deal.title}`} aria-pressed={deal.favorite} disabled={pending} onClick={() => onToggle(deal, "favorite")}><Icon name="star"/></button></div>
    <h2><a href={deal.link} target="_blank" rel="noreferrer">{deal.title}</a></h2>
    {deal.summary && <p className="deal-summary">{deal.summary}</p>}
    <div className="deal-meta"><span>{deal.source}</span><span aria-hidden="true">·</span><time dateTime={deal.publishedAt ? new Date(deal.publishedAt).toISOString() : undefined}>{timeLabel(deal.publishedAt)}</time></div>
    {watch ? <WatchDetails stats={watch}/> : <div className="deal-flags">{points !== null && <span className={`badge${points >= 60 ? " good" : ""}`}>AI {points}</span>}{deal.expiresAt !== null && <span className={`expiry${expired ? " destructive" : ""}`}>{expired ? "已过期" : `${new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric" }).format(deal.expiresAt)} 到期`}</span>}</div>}
    <footer className="card-actions"><button className="text-button claimed-button" aria-pressed={deal.claimed} disabled={pending} onClick={() => onToggle(deal, "claimed")}>{deal.claimed && <Icon name="check" size={16}/>} {deal.claimed ? "已领取" : "标记已领"}</button><a className="deal-link" href={deal.link} target="_blank" rel="noreferrer">{watch ? "查看原帖" : "查看优惠"}<Icon name="arrow" size={16}/></a></footer>
  </article>;
}

export function App() {
  const qc = useQueryClient();
  const [page, setPage] = useState<"feed" | "favorites" | "settings">("feed");
  const [search, setSearch] = useState("");
  const [source, setSource] = useState("");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState("latest");
  const [notice, setNotice] = useState<Notice | null>(null);
  const autoRefreshed = useRef<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const dashboard = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api.getDashboard({}),
    refetchInterval: query => query.state.data?.stats.watchUrl ? 60000 : false,
  });
  const refresh = useMutation({
    mutationFn: () => api.refreshDeals({}),
    onSuccess: data => {
      qc.setQueryData(["dashboard"], data);
      if (data.stats.watchUrl) {
        const failed = data.stats.errors.length > 0;
        setNotice({ ok: !failed, text: failed ? "帖子检查失败" : "已检查帖子" });
      } else {
        setNotice({ ok: true, text: data.stats.newCount ? `已更新，发现 ${data.stats.newCount} 条新优惠` : "已更新，暂无新优惠" });
      }
    },
    onError: (e: Error) => setNotice({ ok: false, text: e.message }),
  });
  const toggle = useMutation({
    mutationFn: (args: { id: number; field: "favorite" | "claimed"; value: boolean }) => api.setDealState(args),
    onMutate: async args => {
      await qc.cancelQueries({ queryKey: ["dashboard"] });
      const previous = qc.getQueryData<Dashboard>(["dashboard"]);
      if (previous) qc.setQueryData<Dashboard>(["dashboard"], { ...previous, deals: previous.deals.map(d => d.id === args.id ? { ...d, [args.field]: args.value } : d) });
      return { previous };
    },
    onError: (_e, _a, context) => { if (context?.previous) qc.setQueryData(["dashboard"], context.previous); setNotice({ ok: false, text: "保存失败，请重试" }); },
    onSettled: () => qc.invalidateQueries({ queryKey: ["dashboard"] }),
  });
  useEffect(() => {
    const stats = dashboard.data?.stats;
    if (!stats) return;
    const lastCheck = stats.watchUrl ? stats.watchCheckedAt : stats.lastRunAt;
    const key = stats.watchUrl ?? "";
    if (lastCheck == null && autoRefreshed.current !== key) {
      autoRefreshed.current = key;
      refresh.mutate();
    }
  }, [dashboard.data, refresh.mutate]);
  useEffect(() => { if (!notice) return; const timer = window.setTimeout(() => setNotice(null), 6000); return () => window.clearTimeout(timer); }, [notice]);
  const data = dashboard.data;
  const watch = data && page === "feed" && data.stats.watchUrl ? data.stats : undefined;
  const watchedDeal = watch ? data?.deals.find(d => d.link === watch.watchUrl) : undefined;
  const onToggle = (deal: Deal, field: "favorite" | "claimed") => toggle.mutate({ id: deal.id, field, value: !deal[field] });
  const categories = useMemo(() => [...new Set((data?.deals ?? []).map(d => d.category))].sort(), [data]);
  const visible = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return (data?.deals ?? []).filter(d =>
      (page !== "favorites" || d.favorite) && (!source || d.source === source) &&
      (category ? d.category === category : page === "favorites" || !NON_DEALS.has(d.category)) &&
      (!term || `${d.title} ${d.summary} ${d.source}`.toLocaleLowerCase().includes(term))
    ).sort((a, b) => sort === "value" ? (b.aiScore ?? -1) - (a.aiScore ?? -1) || (b.publishedAt ?? 0) - (a.publishedAt ?? 0) : (b.publishedAt ?? 0) - (a.publishedAt ?? 0));
  }, [data, page, search, source, category, sort]);
  const navigate = (next: typeof page) => { setPage(next); setSearch(""); setSource(""); setCategory(""); window.scrollTo({ top: 0 }); requestAnimationFrame(() => heading.current?.focus({ preventScroll: true })); };
  const reset = () => { setSearch(""); setSource(""); setCategory(""); setSort("latest"); };
  return <div className="app">
    <a className="skip-link" href="#main">跳到内容</a>
    <header className="app-header"><div className="header-inner"><a className="brand" href="./" onClick={e => { e.preventDefault(); navigate("feed"); }}><span className="brand-icon"><Icon name="radar" size={24}/></span><span>Deal Radar</span></a><div className="header-actions"><button className={`icon-button${page === "settings" ? " active" : ""}`} aria-label="设置" aria-pressed={page === "settings"} onClick={() => navigate(page === "settings" ? "feed" : "settings")}><Icon name="settings"/></button><SessionButton/></div></div></header>
    <main id="main" className="main-content">
      {page === "settings" ? <><button className="text-button back-button" onClick={() => navigate("feed")}><Icon name="back" size={18}/>返回优惠</button><div className="page-heading"><h1 ref={heading} tabIndex={-1}>设置</h1><p>按需开启，让优惠主动找到你。</p></div><SettingsPage dashboard={data} onNotice={setNotice}/></> : <>
        <div className="page-heading feed-heading"><div>
          {!watch && <span className="eyebrow">每天，发现一点好东西</span>}
          <h1 ref={heading} tabIndex={-1}>{watch ? "帖子监控" : page === "favorites" ? "我的收藏" : "值得一看的优惠"}</h1>
          {!watch && <p>{page === "favorites" ? "留住感兴趣的，下次接着看。" : "散落各处的好价，在这里一起看。"}</p>}
        </div><button className="primary-button" onClick={() => refresh.mutate()} disabled={refresh.isPending || dashboard.isPending}><span className={refresh.isPending ? "spinning" : ""}><Icon name="refresh" size={18}/></span>{watch ? refresh.isPending ? "正在检查…" : "检查修改" : refresh.isPending ? "正在更新…" : "更新优惠"}</button></div>
        <div className="collection-bar">
          <nav className="segmented" aria-label="内容视图">
            <button aria-pressed={page === "feed"} onClick={() => navigate("feed")}>{data?.stats.watchUrl ? "监控" : "最新优惠"}</button>
            <button aria-pressed={page === "favorites"} onClick={() => navigate("favorites")}>我的收藏<span className="count">{data?.deals.filter(d => d.favorite).length ?? 0}</span></button>
          </nav>
          <span className="last-updated">{watch
            ? watch.watchCheckedAt && `检查于 ${timeLabel(watch.watchCheckedAt)}`
            : refresh.isPending ? "正在采集与评分，请稍候" : data?.stats.lastRunAt ? `更新于 ${timeLabel(data.stats.lastRunAt)}` : "首次更新需要一点时间"}</span>
        </div>
        {watch ? <div className="watch-content" aria-busy={refresh.isPending}>
          {watchedDeal ? <DealCard deal={watchedDeal} pending={toggle.isPending} onToggle={onToggle} watch={watch}/> :
            <article className="watch-placeholder">
              <h2><a className="text-button" href={watch.watchUrl} target="_blank" rel="noreferrer">查看监控原帖<Icon name="arrow" size={16}/></a></h2>
              <WatchDetails stats={watch}/>
            </article>}
        </div> : <>
        <div className="filter-bar"><label className="search-field"><Icon name="search" size={18}/><input type="search" aria-label="搜索优惠" placeholder="搜索感兴趣的优惠" value={search} onChange={e => setSearch(e.target.value)}/></label><div className="filter-selects"><label><span className="sr-only">来源</span><select value={source} onChange={e => setSource(e.target.value)}><option value="">全部来源</option>{data?.stats.sources.map(s => <option key={s.key} value={s.name}>{s.name}</option>)}</select></label><label><span className="sr-only">类别</span><select value={category} onChange={e => setCategory(e.target.value)}><option value="">全部类别</option>{categories.map(c => <option key={c}>{c}</option>)}</select></label><label><span className="sr-only">排序</span><select value={sort} onChange={e => setSort(e.target.value)}><option value="latest">最新发布</option><option value="value">AI 价值优先</option></select></label></div></div>
        <div className="results-heading"><span aria-live="polite">{visible.length} 条优惠</span>{(search || source || category || sort !== "latest") && <button className="text-button" onClick={reset}>重置筛选</button>}</div>
        {dashboard.isError && <div className="inline-error" role="alert">加载失败，请检查连接。<button className="text-button" onClick={() => dashboard.refetch()}>重试</button></div>}
        {dashboard.isPending ? <div className="deal-grid" role="status" aria-label="正在加载优惠">{Array.from({ length: 6 }, (_, i) => <div className="skeleton" key={i}><span/><span/><span/></div>)}</div> : visible.length ? <div className="deal-grid" aria-busy={refresh.isPending}>{visible.map(d => <DealCard key={d.id} deal={d} pending={toggle.isPending} onToggle={onToggle}/>)}</div> : !dashboard.isError && <div className="empty-state"><Icon name={page === "favorites" ? "star" : "search"} size={36}/><h2>{page === "favorites" && !search && !source && !category ? "收藏第一条优惠" : refresh.isPending ? "正在寻找好优惠" : "暂时没有匹配的优惠"}</h2><p>{page === "favorites" ? "点击优惠右上角的星标，就能在这里找到它。" : "可以调整筛选条件，或稍后更新看看。"}</p>{(search || source || category) && <button className="text-button" onClick={reset}>清除筛选</button>}</div>}
        {data && <details className="source-health"><summary>来源状态 · {data.stats.okSources}/{data.stats.totalSources} 可用</summary><ul>{data.stats.sources.map(s => <li key={s.key}><span>{s.name}</span><span className={s.ok ? "" : "destructive"}>{s.ok ? `${s.count} 条` : data.stats.errors.find(e => e.source === s.name)?.error ?? "等待采集"}</span></li>)}</ul></details>}
        </>}
      </>}
      <footer className="app-footer"><span>Deal Radar</span><span>好优惠，少一点打扰。</span></footer>
    </main>
    {notice && <div className={`notice${notice.ok ? "" : " error"}`} role={notice.ok ? "status" : "alert"}><span>{notice.text}</span><button aria-label="关闭提示" onClick={() => setNotice(null)}>×</button></div>}
  </div>;
}
