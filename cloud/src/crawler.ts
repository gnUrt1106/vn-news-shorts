import type { AppEnv, ChannelRow, NewsItem, PillarConfig, SourceConfig } from './types';
import { scoreItemsImpactWithAI } from './ai';

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

const STOP_WORDS = new Set([
  'va', 'cua', 'cho', 'voi', 'trong', 'khi', 'da', 'dang', 'se', 'la', 'co',
  'khong', 'nhung', 'cac', 'mot', 'de', 'tu', 'tai', 've', 'tren', 'nay', 'do',
  'ra', 'len', 'vao', 'lai', 'theo', 'sau', 'truoc', 'nam', 'thang', 'ngay',
  'cung', 'nhu', 'the', 'gio', 'hon', 'duoi', 'muc', 'dong', 'ty', 'trieu',
]);

const BAD_IMAGE_PARTS = [
  'logo', 'icon', 'avatar', 'default', 'placeholder', '.svg', '.gif', '1x1',
  'favicon', 'sprite', 'banner_share', 'blank.', 'no-image', 'no_image',
];

export async function readTextBounded(res: Response, maxBytes = 350_000): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { value, done } = await reader.read();
      if (done || !value) break;
      const take = value.byteLength > maxBytes - total ? value.subarray(0, maxBytes - total) : value;
      chunks.push(take);
      total += take.byteLength;
      if (total >= maxBytes) break;
    }
  } finally {
    try { await reader.cancel(); } catch {}
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const ch of chunks) {
    merged.set(ch, offset);
    offset += ch.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(merged);
}

