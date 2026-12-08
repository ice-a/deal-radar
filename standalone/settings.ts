import type { Database } from "bun:sqlite";

// Legacy environment settings are imported once. Even an explicitly cleared
// database value wins on later boots, so removing a key in the UI stays removed.
const LEGACY_SETTINGS = {
  XIZHI_KEY: "xizhi_key", OPENROUTER_API_KEY: "openrouter_key",
  OPENROUTER_MODEL: "openrouter_model", JINA_API_KEY: "jina_key",
  DECISION_API_KEY: "decision_key", DECISION_ENDPOINT: "decision_endpoint",
  DECISION_MODEL: "decision_model", PUSH_QUIET_HOURS: "push_quiet_hours",
  X_ACCOUNTS: "x_accounts",
} as const;

export function importLegacySettings(db: Database, env: Record<string, string | undefined> = process.env) {
  const real = (value: string | undefined): value is string => !!value?.trim() && !/^YOUR_/i.test(value.trim());
  const insert = db.prepare("INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING");
  db.transaction(() => {
    for (const [variable, key] of Object.entries(LEGACY_SETTINGS)) {
      if (real(env[variable])) insert.run(key, env[variable]!.trim());
    }
    if (real(env.TYPESAFE_API_KEY) && ![env.DECISION_API_KEY, env.DECISION_ENDPOINT, env.DECISION_MODEL].some(real)) {
      insert.run("decision_key", env.TYPESAFE_API_KEY.trim());
      insert.run("decision_endpoint", "https://api.typesafe.ai/v1/systemone");
      insert.run("decision_model", real(env.TYPESAFE_MODEL) ? env.TYPESAFE_MODEL.trim() : "jev-latest");
    }
    db.run("INSERT INTO app_settings (key, value) VALUES ('env_managed', '') ON CONFLICT(key) DO UPDATE SET value = ''");
  })();
}
