import { Hono } from 'hono';
import type {
  AiProviderRow,
  AppEnv,
  AppVariables,
  ChannelRow,
  EpisodePayload,
  NewsItem,
  PillarConfig,
  UserRow,
} from './types';
import {
  clearOAuthStateCookie,
  clearSessionCookieHeader,
  createOAuthStateCookie,
  getCurrentUser,
  isGoogleOAuthReady,
  isSessionSecretCustom,
  logAudit,
  makeSessionCookieHeader,
  readOAuthStateCookie,
  timingSafeEqualStr,
  upsertGoogleUser,
} from './auth';
import { crawlAllActiveChannels, crawlChannelDigest } from './crawler';
import { callProviderChat, generateEpisodeTwoPass, listProviderModels } from './ai';
import { detectAbbreviations, expandAbbreviations, maskSecret } from './glossary';

const app = new Hono<{ Bindings: AppEnv; Variables: AppVariables }>();

function safeSlug(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function safeCode(raw: string): string {
  const s = String(raw || '').trim();
  if (!/^[a-zA-Z0-9._-]{1,64}$/.test(s) || s.includes('..')) {
    throw new Error('Mã số phát sóng không hợp lệ.');
  }
  return s;
}

function isHttpsReq(req: Request): boolean {
  const proto = req.headers.get('x-forwarded-proto');
  if (proto) return proto === 'https';
  return req.url.startsWith('https://');
}

function ictToday(): string {
  return new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
}

function countVoWords(ep: EpisodePayload | null | undefined): number {
  const lines = ep?.script?.lines || [];
  const joined = lines.map((l) => String(l.vo || '')).join(' ').trim();
  return joined ? joined.split(/\s+/).filter(Boolean).length : 0;
}

function serializeChannelPublic(ch: ChannelRow) {
  let pillars: PillarConfig[] = [];
  let sources: Record<string, unknown> = {};
  let promptCfg: Record<string, unknown> = {};
  try { pillars = JSON.parse(ch.pillars_json || '[]'); } catch {}
  try { sources = JSON.parse(ch.source_config_json || '{}'); } catch {}
  try { promptCfg = JSON.parse(ch.prompt_config_json || '{}'); } catch {}
  return {
    id: ch.id,
    slug: ch.slug,
    name: ch.name,
    tagline: ch.tagline || '',
    accent_color: ch.accent_color || '#FF3C64',
    default_voice: ch.default_voice || 'Minh Đức',
    default_speed: Number(ch.default_speed || 1.15),
    pillars,
    source_config: sources,
    prompt_config: promptCfg,
    status: ch.status,
    sort_order: ch.sort_order,
    created_at: ch.created_at,
  };
}

async function getAccessibleChannels(env: AppEnv, user: UserRow): Promise<ChannelRow[]> {
  if (user.global_role === 'admin') {
    const { results } = await env.DB.prepare(
      'SELECT * FROM channels ORDER BY sort_order ASC, created_at ASC',
    ).all<ChannelRow>();
    return results || [];
  }
  const assigned = await env.DB.prepare(
    `SELECT c.* FROM channels c
     INNER JOIN channel_members cm ON cm.channel_id = c.id
     WHERE cm.user_id = ? AND c.status = 'active'
     ORDER BY c.sort_order ASC`,
  )
    .bind(user.id)
    .all<ChannelRow>();
  if (assigned.results && assigned.results.length > 0) return assigned.results;
  const fallback = await env.DB.prepare(
    "SELECT * FROM channels WHERE status = 'active' ORDER BY sort_order ASC",
  ).all<ChannelRow>();
  return fallback.results || [];
}

async function getChannelBySlugIfAllowed(
  env: AppEnv,
  user: UserRow,
  slug: string,
): Promise<ChannelRow | null> {
  const list = await getAccessibleChannels(env, user);
  return list.find((c) => c.slug === slug) || null;
}

// Middleware: attach current user on API & auth calls
app.use('/api/*', async (c, next) => {
  const user = await getCurrentUser(c.req.raw, c.env);
  c.set('user', user);
  await next();
});

// ---------------- PUBLIC & AUTH ----------------

app.get('/api/health', (c) =>
  c.json({
    ok: true,
    app: c.env.APP_NAME || 'Trà Đá Studio',
    time: new Date().toISOString(),
  }),
);

app.get('/api/public/landing', async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT id, slug, name, tagline, accent_color, default_voice, status, sort_order FROM channels WHERE status != 'archived' ORDER BY sort_order ASC",
  ).all<Partial<ChannelRow>>();
  return c.json({
    ok: true,
    appName: c.env.APP_NAME || 'Trà Đá Studio',
    adminEmail: c.env.ADMIN_EMAIL,
    googleOAuthReady: isGoogleOAuthReady(c.env),
    devBypassEnabled: Boolean(c.env.DEV_BYPASS_EMAIL),
    channels: results || [],
  });
});

app.get('/api/me', async (c) => {
  const user = c.get('user');
  if (!user) {
    return c.json({
      ok: true,
      user: null,
      channels: [],
      googleOAuthReady: isGoogleOAuthReady(c.env),
      devBypassEnabled: Boolean(c.env.DEV_BYPASS_EMAIL),
    });
  }
  const channels = user.status === 'active' ? await getAccessibleChannels(c.env, user) : [];
  let pendingUsersCount = 0;
  if (user.status === 'active' && user.global_role === 'admin') {
    const cntRow = await c.env.DB.prepare("SELECT COUNT(*) AS cnt FROM users WHERE status = 'pending'").first<{ cnt: number }>();
    pendingUsersCount = Number(cntRow?.cnt || 0);
  }
  return c.json({
    ok: true,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      avatar_url: user.avatar_url,
      global_role: user.global_role,
      status: user.status,
      request_note: user.request_note || '',
      created_at: user.created_at,
    },
    pendingUsersCount,
    channels: channels.map(serializeChannelPublic),
    googleOAuthReady: isGoogleOAuthReady(c.env),
    devBypassEnabled: Boolean(c.env.DEV_BYPASS_EMAIL),
  });
});

app.post('/api/me/request-note', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ ok: false, error: 'Bạn cần đăng nhập để gửi lời nhắn.' }, 401);
  if (user.status !== 'pending') {
    return c.json({ ok: false, error: 'Chỉ tài khoản đang chờ duyệt mới gửi được lời nhắn.' }, 403);
  }
  const body = (await c.req.json().catch(() => ({}))) as { note?: string };
  const note = String(body.note || '').trim().slice(0, 240);
  await c.env.DB.prepare('UPDATE users SET request_note = ? WHERE id = ?').bind(note, user.id).run();
  await logAudit(c.env, user.email, 'update_request_note', user.email, null, { len: note.length });
  return c.json({ ok: true, request_note: note });
});