async function fetchFeedText(url: string, timeoutMs = 7000, maxBytes = 350_000): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/rss+xml, application/xml, text/xml, text/html, */*',
        'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.6',
      },
      signal: ctrl.signal,
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return await readTextBounded(resp, maxBytes);
  } finally {
    clearTimeout(timer);
  }
}

const NAMED_HTML_ENTITIES: Record<string, string> = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ndash: '-', mdash: '-', hellip: '...',
  lsquo: "'", rsquo: "'", ldquo: '"', rdquo: '"',
  agrave: 'à', aacute: 'á', acirc: 'â', atilde: 'ã', Agrave: 'À', Aacute: 'Á', Acirc: 'Â', Atilde: 'Ã',
  egrave: 'è', eacute: 'é', ecirc: 'ê', Egrave: 'È', Eacute: 'É', Ecirc: 'Ê',
  igrave: 'ì', iacute: 'í', Igrave: 'Ì', Iacute: 'Í',
  ograve: 'ò', oacute: 'ó', ocirc: 'ô', otilde: 'õ', Ograve: 'Ò', Oacute: 'Ó', Ocirc: 'Ô', Otilde: 'Õ',
  ugrave: 'ù', uacute: 'ú', Ugrave: 'Ù', Uacute: 'Ú',
  yacute: 'ý', Yacute: 'Ý',
};

function decodeXmlEntities(raw: string): string {
  return String(raw || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&([a-zA-Z]+);/g, (full, name) => NAMED_HTML_ENTITIES[name] ?? full);
}

function stripTags(raw: string): string {
  const unwrapped = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  const noScripts = unwrapped
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ');
  return decodeXmlEntities(noScripts.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function cleanImageUrl(rawUrl: string, baseUrl = ''): string {
  if (!rawUrl) return '';
  let u = decodeXmlEntities(rawUrl).trim();
  if (u.startsWith('//')) u = `https:${u}`;
  else if (u.startsWith('/') && baseUrl) {
    try {
      u = new URL(u, baseUrl).toString();
    } catch {
      return '';
    }
  }
  if (!u.startsWith('http://') && !u.startsWith('https://')) return '';
  const low = u.toLowerCase();
  if (BAD_IMAGE_PARTS.some((p) => low.includes(p))) return '';
  return u;
}

function extractTag(block: string, tagName: string): string {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = block.match(re);
  return m ? m[1].trim() : '';
}

function extractImageFromItem(block: string, descRaw: string, baseUrl: string): string {
  const mediaMatch = block.match(/<(?:media:content|media:thumbnail|enclosure)[^>]+url=["']([^"']+)["']/i);
  if (mediaMatch) {
    const cand = cleanImageUrl(mediaMatch[1], baseUrl);
    if (cand) return cand;
  }
  const imgMatch = descRaw.match(/<img[^>]+(?:data-src|src)=["']([^"']+)["']/i);
  if (imgMatch) {
    const cand = cleanImageUrl(imgMatch[1], baseUrl);
    if (cand) return cand;
  }
  return '';
}

interface RawArticle {
  source: string;
  title: string;
  summary: string;
  link: string;
  published: string;
  published_ts: number;
  image_url: string;
}

function parseRssXml(xml: string, source: string, feedUrl: string): RawArticle[] {
  const out: RawArticle[] = [];
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  for (const block of itemMatches) {
    const titleRaw = extractTag(block, 'title');
    const linkRaw = extractTag(block, 'link');
    const pubRaw = extractTag(block, 'pubDate') || extractTag(block, 'published') || extractTag(block, 'updated');
    const descRaw = extractTag(block, 'description') || extractTag(block, 'content:encoded');

    const title = stripTags(titleRaw);
    const link = decodeXmlEntities(linkRaw).replace(/<!\[CDATA\[|\]\]>/g, '').trim();
    if (!title || !link || !link.startsWith('http')) continue;

    const imgUrl = extractImageFromItem(block, decodeXmlEntities(descRaw), link || feedUrl);
    let summary = stripTags(descRaw);
    if (summary.length > 360) summary = `${summary.slice(0, 357).trimEnd()}...`;
    const ts = pubRaw ? Date.parse(stripTags(pubRaw)) : NaN;
    out.push({
      source,
      title,
      summary,
      link,
      published: stripTags(pubRaw),
      published_ts: Number.isFinite(ts) ? ts : 0,
      image_url: imgUrl,
    });
  }
  return out;
}

export function normalizeViTokens(text: string): Set<string> {
  const norm = String(text || '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]+/g, ' ');
  const tokens = norm
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
  return new Set(tokens);
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter += 1;
  const union = a.size + b.size - inter;
  return union ? inter / union : 0;
}

function classifyPillar(item: RawArticle, pillars: PillarConfig[]): string {
  if (!pillars.length) return 'general';
  const hay = `${item.title} ${item.summary}`.toLowerCase();
  let bestKey = pillars[0].key;
  let bestScore = -1;
  for (const p of pillars) {
    let score = 0;
    for (const kw of p.keywords || []) {
      const k = kw.toLowerCase();
      if (hay.includes(k)) score += k.includes(' ') ? 3 : 1.5;
    }
    if (score > bestScore) {
      bestScore = score;
      bestKey = p.key;
    }
  }
  return bestKey;
}

function computeFreshness(ts: number, nowMs: number): number {
  if (!ts) return 6;
  const ageHrs = Math.max(0, (nowMs - ts) / 3_600_000);
  if (ageHrs <= 3) return 20;
  if (ageHrs <= 6) return 16;
  if (ageHrs <= 12) return 12;
  if (ageHrs <= 24) return 7;
  if (ageHrs <= 48) return 4;
  return 2;
}

function computeImpactHeuristic(text: string, keywords: string[]): number {
  const low = text.toLowerCase();
  let hits = 0;
  for (const kw of keywords) {
    if (low.includes(kw.toLowerCase())) hits += 1;
  }
  return Math.min(15, Math.round(3 + hits * 2.4));
}

export async function crawlChannelDigest(
  env: AppEnv,
  channel: ChannelRow,
  dateStr: string,
  limit = 25,
): Promise<{
  digest_date: string;
  collected_at: string;
  count: number;
  sources_ok: string[];
  trends_count: number;
  items: NewsItem[];
  scored_by: string;
}> {
  const sourceCfg = JSON.parse(channel.source_config_json || '{"type":"rss","feeds":[]}') as SourceConfig;
  const pillars = JSON.parse(channel.pillars_json || '[]') as PillarConfig[];
  const feeds = sourceCfg.feeds || [];
  const impactKeywords = sourceCfg.impact_keywords || [
    'việt nam', 'vn-index', 'ngân hàng', 'lãi suất', 'tỷ giá', 'vàng', 'xăng dầu', 'thuế',
  ];

  const feedResults = await Promise.allSettled(
    feeds.map(async (f) => ({
      source: f.source,
      url: f.url,
      xml: await fetchFeedText(f.url),
    })),
  );

  const [trendsRes, topReadRes] = await Promise.allSettled([
    sourceCfg.trends_url ? fetchFeedText(sourceCfg.trends_url, 6000, 180_000) : Promise.resolve(''),
    sourceCfg.top_read_url ? fetchFeedText(sourceCfg.top_read_url, 6000, 220_000) : Promise.resolve(''),
  ]);

  const trendsTokens: Set<string>[] = [];
  if (trendsRes.status === 'fulfilled' && trendsRes.value) {
    const items = parseRssXml(trendsRes.value, 'GoogleTrends', sourceCfg.trends_url || '');
    for (const t of items) trendsTokens.push(normalizeViTokens(t.title));
  }

  const topReadUrls = new Set<string>();
  const topReadTokens: Set<string>[] = [];
  if (topReadRes.status === 'fulfilled' && topReadRes.value) {
    const items = parseRssXml(topReadRes.value, 'TopRead', sourceCfg.top_read_url || '');
    for (const t of items) {
      topReadUrls.add(t.link.split('?')[0]);
      topReadTokens.push(normalizeViTokens(t.title));
    }
  }

  const allArticles: RawArticle[] = [];
  const sourcesOk: string[] = [];
  for (const r of feedResults) {
    if (r.status === 'fulfilled') {
      const parsed = parseRssXml(r.value.xml, r.value.source, r.value.url);
      if (parsed.length) {
        if (!sourcesOk.includes(r.value.source)) sourcesOk.push(r.value.source);
        allArticles.push(...parsed.slice(0, 16));
      }
    }
  }

  // Deduplicate exact URLs & cluster similar news stories across outlets
  const seenUrl = new Set<string>();
  interface Cluster {
    lead: RawArticle;
    tokens: Set<string>;
    sources: Set<string>;
  }
  const clusters: Cluster[] = [];
  const nowMs = Date.now();

  allArticles.sort((a, b) => (b.published_ts || 0) - (a.published_ts || 0));

  for (const art of allArticles) {
    const normUrl = art.link.split('?')[0];
    if (seenUrl.has(normUrl)) continue;
    seenUrl.add(normUrl);

    const tok = normalizeViTokens(art.title);
    let matched: Cluster | null = null;
    for (const cl of clusters) {
      if (jaccardSimilarity(tok, cl.tokens) >= 0.36) {
        matched = cl;
        break;
      }
    }
    if (matched) {
      matched.sources.add(art.source);
      if (!matched.lead.image_url && art.image_url) matched.lead.image_url = art.image_url;
      if (art.summary.length > matched.lead.summary.length) matched.lead.summary = art.summary;
    } else {
      clusters.push({ lead: art, tokens: tok, sources: new Set([art.source]) });
    }
  }

  // Build scored candidates
  const scored: NewsItem[] = clusters.map((cl) => {
    const it = cl.lead;
    const outletCount = cl.sources.size;
    const coverage = outletCount >= 4 ? 30 : outletCount === 3 ? 25 : outletCount === 2 ? 18 : 8;

    const trendMatched = trendsTokens.some((tt) => jaccardSimilarity(cl.tokens, tt) >= 0.25);
    const normUrl = it.link.split('?')[0];
    const topReadMatched =
      topReadUrls.has(normUrl) || topReadTokens.some((tt) => jaccardSimilarity(cl.tokens, tt) >= 0.36);

    let trending = 0;
    if (trendMatched) trending += 12;
    if (topReadMatched) trending += 8;
    if (outletCount >= 2 || /nóng|giật mình|kỷ lục|đỉnh|đáy|sốc|lao dốc|tăng vọt|giảm mạnh/i.test(it.title)) {
      trending += 5;
    }
    trending = Math.min(25, trending);

    const freshness = computeFreshness(it.published_ts, nowMs);
    const impact = computeImpactHeuristic(`${it.title} ${it.summary}`, impactKeywords);

    const hasNumbers = /\d+(?:[.,]\d+)?\s*(%|tỷ|nghìn|triệu|điểm|usd|\$|đồng|đô)/i.test(`${it.title} ${it.summary}`);
    const visual = (it.image_url ? 6 : 0) + (hasNumbers ? 4 : 0);

    const heatScore = Math.max(0, Math.min(100, coverage + trending + freshness + impact + visual));
    return {
      rank: 0,
      pillar: classifyPillar(it, pillars),
      source: it.source,
      title: it.title,
      summary: it.summary,
      link: it.link,
      published: it.published,
      published_ts: it.published_ts,
      image_url: it.image_url,
      outlet_count: outletCount,
      related_sources: [...cl.sources],
      trend_matched: trendMatched,
      top_read_matched: topReadMatched,
      heat_score: heatScore,
      heat_breakdown: { coverage, trending, freshness, impact, visual },
    };
  });

  scored.sort((a, b) => b.heat_score - a.heat_score || (b.published_ts || 0) - (a.published_ts || 0));
  const topItems = scored.slice(0, Math.max(10, Math.min(40, limit)));

  // Optional AI boost for impact score (graceful fallback to heuristic)
  let scoredBy = 'heuristic';
  try {
    const aiRes = await scoreItemsImpactWithAI(env, channel, topItems.slice(0, 20));
    if (aiRes.providerUsed) {
      scoredBy = aiRes.providerUsed;
      for (let i = 0; i < Math.min(20, topItems.length); i++) {
        const aiImpact = aiRes.scores[i];
        if (typeof aiImpact === 'number' && Number.isFinite(aiImpact)) {
          const clamped = Math.max(0, Math.min(15, Math.round(aiImpact)));
          topItems[i].heat_breakdown.impact = clamped;
          const b = topItems[i].heat_breakdown;
          topItems[i].heat_score = Math.max(0, Math.min(100, b.coverage + b.trending + b.freshness + b.impact + b.visual));
        }
      }
      topItems.sort((a, b) => b.heat_score - a.heat_score || (b.published_ts || 0) - (a.published_ts || 0));
    }
  } catch {
    // Keep heuristic scores
  }

  topItems.forEach((it, idx) => { it.rank = idx + 1; });

  const collectedAt = new Date().toISOString();
  const digestId = `dig_${channel.id}_${dateStr}`;
  await env.DB.prepare(
    `INSERT INTO digests (id, channel_id, digest_date, items_json, sources_ok_json, collected_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(channel_id, digest_date) DO UPDATE SET
       items_json = excluded.items_json,
       sources_ok_json = excluded.sources_ok_json,
       collected_at = excluded.collected_at`,
  )
    .bind(digestId, channel.id, dateStr, JSON.stringify(topItems), JSON.stringify(sourcesOk), collectedAt)
    .run();

  return {
    digest_date: dateStr,
    collected_at: collectedAt,
    count: topItems.length,
    sources_ok: sourcesOk,
    trends_count: trendsTokens.length,
    items: topItems,
    scored_by: scoredBy,
  };
}

export async function crawlAllActiveChannels(env: AppEnv): Promise<void> {
  const { results } = await env.DB.prepare(
    "SELECT * FROM channels WHERE status = 'active' ORDER BY sort_order ASC",
  ).all<ChannelRow>();
  const dateStr = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10); // ICT date
  for (const ch of results || []) {
    try {
      const cfg = JSON.parse(ch.source_config_json || '{}') as SourceConfig;
      if (cfg.type === 'rss' && Array.isArray(cfg.feeds) && cfg.feeds.length > 0) {
        const res = await crawlChannelDigest(env, ch, dateStr, 25);
        console.log(JSON.stringify({ event: 'cron_crawl_ok', channel: ch.slug, count: res.count, scoredBy: res.scored_by }));
      }
    } catch (err) {
      console.error(JSON.stringify({ event: 'cron_crawl_err', channel: ch.slug, error: String(err) }));
    }
  }
}

export async function fetchArticleFullText(articleUrl: string): Promise<string> {
  if (!articleUrl || !articleUrl.startsWith('http')) return '';
  try {
    const html = await fetchFeedText(articleUrl, 5500, 140_000);
    const cleaned = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
      .replace(/<footer[\s\S]*?<\/footer>/gi, ' ');
    const paras: string[] = [];
    const re = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(cleaned)) !== null && paras.length < 18) {
      const txt = stripTags(m[1]);
      if (txt.length >= 45 && !/bản quyền|ghi rõ nguồn|liên hệ quảng cáo|cookies/i.test(txt)) {
        paras.push(txt);
      }
    }
    return paras.join('\n').slice(0, 1800);
  } catch {
    return '';
  }
}
