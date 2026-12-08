CREATE TABLE `watched_posts` (
  `link` text PRIMARY KEY NOT NULL,
  `title` text NOT NULL,
  `body_hash` text NOT NULL,
  `version` integer,
  `modified_at` integer,
  `event` text,
  `event_at` integer,
  `event_time_source` text
);