app.get('/auth/google/start', (c) => {
  if (!isGoogleOAuthReady(c.env)) {
    return c.redirect('/?auth_error=oauth_not_configured');
  }
  const origin = new URL(c.req.url).origin;
  const redirectUri = `${origin}/auth/google/callback`;
  const state = crypto.randomUUID();
  const params = new URLSearchParams({
    client_id: c.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    prompt: 'select_account',
    state,
  });
  const res = c.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
  res.headers.append('Set-Cookie', createOAuthStateCookie(state, isHttpsReq(c.req.raw)));
  return res;
});

app.get('/auth/google/callback', async (c) => {
  const secure = isHttpsReq(c.req.raw);
  const code = c.req.query('code');
  const state = c.req.query('state') || '';
  const savedState = readOAuthStateCookie(c.req.raw);
  if (!code || !state || !savedState || !(await timingSafeEqualStr(state, savedState))) {
    const r = c.redirect('/?auth_error=invalid_state');
    r.headers.append('Set-Cookie', clearOAuthStateCookie(secure));
    return r;
  }

  const origin = new URL(c.req.url).origin;
  const redirectUri = `${origin}/auth/google/callback`;
  const tokResp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: c.env.GOOGLE_CLIENT_ID!,
      client_secret: c.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });
  if (!tokResp.ok) {
    const r = c.redirect('/?auth_error=token_exchange_failed');
    r.headers.append('Set-Cookie', clearOAuthStateCookie(secure));
    return r;
  }
  const tok = (await tokResp.json()) as { access_token?: string };
  if (!tok.access_token) {
    return c.redirect('/?auth_error=missing_token');
  }

  const infoResp = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: `Bearer ${tok.access_token}` },
  });
  if (!infoResp.ok) return c.redirect('/?auth_error=userinfo_failed');
  const profile = (await infoResp.json()) as {
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
  };
  if (!profile.email || profile.email_verified === false) {
    return c.redirect('/?auth_error=email_unverified');
  }

  const user = await upsertGoogleUser(c.env, {
    email: profile.email,
    name: profile.name || profile.email.split('@')[0],
    picture: profile.picture || '',
  });
  await logAudit(c.env, user.email, 'login_google', user.status);

  const sessionHeader = await makeSessionCookieHeader(user, c.env, secure);
  const dest = user.status === 'active' ? '/app' : '/pending';
  const resp = c.redirect(dest);
  resp.headers.append('Set-Cookie', clearOAuthStateCookie(secure));
  resp.headers.append('Set-Cookie', sessionHeader);
  return resp;
});

app.post('/auth/logout', (c) => {
  const resp = c.json({ ok: true });
  resp.headers.append('Set-Cookie', clearSessionCookieHeader(isHttpsReq(c.req.raw)));
  return resp;
});

// Local development login ONLY when DEV_BYPASS_EMAIL is explicitly set in .dev.vars
app.post('/auth/dev-login', async (c) => {
  if (!c.env.DEV_BYPASS_EMAIL) {
    return c.json({ ok: false, error: 'Chế độ đăng nhập nhanh chỉ bật khi chạy thử trên máy.' }, 403);
  }
  const body = (await c.req.json().catch(() => ({}))) as { email?: string };
  const email = (body.email || c.env.DEV_BYPASS_EMAIL).trim().toLowerCase();
  const user = await upsertGoogleUser(c.env, {
    email,
    name: email === c.env.ADMIN_EMAIL.toLowerCase() ? 'Trung Châu' : email.split('@')[0],
    picture: '',
  });
  const cookie = await makeSessionCookieHeader(user, c.env, isHttpsReq(c.req.raw));
  const resp = c.json({ ok: true, user });
  resp.headers.append('Set-Cookie', cookie);
  return resp;
});

// ---------------- AUTH GUARD HELPERS ----------------

function requireActiveUser(user: UserRow | null): { ok: true; user: UserRow } | { ok: false; status: 401 | 403; error: string } {
  if (!user) return { ok: false, status: 401, error: 'Bạn cần đăng nhập để tiếp tục.' };
  if (user.status === 'disabled') return { ok: false, status: 403, error: 'Tài khoản này chưa được cấp quyền hoặc đã bị tạm khoá.' };
  if (user.status !== 'active') return { ok: false, status: 403, error: 'Tài khoản của bạn đang chờ quản trị viên phê duyệt.' };
  return { ok: true, user };
}

function requireAdmin(user: UserRow | null): { ok: true; user: UserRow } | { ok: false; status: 401 | 403; error: string } {
  const base = requireActiveUser(user);
  if (!base.ok) return base;
  if (base.user.global_role !== 'admin') return { ok: false, status: 403, error: 'Chỉ quản trị viên mới truy cập được mục này.' };
  return base;
}

// ---------------- WORKSPACE / MULTI-CHANNEL ----------------

app.get('/api/channels', async (c) => {
  const gate = requireActiveUser(c.get('user'));
  if (!gate.ok) return c.json({ ok: false, error: gate.error }, gate.status);
  const channels = await getAccessibleChannels(c.env, gate.user);
  return c.json({ ok: true, channels: channels.map(serializeChannelPublic) });
});

app.get('/api/ai/providers', async (c) => {
  const gate = requireActiveUser(c.get('user'));
  if (!gate.ok) return c.json({ ok: false, error: gate.error }, gate.status);
  const { results } = await c.env.DB.prepare(
    'SELECT id, name, provider_type, base_url, default_model, purpose, is_enabled, priority, api_key FROM ai_providers WHERE is_enabled = 1 ORDER BY priority ASC',
  ).all<AiProviderRow>();
  const list = (results || []).map((p) => {
    const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)/i.test(p.base_url || '');
    const ready =
      p.provider_type === 'workers_ai'
        ? true
        : p.provider_type === 'gemini'
          ? Boolean(p.api_key)
          : Boolean(p.base_url && !isLocal && (p.api_key || p.id === '9router'));
    return {
      id: p.id,
      name: p.name,
      provider_type: p.provider_type,
      default_model: p.default_model,
      purpose: p.purpose,
      priority: p.priority,
      ready,
      is_local: isLocal,
    };
  });
  return c.json({ ok: true, providers: list });
});

