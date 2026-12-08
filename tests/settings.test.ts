import { expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { importLegacySettings } from "../standalone/settings";

test("legacy import preserves saved and cleared settings across restarts", () => {
  const db = new Database(":memory:");
  try {
    db.run("CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT)");
    importLegacySettings(db, { OPENROUTER_API_KEY: "sk-or-old-key", XIZHI_KEY: "XZexisting", JINA_API_KEY: "YOUR_KEY" });
    const value = (key: string) => (db.query("SELECT value FROM app_settings WHERE key = ?").get(key) as { value: string } | null)?.value;
    expect(value("openrouter_key")).toBe("sk-or-old-key");
    expect(value("jina_key")).toBeUndefined();
    db.run("UPDATE app_settings SET value = '' WHERE key = 'openrouter_key'");
    db.run("UPDATE app_settings SET value = 'XZchanged' WHERE key = 'xizhi_key'");
    importLegacySettings(db, { OPENROUTER_API_KEY: "sk-or-old-key", XIZHI_KEY: "XZexisting" });
    expect(value("openrouter_key")).toBe("");
    expect(value("xizhi_key")).toBe("XZchanged");
    expect(value("env_managed")).toBe("");
  } finally { db.close(); }
});

test("imports Jev legacy settings and gives explicit decision settings precedence", () => {
  for (const custom of [false, true]) {
    const db = new Database(":memory:");
    try {
      db.run("CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT)");
      importLegacySettings(db, { TYPESAFE_API_KEY: "legacy-secret", ...(custom ? { DECISION_API_KEY: "custom-secret", DECISION_ENDPOINT: "https://custom.example" } : {}) });
      const value = (key: string) => (db.query("SELECT value FROM app_settings WHERE key = ?").get(key) as { value: string }).value;
      expect(value("decision_key")).toBe(custom ? "custom-secret" : "legacy-secret");
      expect(value("decision_endpoint")).toBe(custom ? "https://custom.example" : "https://api.typesafe.ai/v1/systemone");
    } finally { db.close(); }
  }
});
