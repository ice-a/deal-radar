import { Database } from "bun:sqlite";
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { makeCtx } from "@hatch/space-sdk";
import { Actions } from "../server/src/actions";
import { createAuth } from "./auth";
import { createRequestHandler } from "./http";
import { importLegacySettings } from "./settings";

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
sqlite.run("PRAGMA foreign_keys = ON");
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

// Import legacy configuration once; later boots preserve UI settings.
importLegacySettings(sqlite);

const ctx = makeCtx(sqlite);
type ActionDef = { request: { parse(v: unknown): unknown }; handler: (c: typeof ctx, a: unknown) => Promise<unknown> };
const actions = Actions as unknown as Record<string, ActionDef>;

// ---- 定时刷新（对应 space.json 里的托管定时任务） ----
const intervalMin = Number(process.env.REFRESH_INTERVAL_MINUTES ?? 120);
if (!Number.isFinite(intervalMin) || intervalMin < 0 || (intervalMin > 0 && intervalMin < 1) || intervalMin > 35790) {
  throw new Error("REFRESH_INTERVAL_MINUTES 必须为 0，或 1～35790 之间的分钟数");
}
const refreshState = { refreshing: false };
if (intervalMin > 0) {
  setInterval(async () => {
    if (refreshState.refreshing) return;
    refreshState.refreshing = true;
    try { await actions.refreshDeals!.handler(ctx, {}); }
    catch (e) { console.error("[cron] refresh failed:", e); }
    finally { refreshState.refreshing = false; }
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
const handleRequest = createRequestHandler({ auth, actions, context: ctx, assets, refreshState });

const server = Bun.serve({
  port: Number(process.env.PORT ?? 3000),
  hostname: process.env.HOST ?? "0.0.0.0",
  idleTimeout: 255, // 一轮抓取 + AI 评分可能要几十秒
  development: !production,
  maxRequestBodySize: 64 * 1024,
  routes: devRoutes,
  fetch(req, server) {
    return handleRequest(req, server.requestIP(req)?.address ?? "unknown");
  },
});

console.log(`
  每日优惠情报 已启动 → http://localhost:${server.port}
  数据库：${dbPath}
  自动刷新：${intervalMin > 0 ? `每 ${intervalMin} 分钟` : "已关闭"}
  访问验证：${auth.enabled ? "已开启" : "未开启（仅限本地开发）"}
`);

for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => {
  void server.stop(true).then(() => { sqlite.close(); process.exit(0); });
});