app.post('/api/channels/:slug/collect', async (c) => {
  const gate = requireActiveUser(c.get('user'));
  if (!gate.ok) return c.json({ ok: false, error: gate.error }, gate.status);
  const ch = await getChannelBySlugIfAllowed(c.env, gate.user, c.req.param('slug'));
  if (!ch) return c.json({ ok: false, error: 'Không tìm thấy mảng nội dung này.' }, 404);
  const body = (await c.req.json().catch(() => ({}))) as { date?: string; limit?: number };
  const dateStr = body.date ? safeCode(body.date) : ictToday();
  const limit = Math.max(10, Math.min(40, Number(body.limit || 25)));
  const digest = await crawlChannelDigest(c.env, ch, dateStr, limit);
  await logAudit(c.env, gate.user.email, 'collect_news', `${ch.slug}:${dateStr}`, ch.id, { count: digest.count, scoredBy: digest.scored_by });
  return c.json({ ok: true, digest });
});

app.get('/api/channels/:slug/digest/:date', async (c) => {
  const gate = requireActiveUser(c.get('user'));
  if (!gate.ok) return c.json({ ok: false, error: gate.error }, gate.status);
  const ch = await getChannelBySlugIfAllowed(c.env, gate.user, c.req.param('slug'));
  if (!ch) return c.json({ ok: false, error: 'Không tìm thấy mảng nội dung.' }, 404);
  const dateStr = safeCode(c.req.param('date'));

  const row = await c.env.DB.prepare(
    'SELECT digest_date, items_json, sources_ok_json, collected_at FROM digests WHERE channel_id = ? AND digest_date = ?',
  )
    .bind(ch.id, dateStr)
    .first<{ digest_date: string; items_json: string; sources_ok_json: string; collected_at: string }>();

  const usedRows = await c.env.DB.prepare(
    'SELECT used_urls_json FROM episodes WHERE channel_id = ?',
  )
    .bind(ch.id)
    .all<{ used_urls_json: string }>();
  const usedUrls = new Set<string>();
  for (const r of usedRows.results || []) {
    try {
      const arr = JSON.parse(r.used_urls_json || '[]') as string[];
      for (const u of arr) usedUrls.add(u);
    } catch {}
  }

  const datesRes = await c.env.DB.prepare(
    'SELECT digest_date FROM digests WHERE channel_id = ? ORDER BY digest_date DESC LIMIT 30',
  )
    .bind(ch.id)
    .all<{ digest_date: string }>();

  if (!row) {
    return c.json({
      ok: true,
      digest: null,
      availableDates: (datesRes.results || []).map((d) => d.digest_date),
      usedUrls: [...usedUrls],
    });
  }

  return c.json({
    ok: true,
    digest: {
      digest_date: row.digest_date,
      collected_at: row.collected_at,
      sources_ok: JSON.parse(row.sources_ok_json || '[]'),
      items: JSON.parse(row.items_json || '[]'),
    },
    availableDates: (datesRes.results || []).map((d) => d.digest_date),
    usedUrls: [...usedUrls],
  });
});

app.get('/api/channels/:slug/episodes', async (c) => {
  const gate = requireActiveUser(c.get('user'));
  if (!gate.ok) return c.json({ ok: false, error: gate.error }, gate.status);
  const ch = await getChannelBySlugIfAllowed(c.env, gate.user, c.req.param('slug'));
  if (!ch) return c.json({ ok: false, error: 'Không tìm thấy mảng nội dung.' }, 404);
  const { results } = await c.env.DB.prepare(
    'SELECT id, episode_code, title, status, word_count, updated_by, updated_at FROM episodes WHERE channel_id = ? ORDER BY episode_code DESC LIMIT 50',
  )
    .bind(ch.id)
    .all();
  return c.json({ ok: true, episodes: results || [] });
});

app.get('/api/channels/:slug/episodes/:code', async (c) => {
  const gate = requireActiveUser(c.get('user'));
  if (!gate.ok) return c.json({ ok: false, error: gate.error }, gate.status);
  const ch = await getChannelBySlugIfAllowed(c.env, gate.user, c.req.param('slug'));
  if (!ch) return c.json({ ok: false, error: 'Không tìm thấy mảng nội dung.' }, 404);
  const code = safeCode(c.req.param('code'));
  const row = await c.env.DB.prepare(
    'SELECT id, episode_code, title, status, payload_json, word_count, updated_by, updated_at FROM episodes WHERE channel_id = ? AND episode_code = ?',
  )
    .bind(ch.id, code)
    .first<{ id: string; episode_code: string; title: string; status: string; payload_json: string; word_count: number; updated_by: string; updated_at: string }>();
  if (!row) return c.json({ ok: false, error: 'Không tìm thấy số phát sóng.' }, 404);
  const payload = JSON.parse(row.payload_json) as EpisodePayload;
  const abbrs: string[] = [];
  for (const ln of payload.script?.lines || []) {
    for (const a of detectAbbreviations(ln.vo)) if (!abbrs.includes(a)) abbrs.push(a);
  }
  return c.json({
    ok: true,
    meta: { id: row.id, episode_code: row.episode_code, title: row.title, status: row.status, word_count: row.word_count, updated_by: row.updated_by, updated_at: row.updated_at },
    episode: payload,
    abbreviationsFound: abbrs,
  });
});

