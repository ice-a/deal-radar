import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import { SessionButton } from "./SessionButton";
import { FeedOverview } from "./FeedOverview";
import appinnLogo from "./assets/appinn.jpg";
import ghxiLogo from "./assets/ghxi.png";
import iplaysoftLogo from "./assets/iplaysoft.png";
import linuxdoLogo from "./assets/linuxdo.png";
import nodeseekLogo from "./assets/nodeseek.png";
import v2exLogo from "./assets/v2ex.jpg";

type Dashboard = ApiResponse<typeof api, "getDashboard">;
type Deal = Dashboard["deals"][number];
type Settings = ApiResponse<typeof api, "getSettings">;
type Notice = { ok: boolean; text: string };
type KeyField = "openrouterKey" | "jinaKey" | "decisionKey";
type PushChannel = Settings["pushTargets"][number]["channel"];
const pushChannelLabels = { feishu: "飞书机器人", bark: "Bark" } satisfies Record<PushChannel, string>;
const NON_DEALS = new Set(["交易/求购", "讨论/资讯"]);

const icons = {
  radar: <><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="m12 12 7-7"/></>,
  search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></>,
  star: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z"/>,
  refresh: <><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6.1 7a7 7 0 0 1 11.6-1L20 9M4 15l2.3 3A7 7 0 0 0 18 17"/></>,
  settings: <><path d="M4 7h2m6 0h8M4 17h8m6 0h2"/><circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/></>,
  arrow: <path d="M6 18 18 6M7 6h11v11"/>,
  check: <path d="m5 12 4 4L19 6"/>,
  signal: <path d="M3 12h4l3-7 4 14 3-7h4"/>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  tag: <><path d="M5 5h7l8 8-7 7-8-8z"/><circle cx="9" cy="9" r="1"/></>,
  chevrons: <path d="m8 10 4-4 4 4m-8 4 4 4 4-4"/>,
  down: <path d="m6 9 6 6 6-6"/>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  gift: <path d="M4 10h16v4H4zm1 4v6h14v-6m-7 6V10m0 0C10 4 5 4 6 7c.5 1.5 3 3 6 3Zm0 0c2-6 7-6 6-3-.5 1.5-3 3-6 3Z"/>,
  game: <path d="M8 7h8c2 0 3.5 1.5 4 3.5l1 4.5c.5 2.5-2 4-4 2l-2-2H9l-2 2c-2 2-4.5.5-4-2l1-4.5C4.5 8.5 6 7 8 7Zm0 3v4m-2-2h4m5 0h.01m3-1h.01"/>,
  cloud: <path d="M7 18a4.5 4.5 0 0 1-.7-8.95 5.5 5.5 0 0 1 10.6 1.1A4 4 0 1 1 18 18Z"/>,
  sparkles: <path d="M10 3c0 5-2 7-7 7 5 0 7 2 7 7 0-5 2-7 7-7-5 0-7-2-7-7Zm8 11c0 2.8-1.2 4-4 4 2.8 0 4 1.2 4 4 0-2.8 1.2-4 4-4-2.8 0-4-1.2-4-4Z"/>,
  bell: <path d="M18 9a6 6 0 0 0-12 0c0 5-1 6-2 7h16c-1-1-2-2-2-7Zm-8 10a2 2 0 0 0 4 0"/>,
};

