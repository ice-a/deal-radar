CREATE TABLE push_targets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  channel TEXT NOT NULL CHECK (channel IN ('feishu', 'bark')),
  name TEXT NOT NULL,
  address TEXT NOT NULL,
  secret TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE UNIQUE INDEX push_targets_channel_address ON push_targets (channel, address);
--> statement-breakpoint
CREATE TABLE push_deliveries (
  target_id INTEGER NOT NULL REFERENCES push_targets (id) ON DELETE CASCADE,
  deal_id INTEGER NOT NULL REFERENCES deals (id) ON DELETE CASCADE,
  PRIMARY KEY (target_id, deal_id)
);
--> statement-breakpoint
CREATE INDEX push_deliveries_deal_id ON push_deliveries (deal_id);
--> statement-breakpoint
DELETE FROM app_settings WHERE key GLOB 'xizhi_*';