app.put('/api/channels/:slug/episodes/:code', async (c) => {
  const gate = requireActiveUser(c.get('user'));
  if (!gate.ok) return c.json({ ok: false, error: gate.error }, gate.status);
  if (gate.user.global_role === 'viewer') return c.json({ ok: false, error: 'Tài khoản chỉ có quyền xem.' }, 403);
  const ch = await getChannelBySlugIfAllowed(c.env, gate.user, c.req.param('slug'));
  if (!ch) return c.json({ ok: false, error: 'Không tìm thấy mảng nội dung.' }, 404);
  const code = safeCode(c.req.param('code'));
  const body = (await c.req.json()) as { episode: EpisodePayload; status?: string };
  const ep = body.episode;
  if (!ep || !ep.script || !Array.isArray(ep.script.lines) || !Array.isArray(ep.scenes)) {
    return c.json({ ok: false, error: 'Dữ liệu kịch bản thiếu lines hoặc scenes.' }, 400);
  }
  const words = countVoWords(ep);
  const now = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE episodes SET title = ?, payload_json = ?, word_count = ?, status = COALESCE(?, status), updated_by = ?, updated_at = ?
     WHERE channel_id = ? AND episode_code = ?`,
  )
    .bind(ep.title || code, JSON.stringify(ep), words, body.status || null, gate.user.email, now, ch.id, code)
    .run();
  await logAudit(c.env, gate.user.email, 'save_episode', `${ch.slug}:${code}`, ch.id, { words });
  return c.json({ ok: true, word_count: words, updated_at: now });
});

app.post('/api/channels/:slug/episodes/create-blank', async (c) => {
  const gate = requireActiveUser(c.get('user'));
  if (!gate.ok) return c.json({ ok: false, error: gate.error }, gate.status);
  if (gate.user.global_role === 'viewer') return c.json({ ok: false, error: 'Tài khoản chỉ có quyền xem.' }, 403);
  const ch = await getChannelBySlugIfAllowed(c.env, gate.user, c.req.param('slug'));
  if (!ch) return c.json({ ok: false, error: 'Không tìm thấy mảng nội dung.' }, 404);
  const body = (await c.req.json().catch(() => ({}))) as { episode_code?: string; title?: string };
  const code = safeCode(body.episode_code || ictToday());
  const title = String(body.title || `${ch.name} ${code}`).trim();
  const ep: EpisodePayload = {
    id: code,
    show_title: ch.name.toUpperCase(),
    title,
    note: `Số phát sóng ${code}. Kiểm tra lại số liệu trước khi đăng.`,
    topic: 'general',
    voice: ch.default_voice,
    speed: Number(ch.default_speed || 1.15),
    fps: 30,
    duration: 30,
    script: {
      lines: [
        { id: 'hook', vo: 'Mở đầu ba giây giữ chân người xem bằng câu hỏi hoặc con số nổi bật nhất.' },
        { id: 'noi_dung_1', vo: 'Trình bày nội dung chính đầy đủ tiếng Việt, không viết tắt.' },
        { id: 'outro', vo: 'Bạn nghĩ sao về câu chuyện hôm nay? Bình luận bên dưới nhé.' },
      ],
    },
    scenes: [
      { id: 'intro', type: 'intro', duration: 2.2, set: 'cafe', shot: 'wide_set', light: 'morning', mood: 'grin', badge: ch.name.toUpperCase(), headline: title.toUpperCase().slice(0, 48), bullets: ['Bản tin mới'], accent: ch.accent_color },
      { id: 'hook', start: 0, end: 8, set: 'cafe', shot: 'low_angle', light: 'morning', guest: 'neighbor', mood: 'smug', gesture: 'open_hands', badge: 'MỞ ĐẦU', headline: title.toUpperCase().slice(0, 52), bullets: ['Điểm nhấn chính'], accent: ch.accent_color },
      { id: 'noi_dung_1', start: 8, end: 22, set: 'trading_floor', shot: 'medium', light: 'studio_blue', mood: 'talk', gesture: 'point_board', badge: 'NỘI DUNG CHÍNH', headline: 'TIÊU ĐỀ MỤC 1', bullets: ['Số liệu chính', 'Tác động thực tế'], accent: '#38BDF8' },
      { id: 'outro', start: 22, end: 30, set: 'cafe', shot: 'medium', light: 'morning', guest: 'neighbor', mood: 'grin', gesture: 'open_hands', badge: 'BÌNH LUẬN', headline: 'BẠN NGHĨ SAO?', bullets: ['Chia sẻ góc nhìn bên dưới'], accent: ch.accent_color },
      { id: 'outro_card', type: 'outro_card', duration: 2.8, set: 'cafe', shot: 'wide_set', light: 'morning', mood: 'grin', badge: ch.name.toUpperCase(), headline: 'HẸN GẶP LẠI', bullets: ['Theo dõi kênh để nghe mỗi ngày'], accent: ch.accent_color },
    ],
  };
  const now = new Date().toISOString();
  const id = `ep_${crypto.randomUUID().slice(0, 10)}`;
  await c.env.DB.prepare(
    `INSERT INTO episodes (id, channel_id, episode_code, title, status, payload_json, word_count, used_urls_json, updated_by, updated_at)
     VALUES (?, ?, ?, ?, 'draft', ?, ?, '[]', ?, ?)`,
  )
    .bind(id, ch.id, code, title, JSON.stringify(ep), countVoWords(ep), gate.user.email, now)
    .run();
  return c.json({ ok: true, id, episode_code: code, episode: ep });
});

app.post('/api/channels/:slug/episodes/generate', async (c) => {
  const gate = requireActiveUser(c.get('user'));
  if (!gate.ok) return c.json({ ok: false, error: gate.error }, gate.status);
  if (gate.user.global_role === 'viewer') return c.json({ ok: false, error: 'Tài khoản chỉ có quyền xem.' }, 403);
  const ch = await getChannelBySlugIfAllowed(c.env, gate.user, c.req.param('slug'));
  if (!ch) return c.json({ ok: false, error: 'Không tìm thấy mảng nội dung.' }, 404);

  const body = (await c.req.json()) as {
    date?: string;
    items: NewsItem[];
    voice?: string;
    speed?: number;
    extraNotes?: string;
    providerId?: string;
    model?: string;
  };
  if (!Array.isArray(body.items) || !body.items.length) {
    return c.json({ ok: false, error: 'Chọn ít nhất 1 tin trước khi viết kịch bản.' }, 400);
  }
  const dateStr = safeCode(body.date || ictToday());
  const result = await generateEpisodeTwoPass({
    env: c.env,
    channel: ch,
    items: body.items,
    date: dateStr,
    voice: body.voice || ch.default_voice,
    speed: Number(body.speed || ch.default_speed || 1.15),
    extraNotes: String(body.extraNotes || '').trim(),
    providerId: body.providerId,
    model: body.model,
  });

  const usedUrls = body.items.map((it) => it.link).filter(Boolean);
  const words = countVoWords(result.episode);
  const now = new Date().toISOString();
  const existing = await c.env.DB.prepare(
    'SELECT id FROM episodes WHERE channel_id = ? AND episode_code = ?',
  )
    .bind(ch.id, dateStr)
    .first<{ id: string }>();
  const epId = existing?.id || `ep_${crypto.randomUUID().slice(0, 10)}`;
  if (existing) {
    await c.env.DB.prepare(
      'UPDATE episodes SET title = ?, payload_json = ?, word_count = ?, used_urls_json = ?, updated_by = ?, updated_at = ? WHERE id = ?',
    )
      .bind(result.episode.title, JSON.stringify(result.episode), words, JSON.stringify(usedUrls), gate.user.email, now, epId)
      .run();
  } else {
    await c.env.DB.prepare(
      `INSERT INTO episodes (id, channel_id, episode_code, title, status, payload_json, word_count, used_urls_json, updated_by, updated_at)
       VALUES (?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?)`,
    )
      .bind(epId, ch.id, dateStr, result.episode.title, JSON.stringify(result.episode), words, JSON.stringify(usedUrls), gate.user.email, now)
      .run();
  }
  await logAudit(c.env, gate.user.email, 'generate_script_2pass', `${ch.slug}:${dateStr}`, ch.id, {
    provider: result.providerUsed,
    model: result.modelUsed,
    words,
  });
  return c.json({ ok: true, id: epId, episode_code: dateStr, ...result });
});

app.post('/api/channels/:slug/episodes/:code/expand-vo', async (c) => {
  const gate = requireActiveUser(c.get('user'));
  if (!gate.ok) return c.json({ ok: false, error: gate.error }, gate.status);
  const ch = await getChannelBySlugIfAllowed(c.env, gate.user, c.req.param('slug'));
  if (!ch) return c.json({ ok: false, error: 'Không tìm thấy mảng nội dung.' }, 404);
  const code = safeCode(c.req.param('code'));
  const row = await c.env.DB.prepare('SELECT id, payload_json FROM episodes WHERE channel_id = ? AND episode_code = ?')
    .bind(ch.id, code)
    .first<{ id: string; payload_json: string }>();
  if (!row) return c.json({ ok: false, error: 'Không tìm thấy số phát sóng.' }, 404);
  const ep = JSON.parse(row.payload_json) as EpisodePayload;
  let changed = 0;
  for (const ln of ep.script?.lines || []) {
    const after = expandAbbreviations(ln.vo);
    if (after !== ln.vo) { ln.vo = after; changed += 1; }
  }
  const now = new Date().toISOString();
  await c.env.DB.prepare('UPDATE episodes SET payload_json = ?, word_count = ?, updated_by = ?, updated_at = ? WHERE id = ?')
    .bind(JSON.stringify(ep), countVoWords(ep), gate.user.email, now, row.id)
    .run();
  return c.json({ ok: true, changed, episode: ep });
});

// ---------------- JOBS & RENDER DISPATCH ----------------

app.get('/api/channels/:slug/jobs', async (c) => {
  const gate = requireActiveUser(c.get('user'));
  if (!gate.ok) return c.json({ ok: false, error: gate.error }, gate.status);
  const ch = await getChannelBySlugIfAllowed(c.env, gate.user, c.req.param('slug'));
  if (!ch) return c.json({ ok: false, error: 'Không tìm thấy mảng nội dung.' }, 404);
  const { results } = await c.env.DB.prepare(
    'SELECT * FROM jobs WHERE channel_id = ? ORDER BY created_at DESC LIMIT 20',
  )
    .bind(ch.id)
    .all();
  return c.json({ ok: true, jobs: results || [] });
});

app.post('/api/channels/:slug/jobs', async (c) => {
  const gate = requireActiveUser(c.get('user'));
  if (!gate.ok) return c.json({ ok: false, error: gate.error }, gate.status);
  if (gate.user.global_role === 'viewer') return c.json({ ok: false, error: 'Tài khoản chỉ có quyền xem.' }, 403);
  const ch = await getChannelBySlugIfAllowed(c.env, gate.user, c.req.param('slug'));
  if (!ch) return c.json({ ok: false, error: 'Không tìm thấy mảng nội dung.' }, 404);

  const body = (await c.req.json()) as {
    episode_code: string;
    runner_mode?: 'github_actions' | 'mac_worker';
    gpu?: string;
    voice?: string;
    speed?: number;
    upload_youtube?: boolean;
    upload_tiktok?: boolean;
  };
  const code = safeCode(body.episode_code);
  const ep = await c.env.DB.prepare('SELECT id FROM episodes WHERE channel_id = ? AND episode_code = ?')
    .bind(ch.id, code)
    .first<{ id: string }>();
  if (!ep) return c.json({ ok: false, error: 'Không tìm thấy số phát sóng.' }, 404);

  const runnerMode = body.runner_mode === 'mac_worker' ? 'mac_worker' : 'github_actions';
  const jobId = `job_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  const options = {
    gpu: ['L4', 'T4', 'A100'].includes(body.gpu || '') ? body.gpu : 'L4',
    voice: body.voice || ch.default_voice,
    speed: Number(body.speed || ch.default_speed || 1.15),
    upload_youtube: Boolean(body.upload_youtube),
    upload_tiktok: Boolean(body.upload_tiktok),
    episode_code: code,
    channel_slug: ch.slug,
  };
  const steps = [
    { id: 'queue', label: 'Xếp hàng yêu cầu', status: 'done', detail: runnerMode === 'github_actions' ? 'GitHub Actions' : 'Mac Worker' },
    { id: 'colab_render', label: 'Dựng GPU Colab', status: 'pending', detail: '' },
    { id: 'upload_video', label: 'Lưu video', status: 'pending', detail: '' },
    { id: 'social_publish', label: 'Đăng kênh', status: 'pending', detail: '' },
  ];

  await c.env.DB.prepare(
    `INSERT INTO jobs (id, channel_id, episode_id, requested_by, runner_mode, status, options_json, steps_json, logs_text, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'queued', ?, ?, ?, ?, ?)`,
  )
    .bind(jobId, ch.id, ep.id, gate.user.email, runnerMode, JSON.stringify(options), JSON.stringify(steps), `[${now}] Đã tạo yêu cầu dựng ${code} (${runnerMode}).\n`, now, now)
    .run();

  let dispatched = false;
  let dispatchMsg = 'Đã xếp hàng đợi Mac Worker nhận việc.';
  if (runnerMode === 'github_actions') {
    if (c.env.GITHUB_TOKEN && c.env.GITHUB_REPO) {
      const origin = new URL(c.req.url).origin;
      const ghResp = await fetch(
        `https://api.github.com/repos/${c.env.GITHUB_REPO}/actions/workflows/colab-render.yml/dispatches`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${c.env.GITHUB_TOKEN}`,
            Accept: 'application/vnd.github+json',
            'User-Agent': 'trada-studio-worker',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            ref: 'main',
            inputs: {
              job_id: jobId,
              channel_slug: ch.slug,
              episode_code: code,
              callback_url: `${origin}/api/worker/jobs/${jobId}/update`,
              gpu: options.gpu,
              voice: options.voice,
              speed: String(options.speed),
            },
          }),
        },
      );
      if (ghResp.ok || ghResp.status === 204) {
        dispatched = true;
        dispatchMsg = 'Đã gửi lệnh chạy sang GitHub Actions (colab-render.yml).';
      } else {
        dispatchMsg = `Đã xếp hàng nhưng GitHub Actions trả HTTP ${ghResp.status}. Kiểm tra GITHUB_TOKEN và file workflow.`;
      }
    } else {
      dispatchMsg = 'Đã xếp hàng. Để kích hoạt tự động GitHub Actions, cần thêm secret GITHUB_TOKEN trên Cloudflare.';
    }
  }
  await logAudit(c.env, gate.user.email, 'create_render_job', jobId, ch.id, { runnerMode, dispatched });
  return c.json({ ok: true, job_id: jobId, dispatched, message: dispatchMsg });
});

// ---------------- ADMIN CONSOLE ----------------

app.get('/api/admin/overview', async (c) => {
  const gate = requireAdmin(c.get('user'));
  if (!gate.ok) return c.json({ ok: false, error: gate.error }, gate.status);

  const [usersRes, channelsRes, providersRes, jobsRes, logsRes, settingsRes, membersRes] = await Promise.all([
    c.env.DB.prepare(
      "SELECT id, email, name, avatar_url, global_role, status, request_note, created_at, last_login_at FROM users ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'active' THEN 1 ELSE 2 END, created_at DESC",
    ).all<UserRow>(),
    c.env.DB.prepare('SELECT * FROM channels ORDER BY sort_order ASC, created_at ASC').all<ChannelRow>(),
    c.env.DB.prepare('SELECT * FROM ai_providers ORDER BY priority ASC').all<AiProviderRow>(),
    c.env.DB.prepare('SELECT id, channel_id, requested_by, runner_mode, status, created_at, updated_at, error_message FROM jobs ORDER BY created_at DESC LIMIT 20').all(),
    c.env.DB.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 40').all(),
    c.env.DB.prepare('SELECT key, value_json FROM settings').all<{ key: string; value_json: string }>(),
    c.env.DB.prepare('SELECT channel_id, user_id, role FROM channel_members').all<{ channel_id: string; user_id: string; role: string }>(),
  ]);

  const settingsMap: Record<string, unknown> = {};
  for (const s of settingsRes.results || []) {
    try { settingsMap[s.key] = JSON.parse(s.value_json); } catch { settingsMap[s.key] = s.value_json; }
  }

  return c.json({
    ok: true,
    users: usersRes.results || [],
    channelMembers: membersRes.results || [],
    channels: (channelsRes.results || []).map(serializeChannelPublic),
    aiProviders: (providersRes.results || []).map((p) => ({
      id: p.id,
      name: p.name,
      provider_type: p.provider_type,
      base_url: p.base_url,
      default_model: p.default_model,
      purpose: p.purpose,
      is_enabled: Boolean(p.is_enabled),
      priority: p.priority,
      has_key: Boolean(p.api_key),
      api_key_masked: maskSecret(p.api_key),
      updated_at: p.updated_at,
    })),
    jobs: jobsRes.results || [],
    auditLogs: logsRes.results || [],
    settings: settingsMap,
    integrations: {
      googleOAuthReady: isGoogleOAuthReady(c.env),
      sessionSecretCustom: isSessionSecretCustom(c.env),
      githubTokenReady: Boolean(c.env.GITHUB_TOKEN),
      workerSecretReady: Boolean(c.env.WORKER_SHARED_SECRET),
      githubRepo: c.env.GITHUB_REPO,
      googleRedirectUri: `${new URL(c.req.url).origin}/auth/google/callback`,
    },
  });
});

app.post('/api/admin/users/invite', async (c) => {
  const gate = requireAdmin(c.get('user'));
  if (!gate.ok) return c.json({ ok: false, error: gate.error }, gate.status);
  const body = (await c.req.json()) as { email: string; name?: string; global_role?: string };
  const email = String(body.email || '').trim().toLowerCase();
  if (!email.includes('@')) return c.json({ ok: false, error: 'Email không hợp lệ.' }, 400);
  const role = ['admin', 'editor', 'viewer'].includes(body.global_role || '') ? body.global_role! : 'editor';
  const id = `usr_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO users (id, email, name, avatar_url, global_role, status, created_at)
     VALUES (?, ?, ?, '', ?, 'active', ?)
     ON CONFLICT(email) DO UPDATE SET global_role = excluded.global_role, status = 'active'`,
  )
    .bind(id, email, body.name || email.split('@')[0], role, now)
    .run();
  await logAudit(c.env, gate.user.email, 'invite_user', email, null, { role });
  return c.json({ ok: true });
});

app.patch('/api/admin/users/:id', async (c) => {
  const gate = requireAdmin(c.get('user'));
  if (!gate.ok) return c.json({ ok: false, error: gate.error }, gate.status);
  const targetId = c.req.param('id');
  const target = await c.env.DB.prepare('SELECT id, email, global_role, status FROM users WHERE id = ?')
    .bind(targetId)
    .first<{ id: string; email: string; global_role: string; status: string }>();
  if (!target) return c.json({ ok: false, error: 'Không tìm thấy thành viên.' }, 404);

  const body = (await c.req.json()) as { status?: string; global_role?: string; channel_ids?: string[] };
  if (body.status && !['active', 'pending', 'disabled'].includes(body.status)) {
    return c.json({ ok: false, error: 'Trạng thái không hợp lệ.' }, 400);
  }
  if (body.global_role && !['admin', 'editor', 'viewer'].includes(body.global_role)) {
    return c.json({ ok: false, error: 'Vai trò không hợp lệ.' }, 400);
  }

  const isPrimaryAdmin = target.email.toLowerCase() === c.env.ADMIN_EMAIL.toLowerCase();
  if (isPrimaryAdmin && (body.status === 'disabled' || body.status === 'pending' || (body.global_role && body.global_role !== 'admin'))) {
    return c.json({ ok: false, error: 'Không thể khoá hoặc hạ quyền quản trị viên gốc.' }, 400);
  }

  await c.env.DB.prepare(
    'UPDATE users SET status = COALESCE(?, status), global_role = COALESCE(?, global_role) WHERE id = ?',
  )
    .bind(body.status || null, body.global_role || null, targetId)
    .run();

  if (Array.isArray(body.channel_ids)) {
    await c.env.DB.prepare('DELETE FROM channel_members WHERE user_id = ?').bind(targetId).run();
    for (const cid of body.channel_ids) {
      await c.env.DB.prepare('INSERT OR IGNORE INTO channel_members (channel_id, user_id, role) VALUES (?, ?, ?)')
        .bind(cid, targetId, 'editor')
        .run();
    }
  }
  await logAudit(c.env, gate.user.email, 'update_user', target.email, null, body as Record<string, unknown>);
  return c.json({ ok: true });
});

app.delete('/api/admin/users/:id', async (c) => {
  const gate = requireAdmin(c.get('user'));
  if (!gate.ok) return c.json({ ok: false, error: gate.error }, gate.status);
  const targetId = c.req.param('id');
  const target = await c.env.DB.prepare('SELECT id, email FROM users WHERE id = ?')
    .bind(targetId)
    .first<{ id: string; email: string }>();
  if (!target) return c.json({ ok: false, error: 'Không tìm thấy thành viên.' }, 404);
  if (target.id === gate.user.id || target.email.toLowerCase() === c.env.ADMIN_EMAIL.toLowerCase()) {
    return c.json({ ok: false, error: 'Không thể xoá quản trị viên gốc hoặc chính bạn.' }, 400);
  }
  await c.env.DB.prepare('DELETE FROM users WHERE id = ?').bind(targetId).run();
  await logAudit(c.env, gate.user.email, 'delete_user', target.email);
  return c.json({ ok: true });
});

app.post('/api/admin/channels', async (c) => {
  const gate = requireAdmin(c.get('user'));
  if (!gate.ok) return c.json({ ok: false, error: gate.error }, gate.status);
  const body = (await c.req.json()) as {
    name: string;
    slug?: string;
    tagline?: string;
    accent_color?: string;
    default_voice?: string;
    default_speed?: number;
    status?: string;
    source_type?: 'rss' | 'manual';
  };
  const name = String(body.name || '').trim();
  if (!name) return c.json({ ok: false, error: 'Nhập tên mảng nội dung.' }, 400);
  const slug = safeSlug(body.slug || name);
  if (!slug) return c.json({ ok: false, error: 'Slug không hợp lệ.' }, 400);
  const id = `ch_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  const pillars = [{ key: 'tong_hop', label: 'Tổng hợp', color: body.accent_color || '#38BDF8', preset_set: 'cafe', keywords: [] }];
  const sourceCfg = { type: body.source_type === 'rss' ? 'rss' : 'manual', feeds: [], impact_keywords: [] };
  const promptCfg = {
    persona: `Người dẫn chuyện kênh ${name}.`,
    word_target: '400-550 từ tiếng Việt',
    rules: ['Mở đầu 3 giây hấp dẫn.', 'Không dùng từ viết tắt trong lời đọc (vo).'],
    disclaimer: '',
    outro_cta: 'Bình luận góc nhìn của bạn bên dưới nhé!',
  };
  await c.env.DB.prepare(
    `INSERT INTO channels (id, slug, name, tagline, accent_color, default_voice, default_speed, source_config_json, pillars_json, prompt_config_json, status, sort_order, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 10, ?)`,
  )
    .bind(
      id,
      slug,
      name,
      body.tagline || '',
      body.accent_color || '#38BDF8',
      body.default_voice || 'Minh Đức',
      Number(body.default_speed || 1.15),
      JSON.stringify(sourceCfg),
      JSON.stringify(pillars),
      JSON.stringify(promptCfg),
      ['active', 'draft', 'archived'].includes(body.status || '') ? body.status! : 'draft',
      now,
    )
    .run();
  await logAudit(c.env, gate.user.email, 'create_channel', slug, id);
  return c.json({ ok: true, id, slug });
});

app.patch('/api/admin/channels/:id', async (c) => {
  const gate = requireAdmin(c.get('user'));
  if (!gate.ok) return c.json({ ok: false, error: gate.error }, gate.status);
  const cid = c.req.param('id');
  const body = (await c.req.json()) as {
    name?: string;
    tagline?: string;
    accent_color?: string;
    default_voice?: string;
    default_speed?: number;
    status?: string;
    source_config?: unknown;
    pillars?: unknown;
    prompt_config?: unknown;
  };
  await c.env.DB.prepare(
    `UPDATE channels SET
       name = COALESCE(?, name),
       tagline = COALESCE(?, tagline),
       accent_color = COALESCE(?, accent_color),
       default_voice = COALESCE(?, default_voice),
       default_speed = COALESCE(?, default_speed),
       status = COALESCE(?, status),
       source_config_json = COALESCE(?, source_config_json),
       pillars_json = COALESCE(?, pillars_json),
       prompt_config_json = COALESCE(?, prompt_config_json)
     WHERE id = ?`,
  )
    .bind(
      body.name ?? null,
      body.tagline ?? null,
      body.accent_color ?? null,
      body.default_voice ?? null,
      body.default_speed ?? null,
      body.status ?? null,
      body.source_config ? JSON.stringify(body.source_config) : null,
      body.pillars ? JSON.stringify(body.pillars) : null,
      body.prompt_config ? JSON.stringify(body.prompt_config) : null,
      cid,
    )
    .run();
  await logAudit(c.env, gate.user.email, 'update_channel', cid, cid);
  return c.json({ ok: true });
});

app.post('/api/admin/ai-providers', async (c) => {
  const gate = requireAdmin(c.get('user'));
  if (!gate.ok) return c.json({ ok: false, error: gate.error }, gate.status);
  const body = (await c.req.json()) as Partial<AiProviderRow>;
  const id = safeSlug(body.id || body.name || `ai-${Date.now()}`);
  const now = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO ai_providers (id, name, provider_type, base_url, api_key, default_model, purpose, is_enabled, priority, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      body.name || id,
      body.provider_type || 'openai_compatible',
      body.base_url || '',
      body.api_key || '',
      body.default_model || 'auto',
      body.purpose || 'both',
      body.is_enabled === 0 ? 0 : 1,
      Number(body.priority || 30),
      now,
    )
    .run();
  await logAudit(c.env, gate.user.email, 'create_ai_provider', id);
  return c.json({ ok: true, id });
});

app.patch('/api/admin/ai-providers/:id', async (c) => {
  const gate = requireAdmin(c.get('user'));
  if (!gate.ok) return c.json({ ok: false, error: gate.error }, gate.status);
  const pid = c.req.param('id');
  const cur = await c.env.DB.prepare('SELECT * FROM ai_providers WHERE id = ?').bind(pid).first<AiProviderRow>();
  if (!cur) return c.json({ ok: false, error: 'Không tìm thấy nhà cung cấp AI.' }, 404);
  const body = (await c.req.json()) as {
    name?: string;
    base_url?: string;
    api_key?: string;
    clear_key?: boolean;
    default_model?: string;
    purpose?: string;
    is_enabled?: boolean;
    priority?: number;
  };
  const nextKey = body.clear_key ? '' : (typeof body.api_key === 'string' && body.api_key.trim() ? body.api_key.trim() : cur.api_key);
  await c.env.DB.prepare(
    `UPDATE ai_providers SET
       name = ?, base_url = ?, api_key = ?, default_model = ?, purpose = ?, is_enabled = ?, priority = ?, updated_at = ?
     WHERE id = ?`,
  )
    .bind(
      body.name ?? cur.name,
      body.base_url !== undefined ? body.base_url.trim() : cur.base_url,
      nextKey,
      body.default_model !== undefined ? body.default_model.trim() : cur.default_model,
      body.purpose && ['script', 'scoring', 'both'].includes(body.purpose) ? body.purpose : cur.purpose,
      body.is_enabled === undefined ? cur.is_enabled : body.is_enabled ? 1 : 0,
      body.priority === undefined ? cur.priority : Number(body.priority),
      new Date().toISOString(),
      pid,
    )
    .run();
  await logAudit(c.env, gate.user.email, 'update_ai_provider', pid);
  return c.json({ ok: true });
});

app.post('/api/admin/ai-providers/:id/models', async (c) => {
  const gate = requireAdmin(c.get('user'));
  if (!gate.ok) return c.json({ ok: false, error: gate.error }, gate.status);
  const pid = c.req.param('id');
  const p = await c.env.DB.prepare('SELECT * FROM ai_providers WHERE id = ?').bind(pid).first<AiProviderRow>();
  if (!p) return c.json({ ok: false, error: 'Không tìm thấy nhà cung cấp AI.' }, 404);
  try {
    const models = await listProviderModels(p);
    return c.json({ ok: true, models });
  } catch (err) {
    return c.json({ ok: false, error: err instanceof Error ? err.message : String(err) }, 400);
  }
});

app.post('/api/admin/ai-providers/:id/test', async (c) => {
  const gate = requireAdmin(c.get('user'));
  if (!gate.ok) return c.json({ ok: false, error: gate.error }, gate.status);
  const pid = c.req.param('id');
  const p = await c.env.DB.prepare('SELECT * FROM ai_providers WHERE id = ?').bind(pid).first<AiProviderRow>();
  if (!p) return c.json({ ok: false, error: 'Không tìm thấy nhà cung cấp AI.' }, 404);
  const t0 = Date.now();
  try {
    const reply = await callProviderChat(
      p,
      p.default_model,
      [{ role: 'user', content: 'Trả lời đúng 1 chữ: OK' }],
      c.env,
      { temperature: 0, maxTokens: 20 },
    );
    return c.json({ ok: true, reply: reply.trim().slice(0, 60), latencyMs: Date.now() - t0 });
  } catch (err) {
    return c.json({ ok: false, error: err instanceof Error ? err.message : String(err), latencyMs: Date.now() - t0 }, 400);
  }
});

app.post('/api/admin/cron-now', async (c) => {
  const gate = requireAdmin(c.get('user'));
  if (!gate.ok) return c.json({ ok: false, error: gate.error }, gate.status);
  await crawlAllActiveChannels(c.env);
  await logAudit(c.env, gate.user.email, 'manual_cron_crawl', 'all_active');
  return c.json({ ok: true });
});

// ---------------- WORKER BRIDGE (Mac Worker / GitHub Actions) ----------------

async function verifyWorkerBearer(req: Request, env: AppEnv): Promise<boolean> {
  if (!env.WORKER_SHARED_SECRET) return false;
  const auth = req.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return false;
  return timingSafeEqualStr(auth.slice(7).trim(), env.WORKER_SHARED_SECRET);
}

app.get('/api/worker/next', async (c) => {
  if (!(await verifyWorkerBearer(c.req.raw, c.env))) {
    return c.json({ ok: false, error: 'Unauthorized worker token' }, 401);
  }
  const job = await c.env.DB.prepare(
    "SELECT j.*, c.slug as channel_slug, e.episode_code, e.payload_json FROM jobs j JOIN channels c ON c.id = j.channel_id JOIN episodes e ON e.id = j.episode_id WHERE j.status = 'queued' ORDER BY j.created_at ASC LIMIT 1",
  ).first();
  if (!job) return c.json({ ok: true, job: null });
  await c.env.DB.prepare("UPDATE jobs SET status = 'claimed', updated_at = ? WHERE id = ?")
    .bind(new Date().toISOString(), (job as { id: string }).id)
    .run();
  return c.json({ ok: true, job });
});

app.post('/api/worker/jobs/:id/update', async (c) => {
  if (!(await verifyWorkerBearer(c.req.raw, c.env))) {
    return c.json({ ok: false, error: 'Unauthorized worker token' }, 401);
  }
  const jid = c.req.param('id');
  const body = (await c.req.json()) as {
    status?: string;
    log_line?: string;
    video_url?: string;
    youtube_url?: string;
    tiktok_status?: string;
    error_message?: string;
  };
  const now = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE jobs SET
       status = COALESCE(?, status),
       logs_text = logs_text || ?,
       video_url = COALESCE(?, video_url),
       youtube_url = COALESCE(?, youtube_url),
       tiktok_status = COALESCE(?, tiktok_status),
       error_message = COALESCE(?, error_message),
       updated_at = ?
     WHERE id = ?`,
  )
    .bind(
      body.status ?? null,
      body.log_line ? `[${now.slice(11, 19)}] ${body.log_line}\n` : '',
      body.video_url ?? null,
      body.youtube_url ?? null,
      body.tiktok_status ?? null,
      body.error_message ?? null,
      now,
      jid,
    )
    .run();
  return c.json({ ok: true });
});

// Fallback: serve static assets / SPA
app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw));

export default {
  fetch: app.fetch,
  scheduled(controller: ScheduledController, env: AppEnv, ctx: ExecutionContext) {
    console.log(JSON.stringify({ event: 'cron_trigger', cron: controller.cron, time: controller.scheduledTime }));
    ctx.waitUntil(crawlAllActiveChannels(env));
  },
};
