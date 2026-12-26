-- 0001_init.sql: Trà Đá Studio Multi-Channel Schema on Cloudflare D1

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  avatar_url TEXT,
  global_role TEXT NOT NULL DEFAULT 'editor', -- admin | editor | viewer
  status TEXT NOT NULL DEFAULT 'pending',     -- pending | active | disabled
  created_at TEXT NOT NULL,
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS channels (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  tagline TEXT,
  accent_color TEXT NOT NULL DEFAULT '#FF3C64',
  default_voice TEXT NOT NULL DEFAULT 'Minh Đức',
  default_speed REAL NOT NULL DEFAULT 1.15,
  source_config_json TEXT NOT NULL,
  pillars_json TEXT NOT NULL,
  prompt_config_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',      -- active | draft | archived
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS channel_members (
  channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'editor',        -- manager | editor | viewer
  PRIMARY KEY (channel_id, user_id)
);

CREATE TABLE IF NOT EXISTS ai_providers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  provider_type TEXT NOT NULL,                -- workers_ai | gemini | openai_compatible
  base_url TEXT NOT NULL DEFAULT '',
  api_key TEXT NOT NULL DEFAULT '',
  default_model TEXT NOT NULL DEFAULT '',
  purpose TEXT NOT NULL DEFAULT 'both',       -- script | scoring | both
  is_enabled INTEGER NOT NULL DEFAULT 1,
  priority INTEGER NOT NULL DEFAULT 50,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS digests (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  digest_date TEXT NOT NULL,
  items_json TEXT NOT NULL,
  sources_ok_json TEXT NOT NULL DEFAULT '[]',
  collected_at TEXT NOT NULL,
  UNIQUE (channel_id, digest_date)
);

CREATE TABLE IF NOT EXISTS episodes (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  episode_code TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',       -- draft | ready | rendering | published
  payload_json TEXT NOT NULL,
  word_count INTEGER NOT NULL DEFAULT 0,
  used_urls_json TEXT NOT NULL DEFAULT '[]',
  updated_by TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE (channel_id, episode_code)
);

CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  episode_id TEXT NOT NULL REFERENCES episodes(id) ON DELETE CASCADE,
  requested_by TEXT,
  runner_mode TEXT NOT NULL DEFAULT 'github_actions', -- github_actions | mac_worker
  status TEXT NOT NULL DEFAULT 'queued',      -- queued | claimed | running | done | failed | cancelled
  options_json TEXT NOT NULL,
  steps_json TEXT NOT NULL,
  logs_text TEXT NOT NULL DEFAULT '',
  video_url TEXT,
  youtube_url TEXT,
  tiktok_status TEXT,
  error_message TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_email TEXT,
  channel_id TEXT,
  action TEXT NOT NULL,
  target TEXT,
  meta_json TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_digests_channel_date ON digests(channel_id, digest_date);
CREATE INDEX IF NOT EXISTS idx_episodes_channel_updated ON episodes(channel_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_jobs_status_created ON jobs(status, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at);