function Icon({ name, size = 20 }: { name: keyof typeof icons; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{icons[name]}</svg>;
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
  return <section className="watch-details surface" aria-live="polite" aria-labelledby="watch-event-heading">
    <span className="symbol-tile"><Icon name="clock" size={22}/></span>
    <h2 id="watch-event-heading">最近修改</h2>
    {event ? <>
      <p className="event-label">{labels[event.kind]}</p>
      <p className="event-time">
        {event.timeSource === "site" ? "原站修改时间" : "检测时间"}{" "}
        <time dateTime={new Date(event.at).toISOString()}>{new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" }).format(event.at)}</time>
      </p>
    </> : <p className="event-label">{stats.watchCheckedAt == null ? "等待首次检查" : error ? "暂无修改记录" : "暂未发现修改"}</p>}
    {error && <div className="watch-error"><strong>检查失败</strong><p>{error}</p></div>}
  </section>;
}

function SettingsGroup({ title, hint, icon, children }: { title: string; hint?: string; icon?: keyof typeof icons; children: ReactNode }) {
  return <section className="settings-group">
    <h2>{icon && <Icon name={icon} size={18}/>} {title}</h2>
    <div className="group-surface">{children}</div>
    {hint && <p className="group-hint">{hint}</p>}
  </section>;
}

function PushTargets({ targets, onNotice }: { targets: Settings["pushTargets"]; onNotice: (v: Notice) => void }) {
  const qc = useQueryClient();
  const [channel, setChannel] = useState<PushChannel>("feishu");
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [secret, setSecret] = useState("");
  const change = useMutation({
    mutationFn: (args: { action: "test" | "remove"; id: number } | { action: "add"; channel: PushChannel; name: string; address: string; secret?: string }) => {
      if (args.action === "add") return api.addPushTarget({ channel: args.channel, name: args.name, address: args.address, secret: args.secret });
      return args.action === "test" ? api.sendTestPush({ id: args.id }) : api.removePushTarget({ id: args.id });
    },
    async onSuccess(result, args) {
      if (result.ok && args.action === "add") {
        setName("");
        setAddress("");
        setSecret("");
      }
      if (result.ok && args.action !== "test") await qc.invalidateQueries({ queryKey: ["settings"] });
      onNotice({ ok: result.ok, text: result.message });
    },
    onError: (e: Error) => onNotice({ ok: false, text: e.message }),
  });
  return <>
    {targets.map(target => <div className="setting-row target-row" key={target.id}>
      <span>{target.name}<small>{pushChannelLabels[target.channel]}</small></span>
      <div className="setting-control">
        <button type="button" className="text-button" disabled={change.isPending}
          aria-label={`发送测试通知：${target.name}`}
          onClick={() => change.mutate({ action: "test", id: target.id })}>
          {change.isPending && change.variables?.action === "test" && change.variables.id === target.id ? "发送中…" : "发送测试通知"}
        </button>
        <button type="button" className="text-button destructive" disabled={change.isPending}
          aria-label={`移除接收端：${target.name}`}
          onClick={() => change.mutate({ action: "remove", id: target.id })}>移除</button>
      </div>
    </div>)}
    <form className="setting-stack" onSubmit={e => {
      e.preventDefault();
      change.mutate({ action: "add", channel, name, address, secret: channel === "feishu" ? secret : undefined });
    }}>
      <label htmlFor="pushChannel">推送渠道</label>
      <select id="pushChannel" value={channel} disabled={change.isPending} onChange={e => {
        setChannel(e.target.value === "bark" ? "bark" : "feishu");
        setAddress("");
        setSecret("");
      }}>
        <option value="feishu">飞书机器人</option>
        <option value="bark">Bark</option>
      </select>
      <label htmlFor="pushName">接收端名称</label>
      <input id="pushName" value={name} maxLength={60} disabled={change.isPending}
        placeholder={channel === "feishu" ? "例如：优惠群" : "例如：我的 iPhone"}
        onChange={e => setName(e.target.value)} required/>
      <label htmlFor="pushAddress">{channel === "feishu" ? "飞书 Webhook 地址" : "Bark 推送地址"}</label>
      <input id="pushAddress" type="password" autoComplete="new-password" value={address} maxLength={500}
        disabled={change.isPending} placeholder={channel === "feishu" ? "粘贴机器人 Webhook" : "https://api.day.app/设备密钥"}
        onChange={e => setAddress(e.target.value)} required/>
      {channel === "feishu" && <>
        <label htmlFor="pushSecret">签名密钥（可选）</label>
        <input id="pushSecret" type="password" autoComplete="new-password" value={secret} maxLength={300}
          disabled={change.isPending} onChange={e => setSecret(e.target.value)}/>
      </>}
      <button className="text-button" disabled={change.isPending || !name.trim() || !address.trim()}>添加接收端</button>
    </form>
  </>;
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
    mutationFn: () => api.testAi({}),
    onSuccess: onNoticeResult, onError: (e: Error) => onNotice({ ok: false, text: e.message }),
  });
  function onNoticeResult(v: { ok: boolean; message: string }) { onNotice({ ok: v.ok, text: v.message }); }
  const source = useMutation({
    mutationFn: (args: { key: string; enabled: boolean }) => api.setPushSource(args),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["dashboard"] }),
    onError: (e: Error) => onNotice({ ok: false, text: e.message }),
  });
  if (query.isPending) return <div className="empty-state" role="status">正在读取设置…</div>;
  if (!query.data) return <div className="empty-state surface" role="alert"><h2>设置暂时无法加载</h2><button className="text-button" onClick={() => query.refetch()}>重新加载</button></div>;
  const settings = query.data;
  const edit = (key: string, value: string) => setDraft(d => ({ ...d, [key]: value }));
  const keyInput = (field: KeyField, status: Settings["openrouter"], label: string) => <form className="setting-row" onSubmit={e => { e.preventDefault(); if (draft[field]?.trim()) save.mutate({ [field]: draft[field] }); }}>
    <label htmlFor={field}>{label}<small>{status.set ? `已配置${status.tail ? ` · 末尾 ${status.tail}` : ""}` : "未配置 · 可选"}</small></label>
    <div className="setting-control"><input id={field} type="password" autoComplete="new-password" value={draft[field] ?? ""} placeholder={status.set ? "输入新密钥以替换" : "粘贴密钥"} onChange={e => edit(field, e.target.value)} maxLength={300}/><button className="text-button" disabled={save.isPending || !draft[field]?.trim()}>保存</button>{status.set && <button type="button" className="text-button destructive" disabled={save.isPending} onClick={() => save.mutate({ [field]: "" })}>移除</button>}</div>
  </form>;
  return <div className="settings-content">
    <SettingsGroup title="指定帖子监控" icon="radar" hint="开启后只检查这个帖子。可随时恢复全部来源。">
      <form className="setting-stack" onSubmit={e => { e.preventDefault(); save.mutate({ watchUrl: draft.watchUrl ?? settings.watchUrl }); }}>
        <label htmlFor="watchUrl">帖子地址<small>{settings.watchUrl ? "已启用单帖监控" : "未启用"}</small></label>
        <input id="watchUrl" type="url" inputMode="url" maxLength={500} placeholder="https://example.com/topic/123" value={draft.watchUrl ?? settings.watchUrl} onChange={e => edit("watchUrl", e.target.value)} />
        <div className="setting-control"><button className="text-button" disabled={save.isPending || draft.watchUrl === undefined}>保存监控</button>{settings.watchUrl && <button type="button" className="text-button destructive" disabled={save.isPending} onClick={() => save.mutate({ watchUrl: "" })}>恢复全部来源</button>}</div>
      </form>
    </SettingsGroup>
    <SettingsGroup title="AI 评分" icon="sparkles" hint="配置 OpenRouter Key 后，自动为优惠评分与分类。">
      {keyInput("openrouterKey", settings.openrouter, "OpenRouter Key")}
      <div className="setting-row"><span>连接验证</span><button className="text-button" disabled={test.isPending || (!settings.openrouter.set && !settings.decision.set)} onClick={() => test.mutate()}>{test.isPending ? "验证中…" : "测试 AI"}</button></div>
    </SettingsGroup>
    <SettingsGroup title="通知" icon="bell" hint="符合规则的新优惠会发给所有接收端。静默时段使用北京时间。">
      <PushTargets targets={settings.pushTargets} onNotice={onNotice}/>
      <form className="setting-row" onSubmit={e => { e.preventDefault(); save.mutate({ quietHours: draft.quietHours ?? settings.quietHours }); }}><label htmlFor="quietHours">夜间静默</label><div className="setting-control"><select id="quietHours" value={draft.quietHours ?? settings.quietHours} onChange={e => edit("quietHours", e.target.value)}><option value="23-8">23:00 – 08:00</option><option value="22-8">22:00 – 08:00</option><option value="off">不静默</option>{!["23-8", "22-8", "off"].includes(settings.quietHours) && <option value={settings.quietHours}>{settings.quietHours}</option>}</select><button className="text-button" disabled={save.isPending || draft.quietHours === undefined}>保存</button></div></form>
    </SettingsGroup>
    <details className="advanced"><summary><span><Icon name="settings" size={18}/>更多设置</span><Icon name="down" size={16}/></summary>
      <SettingsGroup title="抓取辅助" hint="仅在 LINUX DO 或 X 来源被限流时填写 Jina Key。">{keyInput("jinaKey", settings.jina, "Jina Key")}</SettingsGroup>
      <SettingsGroup title="推送来源">{dashboard?.stats.sources.map(s => <label className="setting-row" key={s.key}><span>{s.name}</span><input className="switch" type="checkbox" role="switch" checked={s.push} disabled={source.isPending} onChange={e => source.mutate({ key: s.key, enabled: e.target.checked })}/></label>)}</SettingsGroup>
      <SettingsGroup title="X 账号" hint="每行一个 用户名:备注；清空并保存可恢复默认账号。"><form className="setting-stack" onSubmit={e => { e.preventDefault(); save.mutate({ xAccounts: draft.xAccounts ?? settings.xAccounts }); }}><label htmlFor="xAccounts">监听名单</label><textarea id="xAccounts" rows={5} maxLength={2000} value={draft.xAccounts ?? settings.xAccounts} onChange={e => edit("xAccounts", e.target.value)}/><button className="text-button" disabled={save.isPending || draft.xAccounts === undefined}>保存账号</button></form></SettingsGroup>
      <SettingsGroup title="自定义 AI 接口" hint="使用兼容的决策接口时再填写。留空保存可恢复默认。">
        {keyInput("decisionKey", settings.decision, "接口 Key")}
        <form className="setting-stack" onSubmit={e => { e.preventDefault(); save.mutate({ decisionEndpoint: draft.decisionEndpoint ?? settings.decisionEndpoint, decisionModel: draft.decisionModel ?? settings.decisionModel }); }}><label htmlFor="decisionEndpoint">接口地址</label><input id="decisionEndpoint" type="url" maxLength={300} value={draft.decisionEndpoint ?? settings.decisionEndpoint} onChange={e => edit("decisionEndpoint", e.target.value)}/><label htmlFor="decisionModel">模型名称</label><input id="decisionModel" maxLength={200} value={draft.decisionModel ?? settings.decisionModel} onChange={e => edit("decisionModel", e.target.value)}/><button className="text-button" disabled={save.isPending || (draft.decisionEndpoint === undefined && draft.decisionModel === undefined)}>保存接口</button></form>
      </SettingsGroup>
    </details>
  </div>;
}

