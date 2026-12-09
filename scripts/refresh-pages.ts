import { Database } from "bun:sqlite";
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { refreshDealsForStaticExport } from "../server/src/actions";
import { makeCtx } from "../standalone/space-sdk/server";
import { importLegacySettings } from "../standalone/settings";
import { createStaticFeed } from "../standalone/static-feed";

const root = resolve(import.meta.dir, "..");
const outputDir = join(root, "site");
const db = new Database(":memory:");

try {
  db.run("PRAGMA foreign_keys = ON");
  const migrationsDir = join(root, "drizzle");
  const migrations = readdirSync(migrationsDir).filter((name) => name.endsWith(".sql")).sort();
  for (const migration of migrations) {
    const contents = readFileSync(join(migrationsDir, migration), "utf8");
    for (const statement of contents.split("--> statement-breakpoint")) {
      if (statement.trim()) db.run(statement);
    }
  }

  importLegacySettings(db);
  const dashboard = await refreshDealsForStaticExport(makeCtx(db));
  if (dashboard.stats.okSources === 0) {
    throw new Error("所有优惠来源均抓取失败，保留 Pages 上一次成功发布的内容。");
  }

  const feed = createStaticFeed(dashboard);
  mkdirSync(outputDir, { recursive: true });
  const output = join(outputDir, "data.json");
  writeFileSync(output, `${JSON.stringify(feed)}\n`, "utf8");
  console.log(`优惠数据已写入 ${output}：${feed.deals.length} 条，${dashboard.stats.okSources}/${dashboard.stats.totalSources} 个来源正常，${statSync(output).size} 字节。`);
} finally {
  db.close();
}
