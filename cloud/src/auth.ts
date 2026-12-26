import type { AppEnv, UserRow } from './types';

export const SESSION_COOKIE = 'studio_session';
const OAUTH_STATE_COOKIE = 'studio_oauth_state';
const SESSION_TTL_SEC = 60 * 60 * 24 * 7; // 7 days

const enc = new TextEncoder();
const dec = new TextDecoder();

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const b64 = (str + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const buf = new ArrayBuffer(bin.length);
  const out = new Uint8Array(buf);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function getHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

function resolveSessionSecret(env: AppEnv): string {
  if (env.SESSION_SECRET && env.SESSION_SECRET.length >= 16) return env.SESSION_SECRET;
  // Deterministic fallback ONLY if admin hasn't provisioned SESSION_SECRET yet (flagged in Admin UI)
  return `trada-bootstrap-${env.ADMIN_EMAIL}-v1`;
}

export function isSessionSecretCustom(env: AppEnv): boolean {
  return Boolean(env.SESSION_SECRET && env.SESSION_SECRET.length >= 16);
}

export async function timingSafeEqualStr(a: string, b: string): Promise<boolean> {
  const ha = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(a)));
  const hb = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(b)));
  let diff = 0;
  for (let i = 0; i < ha.length; i++) diff |= ha[i] ^ hb[i];
  return diff === 0;
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

export function buildCookieHeader(
  name: string,
  value: string,
  { maxAge = SESSION_TTL_SEC, secure = true }: { maxAge?: number; secure?: boolean } = {},
): string {
  const attrs = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ];
  if (secure) attrs.push('Secure');
  return attrs.join('; ');
}

export async function signSessionToken(
  payload: { uid: string; email: string; exp: number },
  env: AppEnv,
): Promise<string> {
  const key = await getHmacKey(resolveSessionSecret(env));
  const data = toBase64Url(enc.encode(JSON.stringify(payload)));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
  return `${data}.${toBase64Url(sig)}`;
}

export async function verifySessionToken(
  token: string,
  env: AppEnv,
): Promise<{ uid: string; email: string; exp: number } | null> {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  const [data, sigB64] = parts;
  try {
    const key = await getHmacKey(resolveSessionSecret(env));
    const ok = await crypto.subtle.verify(
      'HMAC',
      key,
      fromBase64Url(sigB64),
      enc.encode(data),
    );
    if (!ok) return null;
    const parsed = JSON.parse(dec.decode(fromBase64Url(data))) as {
      uid: string;
      email: string;
      exp: number;
    };
    if (!parsed.uid || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function getCurrentUser(request: Request, env: AppEnv): Promise<UserRow | null> {
  const cookies = parseCookies(request.headers.get('Cookie') ?? undefined);
  const raw = cookies[SESSION_COOKIE];
  if (!raw) return null;
  const payload = await verifySessionToken(raw, env);
  if (!payload) return null;
  const row = await env.DB.prepare(
    'SELECT id, email, name, avatar_url, global_role, status, request_note, created_at, last_login_at FROM users WHERE id = ?',
  )
    .bind(payload.uid)
    .first<UserRow>();
  return row ?? null;
}

export async function upsertGoogleUser(
  env: AppEnv,
  profile: { email: string; name: string; picture?: string },
): Promise<UserRow> {
  const email = profile.email.trim().toLowerCase();
  const isAdminEmail = email === env.ADMIN_EMAIL.trim().toLowerCase();
  const now = new Date().toISOString();

  const existing = await env.DB.prepare(
    'SELECT id, email, name, avatar_url, global_role, status, request_note, created_at, last_login_at FROM users WHERE lower(email) = ?',
  )
    .bind(email)
    .first<UserRow>();

  if (existing) {
    const nextRole = isAdminEmail ? 'admin' : existing.global_role;
    const nextStatus = isAdminEmail ? 'active' : existing.status;
    await env.DB.prepare(
      'UPDATE users SET name = ?, avatar_url = ?, global_role = ?, status = ?, last_login_at = ? WHERE id = ?',
    )
      .bind(profile.name || existing.name, profile.picture || existing.avatar_url || '', nextRole, nextStatus, now, existing.id)
      .run();
    return {
      ...existing,
      name: profile.name || existing.name,
      avatar_url: profile.picture || existing.avatar_url,
      global_role: nextRole,
      status: nextStatus,
      last_login_at: now,
    };
  }

  const id = `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const role: UserRow['global_role'] = isAdminEmail ? 'admin' : 'editor';
  const status: UserRow['status'] = isAdminEmail ? 'active' : 'pending';
  await env.DB.prepare(
    'INSERT INTO users (id, email, name, avatar_url, global_role, status, request_note, created_at, last_login_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(id, email, profile.name || email.split('@')[0], profile.picture || '', role, status, '', now, now)
    .run();

  return {
    id,
    email,
    name: profile.name || email.split('@')[0],
    avatar_url: profile.picture || '',
    global_role: role,
    status,
    request_note: '',
    created_at: now,
    last_login_at: now,
  };
}

export function createOAuthStateCookie(state: string, secure: boolean): string {
  return buildCookieHeader(OAUTH_STATE_COOKIE, state, { maxAge: 600, secure });
}

export function readOAuthStateCookie(request: Request): string {
  const cookies = parseCookies(request.headers.get('Cookie') ?? undefined);
  return cookies[OAUTH_STATE_COOKIE] || '';
}

export function clearOAuthStateCookie(secure: boolean): string {
  return buildCookieHeader(OAUTH_STATE_COOKIE, '', { maxAge: 0, secure });
}

export function makeSessionCookieHeader(user: UserRow, env: AppEnv, secure: boolean): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SEC;
  return signSessionToken({ uid: user.id, email: user.email, exp }, env).then((tok) =>
    buildCookieHeader(SESSION_COOKIE, tok, { maxAge: SESSION_TTL_SEC, secure }),
  );
}

export function clearSessionCookieHeader(secure: boolean): string {
  return buildCookieHeader(SESSION_COOKIE, '', { maxAge: 0, secure });
}

export function isGoogleOAuthReady(env: AppEnv): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

export async function logAudit(
  env: AppEnv,
  actorEmail: string,
  action: string,
  target: string,
  channelId: string | null = null,
  meta: Record<string, unknown> = {},
): Promise<void> {
  try {
    await env.DB.prepare(
      'INSERT INTO audit_logs (id, actor_email, channel_id, action, target, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
      .bind(
        `aud_${crypto.randomUUID().slice(0, 12)}`,
        actorEmail,
        channelId,
        action,
        target,
        JSON.stringify(meta),
        new Date().toISOString(),
      )
      .run();
  } catch {
    // Non-blocking audit log
  }
}