const categoryStyles: Record<string, { tone: string; icon: keyof typeof icons }> = {
  "免费白嫖": { tone: "green", icon: "gift" },
  "限免": { tone: "green", icon: "gift" },
  "游戏": { tone: "violet", icon: "game" },
  "AI 相关": { tone: "violet", icon: "sparkles" },
  "VPS/云服务": { tone: "blue", icon: "cloud" },
  "会员订阅": { tone: "amber", icon: "star" },
  "低价优惠": { tone: "amber", icon: "tag" },
};

type DealControls = { deal: Deal; onToggle: (deal: Deal, field: "favorite" | "claimed") => void; pending: boolean };

function DealActions({ deal, onToggle, pending }: DealControls) {
  return <div className="deal-actions">
    <button className={`icon-button favorite${deal.favorite ? " selected" : ""}`}
      aria-label={`${deal.favorite ? "取消收藏" : "收藏"}：${deal.title}`}
      aria-pressed={deal.favorite} disabled={pending} onClick={() => onToggle(deal, "favorite")}><Icon name="star"/></button>
    <button className="text-button claimed-button" aria-pressed={deal.claimed} disabled={pending}
      onClick={() => onToggle(deal, "claimed")}><Icon name="check" size={15}/> {deal.claimed ? "已领取" : "标记已领"}</button>
  </div>;
}

