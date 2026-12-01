// 独立运行服务：SQLite + 自动迁移 + POST /actions + 前端页面（Bun HTML bundler + Tailwind）
// + 每 2 小时自动刷新。不依赖任何托管平台，`bun run start` 即可。
//
// 环境变量（均可写在根目录 .env，Bun 会自动加载）：
//   PORT                端口，默认 3000
//   HOST                监听地址，默认 0.0.0.0
//   DATA_DIR            数据目录（SQLite 文件所在），默认 ./data
//   REFRESH_INTERVAL_MINUTES  自动刷新间隔（分钟），默认 120；0 = 关闭
//   XIZHI_KEY           息知微信推送 Key（可选）
//   OPENROUTER_API_KEY  OpenRouter Key，用于 AI 评分/分类/排行榜（可选）
//   OPENROUTER_MODEL    默认 baidu/ernie-5.5-flash-preview:free（免费，失败自动换备用模型）
//   PUSH_QUIET_HOURS    推送静默时段（北京时间），默认 23-8；off = 关闭
//   DECISION_ENDPOINT   决策格式（state + questions）接口地址，默认 OpenRouter /api/alpha/decisions
//   DECISION_MODEL      决策模型，默认 perplexity/pplx-decider-v1.3:free
//   DECISION_API_KEY    决策接口 Key；接口是 OpenRouter 时可不填，复用 OPENROUTER_API_KEY
//   JINA_API_KEY        Jina Reader Key（可选），LINUX DO 被限流（HTTP 429）时配置
//   ACCESS_PASSWORD     生产环境必填，至少 12 位的页面与 API 访问密码
//   AUTH_COOKIE_SECURE  HTTPS 反向代理部署时设为 true
//   APP_ORIGIN          外部访问来源（含协议），隧道访问时留空
import { Database } from "bun:sqlite";
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { makeCtx } from "@hatch/space-sdk";
import { Actions, formatXAccounts, parseXAccounts } from "../server/src/actions";
import { createAuth } from "./auth";
import { loginPage } from "./login";

const auth = createAuth();
const production = process.env.NODE_ENV === "production";

const root = join(import.meta.dir, "..");
const dataDir = process.env.DATA_DIR
  ? isAbsolute(process.env.DATA_DIR)
    ? process.env.DATA_DIR
    : join(root, process.env.DATA_DIR)
  : join(root, "data");
mkdirSync(dataDir, { recursive: true });
const dbPath = join(dataDir, "deals.sqlite");
const sqlite = new Database(dbPath, { create: true });
sqlite.run("PRAGMA journal_mode = WAL");
sqlite.run("PRAGMA busy_timeout = 5000");
sqlite.run("PRAGMA cache_size = -8192"); // 8 MiB page cache for small servers

// ---- 迁移：按文件名顺序执行 drizzle/*.sql，已执行的记在 __migrations ----
sqlite.run("CREATE TABLE IF NOT EXISTS __migrations (name TEXT PRIMARY KEY)");
for (const f of readdirSync(join(root, "drizzle")).filter((f) => f.endsWith(".sql")).sort()) {
  if (sqlite.query("SELECT 1 FROM __migrations WHERE name = ?").get(f)) continue;
  sqlite.transaction(() => {
    for (const stmt of readFileSync(join(root, "drizzle", f), "utf8").split("--> statement-breakpoint")) {
      if (stmt.trim()) sqlite.run(stmt);
    }
    sqlite.run("INSERT INTO __migrations (name) VALUES (?)", [f]);
  })();
  console.log(`[migrate] ${f}`);
}

