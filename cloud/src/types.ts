export interface AppEnv {
  DB: D1Database;
  AI: Ai;
  ASSETS: Fetcher;
  ADMIN_EMAIL: string;
  APP_NAME: string;
  GITHUB_REPO: string;
  SESSION_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GITHUB_TOKEN?: string;
  WORKER_SHARED_SECRET?: string;
  DEV_BYPASS_EMAIL?: string;
}

export interface UserRow {
  id: string;
  email: string;
  name: string;
  avatar_url: string | null;
  global_role: 'admin' | 'editor' | 'viewer';
  status: 'pending' | 'active' | 'disabled';
  request_note?: string;
  created_at: string;
  last_login_at: string | null;
}

export interface PillarConfig {
  key: string;
  label: string;
  color: string;
  preset_set: string;
  keywords: string[];
}

export interface RssFeedConfig {
  source: string;
  url: string;
}

export interface SourceConfig {
  type: 'rss' | 'manual';
  feeds: RssFeedConfig[];
  trends_url?: string;
  top_read_url?: string;
  impact_keywords?: string[];
}

export interface PromptConfig {
  persona: string;
  word_target: string;
  rules: string[];
  disclaimer: string;
  outro_cta: string;
}

export interface ChannelRow {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  accent_color: string;
  default_voice: string;
  default_speed: number;
  source_config_json: string;
  pillars_json: string;
  prompt_config_json: string;
  status: 'active' | 'draft' | 'archived';
  sort_order: number;
  created_at: string;
}

export interface AiProviderRow {
  id: string;
  name: string;
  provider_type: 'workers_ai' | 'gemini' | 'openai_compatible';
  base_url: string;
  api_key: string;
  default_model: string;
  purpose: 'script' | 'scoring' | 'both';
  is_enabled: number;
  priority: number;
  updated_at: string;
}

export interface HeatBreakdown {
  coverage: number;  // 0-30
  trending: number;  // 0-25
  freshness: number; // 0-20
  impact: number;    // 0-15
  visual: number;    // 0-10
}

export interface NewsItem {
  rank: number;
  pillar: string;
  source: string;
  title: string;
  summary: string;
  link: string;
  published: string;
  published_ts: number;
  image_url: string;
  outlet_count: number;
  related_sources: string[];
  trend_matched: boolean;
  top_read_matched: boolean;
  heat_score: number;
  heat_breakdown: HeatBreakdown;
}

export interface EpisodeLine {
  id: string;
  vo: string;
}

export interface EpisodeScene {
  id: string;
  type?: 'intro' | 'outro_card';
  duration?: number;
  start?: number;
  end?: number;
  set?: string;
  shot?: string;
  light?: string;
  guest?: string;
  guest_mood?: string;
  guest_clip?: string;
  gesture?: string;
  mood?: string;
  clip?: string;
  impact?: boolean;
  badge?: string;
  headline?: string;
  bullets?: string[];
  accent?: string;
  art_credit?: string;
  art_prompt?: string;
  callout?: { value: string; label: string; trend: 'up' | 'down' | 'neutral' };
  flow_arrows?: string[];
  map_routes?: Array<[string, string, string, string]>;
  cam?: [number[], number[], number];
  source_item_index?: number;
}

export interface EpisodePayload {
  id: string;
  show_title: string;
  title: string;
  note: string;
  topic: string;
  voice?: string;
  speed?: number;
  fps: number;
  duration: number;
  script: { lines: EpisodeLine[] };
  scenes: EpisodeScene[];
}

export type AppVariables = {
  user: UserRow | null;
};