function DealCard({ deal, onToggle, pending }: DealControls) {
  const expired = deal.expiresAt !== null && deal.expiresAt <= Date.now();
  const points = deal.aiScore === null ? null : Math.min(100, Math.max(0, Math.round(deal.aiScore * 200)));
  const categoryStyle = categoryStyles[deal.category];
  return <article className={`deal-card${deal.claimed ? " is-claimed" : ""}`}>
    <span className="symbol-tile" data-tone={categoryStyle?.tone}><Icon name={categoryStyle?.icon ?? "tag"} size={22}/></span>
    <div className="deal-copy">
      <h2><a href={deal.link} target="_blank" rel="noreferrer"><span>{deal.title}</span><Icon name="arrow" size={14}/></a></h2>
      <div className="deal-meta">
        <span>{deal.source}</span><span aria-hidden="true">·</span>
        <time dateTime={deal.publishedAt ? new Date(deal.publishedAt).toISOString() : undefined}>{timeLabel(deal.publishedAt)}</time>
      </div>
      {deal.summary && <p className="deal-summary">{deal.summary}</p>}
      <div className="deal-flags">
        <span className="badge">{deal.category}</span>
        {points !== null && <span className={`badge${points >= 60 ? " good" : ""}`}>AI {points}</span>}
        {deal.expiresAt !== null && <span className={`expiry${expired ? " destructive" : ""}`}>{expired ? "已过期" : `${new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric" }).format(deal.expiresAt)} 到期`}</span>}
      </div>
    </div>
    <DealActions deal={deal} onToggle={onToggle} pending={pending}/>
  </article>;
}