// ---- 把环境变量里的配置写入 app_settings（服务端只从该表读取，永不下发前端） ----
const putSetting = sqlite.prepare(
  "INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
);
const isReal = (v: string | undefined): v is string => !!v && !/^YOUR_/i.test(v.trim());
const configured: string[] = [];
if (isReal(process.env.XIZHI_KEY)) {
  putSetting.run("xizhi_key", process.env.XIZHI_KEY.trim());
  configured.push("微信推送");
}
if (isReal(process.env.PUSHDEER_KEY) && isReal(process.env.PUSHDEER_ENDPOINT)) configured.push("PushDeer 推送（优先）");
if (isReal(process.env.OPENROUTER_API_KEY)) {
  putSetting.run("openrouter_key", process.env.OPENROUTER_API_KEY.trim());
  configured.push("AI 评分");
}
if (isReal(process.env.OPENROUTER_MODEL)) putSetting.run("openrouter_model", process.env.OPENROUTER_MODEL.trim());
if (isReal(process.env.DECISION_API_KEY)) {
  putSetting.run("decision_key", process.env.DECISION_API_KEY.trim());
  configured.push("决策模型评分");
}
if (isReal(process.env.DECISION_ENDPOINT)) putSetting.run("decision_endpoint", process.env.DECISION_ENDPOINT.trim());
if (isReal(process.env.DECISION_MODEL)) putSetting.run("decision_model", process.env.DECISION_MODEL.trim());
// Compatibility with the previous Jev-only environment variables.
const legacyJevEnv = isReal(process.env.TYPESAFE_API_KEY) &&
  ![process.env.DECISION_API_KEY, process.env.DECISION_ENDPOINT, process.env.DECISION_MODEL].some(isReal);
if (legacyJevEnv) {
  putSetting.run("decision_key", process.env.TYPESAFE_API_KEY!.trim());
  putSetting.run("decision_endpoint", "https://api.typesafe.ai/v1/systemone");
  putSetting.run("decision_model", isReal(process.env.TYPESAFE_MODEL) ? process.env.TYPESAFE_MODEL.trim() : "jev-latest");
  configured.push("决策模型评分（兼容旧 Jev 配置）");
}
if (isReal(process.env.JINA_API_KEY)) putSetting.run("jina_key", process.env.JINA_API_KEY.trim());
if (isReal(process.env.PUSH_QUIET_HOURS)) putSetting.run("push_quiet_hours", process.env.PUSH_QUIET_HOURS.trim());
if (isReal(process.env.X_ACCOUNTS)) {
  const { accounts } = parseXAccounts(process.env.X_ACCOUNTS);
  if (accounts.length > 0) putSetting.run("x_accounts", formatXAccounts(accounts));
}

// 记下哪些配置来自 .env：页面设置里提示「重启后以 .env 为准」
const envManaged = [
  ["XIZHI_KEY", "xizhi_key"],
  ["OPENROUTER_API_KEY", "openrouter_key"],
  ["DECISION_API_KEY", "decision_key"],
  ["JINA_API_KEY", "jina_key"],
  ["PUSH_QUIET_HOURS", "push_quiet_hours"],
  ["X_ACCOUNTS", "x_accounts"],
]
  .filter(([env]) => isReal(process.env[env!]))
  .map(([, key]) => key);
if (legacyJevEnv) envManaged.push("decision_key");
putSetting.run("env_managed", envManaged.join(","));

const ctx = makeCtx(sqlite);
type ActionDef = { request: { parse(v: unknown): unknown }; handler: (c: typeof ctx, a: unknown) => Promise<unknown> };
const actions = Actions as unknown as Record<string, ActionDef>;

// ---- 定时刷新（对应 space.json 里的托管定时任务） ----
const intervalMin = Number(process.env.REFRESH_INTERVAL_MINUTES ?? 120);
if (!Number.isFinite(intervalMin) || intervalMin < 0 || (intervalMin > 0 && intervalMin < 1) || intervalMin > 35790) {
  throw new Error("REFRESH_INTERVAL_MINUTES 必须为 0，或 1～35790 之间的分钟数");
}
let refreshing = false;
if (intervalMin > 0) {
  setInterval(async () => {
    if (refreshing) return;
    refreshing = true;
    try { await actions.refreshDeals!.handler(ctx, {}); }
    catch (e) { console.error("[cron] refresh failed:", e); }
    finally { refreshing = false; }
  }, intervalMin * 60 * 1000);
}