function WatchedTopic({ stats, deal, onToggle, pending }: Omit<DealControls, "deal"> & { stats: Dashboard["stats"]; deal?: Deal }) {
  const checked = stats.watchCheckedAt;
  const failed = stats.errors.length > 0;
  return <section className="watched-topic surface" aria-labelledby="watched-topic-heading">
    <div className="radar-display" aria-hidden="true">
      <div className="radar-rings"><span/><span/><span/><span/><i/></div>
    </div>
    <div className="watched-topic-copy">
      <div className="watch-status">
        <span className={`status-dot${failed ? " failed" : checked ? " healthy" : ""}`}/>
        {failed ? "检查失败" : checked ? "监控中" : "等待首次检查"}
      </div>
      <h2 id="watched-topic-heading">{deal?.title ?? "监控目标"}</h2>
      {deal?.summary && <p className="deal-summary">{deal.summary}</p>}
      <div className="watch-target-actions">
        <a className="original-link" href={stats.watchUrl} target="_blank" rel="noreferrer">
          查看原帖 <Icon name="arrow" size={15}/>
        </a>
        {deal && <DealActions deal={deal} onToggle={onToggle} pending={pending}/>}
      </div>
    </div>
  </section>;
}

function SourceHealth({ stats }: { stats: Dashboard["stats"] }) {
  return <details className="source-health surface" open>
    <summary>
      <span className="source-heading"><span className="symbol-tile"><Icon name="signal" size={19}/></span>来源状态</span>
      <Icon name="down" size={16}/>
    </summary>
    <p className="source-overview"><span className={`status-dot${stats.errors.length ? " failed" : stats.okSources ? " healthy" : ""}`}/>{stats.okSources} / {stats.totalSources} 个来源正常</p>
    <ul>{stats.sources.map(source => {
      const error = stats.errors.find(item => item.source === source.name);
      const logo = sourceLogos[source.key];
      return <li key={source.key}>
        <span className="source-name">
          {logo ? <img className="source-logo" src={logo} alt="" width={24} height={24}/> : <span className="source-logo"><Icon name="tag" size={14}/></span>}
          {source.name}
        </span>
        <span className="source-count">{source.ok ? `${source.count} 条` : error ? "失败" : "等待"}</span>
        {error && <p className="source-error">{error.error}</p>}
      </li>;
    })}</ul>
  </details>;
}

const sourceLogos: Record<string, string> = {
  appinn: appinnLogo, ghxi: ghxiLogo, iplaysoft: iplaysoftLogo,
  linuxdo: linuxdoLogo, nodeseek: nodeseekLogo, v2ex: v2exLogo,
};

export function App() {
  const qc = useQueryClient();
  const [page, setPage] = useState<"feed" | "favorites" | "settings">("feed");
  const [search, setSearch] = useState("");
  const [source, setSource] = useState("");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState<"latest" | "value">("latest");
  const [notice, setNotice] = useState<Notice | null>(null);
  const autoRefreshed = useRef<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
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
  const reset = () => {
    searchInput.current?.focus({ preventScroll: true });
    setSearch("");
    setSource("");
    setCategory("");
    setSort("latest");
  };
  const pageTitle = page === "settings" ? "设置" : watch ? "帖子监控" : page === "favorites" ? "我的收藏" : "最新优惠";
  const refreshLabel = watch
    ? refresh.isPending ? "正在检查…" : "检查修改"
    : refresh.isPending ? "正在更新…" : "更新优惠";
  const filterActive = Boolean(search || source || category || sort !== "latest");
  const lastUpdate = watch ? watch.watchCheckedAt : data?.stats.lastRunAt;
  const favoriteCount = data?.deals.filter(deal => deal.favorite).length ?? 0;

  return <div className="app">
    <a className="skip-link" href="#main">跳到内容</a>
    <header className="sidebar">
      <a className="brand" href="./" onClick={event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        navigate("feed");
      }}>
        <span className="brand-icon"><Icon name="radar" size={22}/></span>
        <span>Deal Radar</span>
      </a>
      <p className="navigation-label">你的优惠空间</p>
      <nav className="app-navigation" aria-label="主导航">
        <button aria-current={page === "feed" ? "page" : undefined} onClick={() => navigate("feed")}>
          <Icon name={data?.stats.watchUrl ? "radar" : "tag"}/><span>{data?.stats.watchUrl ? "帖子监控" : "最新优惠"}</span>
        </button>
        <button aria-current={page === "favorites" ? "page" : undefined} onClick={() => navigate("favorites")}>
          <Icon name="star"/><span>我的收藏</span>
          {favoriteCount > 0 && <span className="navigation-count" aria-hidden="true">{favoriteCount}</span>}
        </button>
        <button aria-current={page === "settings" ? "page" : undefined} onClick={() => navigate("settings")}>
          <Icon name="settings"/><span>设置</span>
        </button>
      </nav>
      <div className="sidebar-footer"><span className="sidebar-caption">发现好物，轻松一点。</span><div className="session-control"><SessionButton/></div></div>
    </header>

    <main id="main" className="main-content" tabIndex={-1}>
      <header className="page-heading">
        <div>
          <p className="page-eyebrow">{page === "settings" ? "PREFERENCES" : watch ? "WATCHING" : page === "favorites" ? "YOUR COLLECTION" : "DISCOVER"}</p>
          <h1 ref={heading} tabIndex={-1}>{pageTitle}</h1>
          {page === "settings" && <p className="page-description">按你的方式，发现和接收优惠。</p>}
          {page !== "settings" && lastUpdate != null && <p className="last-updated">
            <Icon name="clock" size={15}/>
            {watch ? "上次检查" : "上次更新"} {timeLabel(lastUpdate)}
          </p>}
        </div>
        {page !== "settings" && <button className="primary-button" onClick={() => refresh.mutate()}
          disabled={refresh.isPending || dashboard.isPending}>
          <span className={refresh.isPending ? "spinning" : ""}><Icon name="refresh" size={18}/></span>
          {refreshLabel}
        </button>}
      </header>

      {page !== "settings" && !watch && data && <FeedOverview count={page === "favorites" ? favoriteCount : data.deals.filter(deal => !NON_DEALS.has(deal.category)).length} sources={data.stats.okSources} totalSources={data.stats.totalSources} favorites={page === "favorites"}/>}
      {page === "settings" ? <SettingsPage dashboard={data} onNotice={setNotice}/> : watch ?
        <div className="watch-content" aria-busy={refresh.isPending}>
          <WatchedTopic stats={watch} deal={watchedDeal} pending={toggle.isPending} onToggle={onToggle}/>
          <WatchDetails stats={watch}/>
        </div> : <div className={`feed-layout${data && page === "feed" ? " with-sources" : ""}`}>
          <section className="feed-content" aria-label={pageTitle}>
            <div className="filter-bar">
              <div className="search-field">
                <Icon name="search" size={18}/>
                <input ref={searchInput} type="search" aria-label="搜索优惠" placeholder="搜索标题、摘要或来源" value={search} onChange={event => setSearch(event.target.value)}/>
                {search && <button className="icon-button" aria-label="清空搜索" type="button" onClick={() => { searchInput.current?.focus(); setSearch(""); }}><Icon name="close" size={16}/></button>}
              </div>
              <div className="filter-selects">
                <label><span className="sr-only">来源</span><select value={source} onChange={event => setSource(event.target.value)}>
                  <option value="">全部来源</option>
                  {data?.stats.sources.map(item => <option key={item.key} value={item.name}>{item.name}</option>)}
                </select><Icon name="chevrons" size={15}/></label>
                <label><span className="sr-only">类别</span><select value={category} onChange={event => setCategory(event.target.value)}>
                  <option value="">全部类别</option>
                  {categories.map(item => <option key={item}>{item}</option>)}
                </select><Icon name="chevrons" size={15}/></label>
              </div>
            </div>
            <div className="results-heading">
              <div className="results-count">
                <span aria-live="polite">{dashboard.isPending ? "正在加载" : `${visible.length} 条优惠`}</span>
                {filterActive && <button className="text-button" onClick={reset}>重置筛选</button>}
              </div>
              <fieldset className="sort-control">
                <legend className="sr-only">排序</legend>
                <div className="segments">
                  <label><input className="sr-only" type="radio" name="deal-sort" checked={sort === "latest"} onChange={() => setSort("latest")}/><span>最新发布</span></label>
                  <label><input className="sr-only" type="radio" name="deal-sort" checked={sort === "value"} onChange={() => setSort("value")}/><span>AI 价值优先</span></label>
                </div>
              </fieldset>
            </div>
            {dashboard.isError && <div className="inline-error" role="alert">
              加载失败，请检查连接。<button className="text-button" onClick={() => dashboard.refetch()}>重试</button>
            </div>}
            {dashboard.isPending ? <div className="deal-list surface" aria-hidden="true">
              {Array.from({ length: 4 }, (_, index) => <div className="skeleton" key={index}><span/><span/></div>)}
            </div> : visible.length > 0 ? <div className="deal-list surface" aria-busy={refresh.isPending}>
              {visible.map(deal => <DealCard key={deal.id} deal={deal} pending={toggle.isPending} onToggle={onToggle}/>)}
            </div> : !dashboard.isError && <div className="empty-state surface">
              <span className="symbol-tile"><Icon name={page === "favorites" && !filterActive ? "star" : "search"} size={24}/></span>
              <h2>{page === "favorites" && !filterActive ? "还没有收藏" : refresh.isPending ? "正在更新优惠" : filterActive ? "没有符合条件的优惠" : "暂无优惠"}</h2>
              {page === "favorites" && !filterActive && <p>点按优惠旁的星标即可收藏。</p>}
            </div>}
          </section>
          {data && page === "feed" && <aside aria-label="采集状态"><SourceHealth stats={data.stats}/></aside>}
        </div>}
    </main>

    {notice && <div className={`notice${notice.ok ? "" : " error"}`} role={notice.ok ? "status" : "alert"}>
      {notice.ok && <Icon name="check" size={18}/>}
      <span>{notice.text}</span><button className="icon-button" aria-label="关闭提示" onClick={() => setNotice(null)}><Icon name="close" size={18}/></button>
    </div>}
  </div>;
}