// Production serves prebuilt assets; no React/Tailwind compilation on the 1 GiB host.
const dist = join(root, "client", "dist");
if (production && !existsSync(join(dist, "index.html"))) throw new Error("请先运行 bun run build:client");
const assets = new Map<string, string>();
if (production) {
  for (const file of readdirSync(dist, { recursive: true })) {
    const name = String(file).replaceAll("\\", "/");
    assets.set(`/${name}`, join(dist, name));
  }
  assets.set("/", join(dist, "index.html"));
}
const devRoutes: Record<string, Bun.HTMLBundle> = production ? {} : { "/": (await import("../client/index.html")).default };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
const redirect = (location: string, cookie?: string) => new Response(null, { status: 303, headers: { location, "cache-control": "no-store", ...(cookie ? { "set-cookie": cookie } : {}) } });

const server = Bun.serve({
  port: Number(process.env.PORT ?? 3000),
  hostname: process.env.HOST ?? "0.0.0.0",
  idleTimeout: 255, // 一轮抓取 + AI 评分可能要几十秒
  development: !production,
  maxRequestBodySize: 64 * 1024,
  routes: devRoutes,
  async fetch(req, server) {
    const url = new URL(req.url);
    const path = url.pathname;
    if (path === "/healthz" && req.method === "GET") return new Response("ok");
    if (path === "/auth/session" && req.method === "GET") return json({ enabled: auth.enabled, authenticated: auth.authenticated(req) });
    if (path === "/login" && req.method === "GET") {
      return auth.authenticated(req) ? redirect("/") : loginPage(url.searchParams.has("error"));
    }
    if (req.method === "POST" && !auth.sameOrigin(req)) return json({ error: "请求来源无效" }, 403);
    if (path === "/auth/login" && req.method === "POST") {
      if (!auth.enabled) return redirect("/");
      let candidate: FormDataEntryValue | null;
      try { candidate = (await req.formData()).get("password"); }
      catch { return json({ error: "登录表单无效" }, 400); }
      if (typeof candidate !== "string" || candidate.length > 1024) return json({ error: "密码格式无效" }, 400);
      const result = auth.login(candidate, server.requestIP(req)?.address ?? "unknown");
      if (result.status === 429) return new Response("尝试次数过多，请稍后重试。", { status: 429, headers: { "retry-after": String(result.retryAfter), "cache-control": "no-store", "content-type": "text/plain; charset=utf-8" } });
      return result.status === 200 ? redirect("/", result.cookie) : redirect("/login?error=1");
    }
    if (!auth.authenticated(req)) {
      return path === "/actions" || req.method !== "GET" ? json({ error: "请先验证访问密码" }, 401) : redirect("/login");
    }
    if (path === "/auth/logout" && req.method === "POST") return redirect("/login", auth.logout(req));
    if (path === "/actions" && req.method === "POST") {
        try {
          const { action, args } = (await req.json()) as { action: string; args: unknown };
          if (typeof action !== "string") return json({ error: "action 必须是字符串" }, 400);
          const def = Object.hasOwn(actions, action) ? actions[action] : undefined;
          if (!def) return json({ error: "未知操作" }, 404);
          if (action === "refreshDeals" && refreshing) return json({ error: "正在抓取，请稍后再试" }, 409);
          const parsed = def.request.parse(args ?? {});
          if (action === "refreshDeals") refreshing = true;
          try { return json(await def.handler(ctx, parsed)); }
          finally { if (action === "refreshDeals") refreshing = false; }
        } catch (e) {
          console.error(e);
          return json({ error: "操作失败，请检查参数或服务日志" }, 500);
        }
    }
    const file = assets.get(path);
    if (file && (req.method === "GET" || req.method === "HEAD")) return new Response(req.method === "HEAD" ? null : Bun.file(file), {
      headers: { "content-type": Bun.file(file).type, "cache-control": "private, no-store", "x-content-type-options": "nosniff", "referrer-policy": "same-origin" },
    });
    return new Response("Not found", { status: 404 });
  },
});

console.log(`
  每日优惠情报 已启动 → http://localhost:${server.port}
  数据库：${dbPath}
  已启用：${configured.length ? configured.join("、") : "基础抓取（未配置推送 / AI，可在页面「设置」或 .env 中添加）"}
  自动刷新：${intervalMin > 0 ? `每 ${intervalMin} 分钟` : "已关闭"}
  访问验证：${auth.enabled ? "已开启" : "未开启（仅限本地开发）"}
`);

for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => {
  void server.stop(true).then(() => { sqlite.close(); process.exit(0); });
});
