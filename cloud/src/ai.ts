import type {
  AiProviderRow,
  AppEnv,
  ChannelRow,
  EpisodePayload,
  NewsItem,
  PillarConfig,
  PromptConfig,
} from './types';
import { expandAbbreviations } from './glossary';
import { fetchArticleFullText } from './crawler';

const WORKERS_AI_MODELS = [
  { id: '@cf/meta/llama-3.3-70b-instruct-fp8-fast', name: 'Llama 3.3 70B Instruct (Workers AI)' },
  { id: '@cf/meta/llama-3.1-8b-instruct', name: 'Llama 3.1 8B Instruct (Workers AI, rất nhanh)' },
  { id: '@cf/qwen/qwq-32b', name: 'QwQ 32B (Workers AI)' },
];

export interface ChatMsg {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface DiscoveredModel {
  id: string;
  name: string;
  free?: boolean;
}

function cleanJsonString(raw: string): string {
  const s = String(raw || '').trim();
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) return fenced[1].trim();
  const firstBrace = s.indexOf('{');
  const lastBrace = s.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) return s.slice(firstBrace, lastBrace + 1);
  return s;
}

function isLocalhostUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(String(url || '').trim());
}

export async function listProviderModels(provider: AiProviderRow): Promise<DiscoveredModel[]> {
  if (provider.provider_type === 'workers_ai') {
    return WORKERS_AI_MODELS.map((m) => ({ ...m, free: true }));
  }

  if (provider.provider_type === 'gemini') {
    if (!provider.api_key) throw new Error('Chưa nhập Gemini API Key.');
    const base = (provider.base_url || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
    const resp = await fetch(`${base}/models?key=${encodeURIComponent(provider.api_key)}`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!resp.ok) throw new Error(`Gemini /models lỗi HTTP ${resp.status}`);
    const data = (await resp.json()) as {
      models?: Array<{ name: string; displayName?: string; supportedGenerationMethods?: string[] }>;
    };
    return (data.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m) => ({
        id: m.name.replace(/^models\//, ''),
        name: m.displayName || m.name.replace(/^models\//, ''),
      }))
      .sort((a, b) => b.id.localeCompare(a.id));
  }

  // OpenAI-compatible (9Router, OpenRouter, Groq, OpenAI, etc.)
  const base = provider.base_url.replace(/\/+$/, '');
  if (!base) throw new Error('Chưa nhập Base URL cho nhà cung cấp này.');
  const headers: Record<string, string> = {
    Authorization: `Bearer ${provider.api_key || 'sk-9router-local'}`,
  };
  const resp = await fetch(`${base}/models`, {
    headers,
    signal: AbortSignal.timeout(10_000),
  });
  if (!resp.ok) throw new Error(`${provider.name} /models lỗi HTTP ${resp.status}`);
  const data = (await resp.json()) as { data?: Array<{ id: string; name?: string }> };
  const list = (data.data || []).map((m) => ({
    id: m.id,
    name: m.name || m.id,
    free: m.id.endsWith(':free') || base.includes('localhost') || base.includes('groq.com'),
  }));
  // Prioritize :free models first for OpenRouter
  if (base.includes('openrouter.ai')) {
    list.sort((a, b) => Number(Boolean(b.free)) - Number(Boolean(a.free)) || a.id.localeCompare(b.id));
  }
  return list.slice(0, 120);
}

export async function callProviderChat(
  provider: AiProviderRow,
  model: string,
  messages: ChatMsg[],
  env: AppEnv,
  { jsonMode = false, temperature = 0.65, maxTokens = 2800 } = {},
): Promise<string> {
  const chosenModel = model || provider.default_model;

  if (provider.provider_type === 'workers_ai') {
    const out = (await env.AI.run(chosenModel as keyof AiModels, {
      messages,
      temperature,
      max_tokens: maxTokens,
    } as Record<string, unknown>)) as { response?: string } | string;
    return typeof out === 'string' ? out : (out?.response || '');
  }

  if (provider.provider_type === 'gemini') {
    if (!provider.api_key) throw new Error('Chưa nhập Gemini API Key.');
    const base = (provider.base_url || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
    const sys = messages.find((m) => m.role === 'system')?.content || '';
    const contents = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
    const body: Record<string, unknown> = {
      contents,
      generationConfig: {
        temperature,
        maxOutputTokens: maxTokens,
        ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
      },
    };
    if (sys) body.systemInstruction = { parts: [{ text: sys }] };
    const resp = await fetch(
      `${base}/models/${encodeURIComponent(chosenModel)}:generateContent?key=${encodeURIComponent(provider.api_key)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(45_000),
      },
    );
    if (!resp.ok) {
      const errTxt = await resp.text();
      throw new Error(`Gemini HTTP ${resp.status}: ${errTxt.slice(0, 180)}`);
    }
    const data = (await resp.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const txt = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    if (!txt) throw new Error('Gemini không trả về nội dung.');
    return txt;
  }

  // OpenAI-compatible (9Router, OpenRouter, Groq, OpenAI)
  const base = provider.base_url.replace(/\/+$/, '');
  if (!base) throw new Error(`Chưa nhập Base URL cho ${provider.name}.`);
  const resp = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${provider.api_key || 'sk-9router-local'}`,
    },
    body: JSON.stringify({
      model: chosenModel || 'auto',
      messages,
      temperature,
      max_tokens: maxTokens,
      ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
    }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!resp.ok) {
    const errTxt = await resp.text();
    throw new Error(`${provider.name} HTTP ${resp.status}: ${errTxt.slice(0, 180)}`);
  }
  const data = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const txt = data?.choices?.[0]?.message?.content || '';
  if (!txt) throw new Error(`${provider.name} không trả về nội dung.`);
  return txt;
}

export async function callWithFallback(
  env: AppEnv,
  purpose: 'script' | 'scoring',
  messages: ChatMsg[],
  opts: {
    preferredProviderId?: string;
    preferredModel?: string;
    jsonMode?: boolean;
    temperature?: number;
    maxTokens?: number;
  } = {},
): Promise<{ text: string; providerId: string; model: string }> {
  const { results } = await env.DB.prepare(
    'SELECT * FROM ai_providers WHERE is_enabled = 1 ORDER BY priority ASC',
  ).all<AiProviderRow>();

  const isEligible = (p: AiProviderRow): boolean => {
    if (p.purpose !== 'both' && p.purpose !== purpose) return false;
    if (p.provider_type === 'gemini' && !p.api_key) return false;
    if (p.provider_type === 'openai_compatible') {
      if (!p.base_url) return false;
      // Cloud Worker cannot reach user's localhost 9Router unless exposed via tunnel/domain
      if (isLocalhostUrl(p.base_url)) return false;
      if (!p.base_url.includes('9router') && !p.api_key) return false;
    }
    return true;
  };

  let candidates = (results || []).filter(isEligible);
  if (opts.preferredProviderId) {
    const chosen = (results || []).find((p) => p.id === opts.preferredProviderId);
    if (chosen) {
      candidates = [chosen, ...candidates.filter((p) => p.id !== chosen.id)];
    }
  }
  if (!candidates.length) {
    throw new Error('Chưa có nhà cung cấp AI nào sẵn sàng. Vào Quản trị viên -> Nhà cung cấp AI để cấu hình.');
  }

  let lastErr: Error | null = null;
  for (const p of candidates) {
    const modelToUse =
      opts.preferredProviderId === p.id && opts.preferredModel ? opts.preferredModel : p.default_model;
    try {
      const text = await callProviderChat(p, modelToUse, messages, env, {
        jsonMode: opts.jsonMode,
        temperature: opts.temperature,
        maxTokens: opts.maxTokens,
      });
      return { text, providerId: p.id, model: modelToUse };
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
    }
  }
  throw lastErr || new Error('Tất cả nhà cung cấp AI đều lỗi.');
}

export async function scoreItemsImpactWithAI(
  env: AppEnv,
  channel: ChannelRow,
  items: NewsItem[],
): Promise<{ providerUsed: string | null; scores: number[] }> {
  if (!items.length) return { providerUsed: null, scores: [] };
  const prompt = `Chấm điểm tác động thực tế tới người xem kênh "${channel.name}" trên thang 0 đến 15 (số nguyên) cho danh sách tiêu đề tin sau.
Trả về DUY NHẤT JSON dạng: {"scores":[10,8,...]} đúng ${items.length} phần tử theo đúng thứ tự.
Danh sách:
${items.map((it, i) => `${i + 1}. ${it.title}`).join('\n')}`;

  try {
    const res = await callWithFallback(
      env,
      'scoring',
      [
        { role: 'system', content: 'Bạn là biên tập viên chấm độ quan tâm của tin tức. Trả về đúng JSON yêu cầu.' },
        { role: 'user', content: prompt },
      ],
      { jsonMode: true, temperature: 0.2, maxTokens: 320 },
    );
    const parsed = JSON.parse(cleanJsonString(res.text)) as { scores?: unknown[] };
    if (Array.isArray(parsed.scores) && parsed.scores.length === items.length) {
      return {
        providerUsed: `${res.providerId}:${res.model}`,
        scores: parsed.scores.map((n) => Number(n)),
      };
    }
  } catch {
    // Graceful fallback to heuristic
  }
  return { providerUsed: null, scores: [] };
}

const VALID_SETS = ['cafe', 'trading_floor', 'bank_vault', 'seaport_trade', 'world_map', 'outlook_city'];
const VALID_SHOTS = ['medium', 'closeup', 'board_hero', 'low_angle', 'side_3q', 'wide_set'];
const VALID_LIGHTS = ['morning', 'alert_red', 'studio_blue', 'gold_warm', 'sunrise_2027'];
const VALID_MOODS = ['deadpan', 'smug', 'talk', 'grin', 'shock', 'sigh', 'suspicious'];
const VALID_GUESTS = ['neighbor', 'trader', 'captain'];
const VALID_GESTURES = ['point_board', 'open_hands', 'lean_secret'];

export async function generateEpisodeTwoPass({
  env,
  channel,
  items,
  date,
  voice,
  speed,
  extraNotes,
  providerId,
  model,
}: {
  env: AppEnv;
  channel: ChannelRow;
  items: NewsItem[];
  date: string;
  voice: string;
  speed: number;
  extraNotes: string;
  providerId?: string;
  model?: string;
}): Promise<{ episode: EpisodePayload; providerUsed: string; modelUsed: string; passLogs: string[] }> {
  const promptCfg = JSON.parse(channel.prompt_config_json || '{}') as PromptConfig;
  const pillars = JSON.parse(channel.pillars_json || '[]') as PillarConfig[];
  const passLogs: string[] = [];

  // Read full article text for richer numbers & context
  const enriched = await Promise.all(
    items.slice(0, 7).map(async (it, idx) => {
      const fullText = await fetchArticleFullText(it.link);
      return {
        index: idx,
        source: it.source,
        pillar: it.pillar,
        heat_score: it.heat_score,
        title: it.title,
        summary: it.summary,
        article_excerpt: fullText || it.summary,
      };
    }),
  );
  passLogs.push(`Đã đọc sâu nội dung gốc của ${enriched.length} bài báo.`);

  // PASS 1: Editorial script writer (hook + 3-layer depth + clean Vietnamese)
  const pass1Sys = `${promptCfg.persona || 'Bạn là biên tập viên trưởng kênh video ngắn tiếng Việt.'}
Nhiệm vụ (Lượt 1 - Biên tập lời đọc):
- Mục tiêu độ dài: ${promptCfg.word_target || '560-640 từ tiếng Việt'}.
- Quy tắc bắt buộc:
${(promptCfg.rules || []).map((r) => `  * ${r}`).join('\n')}
- Viết tự nhiên như người thật nói chuyện, tránh văn mẫu quảng cáo hay từ ngữ máy móc.
- Câu mở đầu (hook) phải giữ chân người xem ngay trong 3 giây đầu.
- Tuyệt đối không dùng chữ viết tắt trong trường "vo".
- Trả về DUY NHẤT JSON:
{
  "title": "Tiêu đề ngắn gọn hấp dẫn cho tập",
  "note": "Ghi chú nguồn tin và miễn trừ trách nhiệm",
  "lines": [
    { "id": "hook", "vo": "..." },
    { "id": "tin_1", "vo": "..." },
    { "id": "outro", "vo": "..." }
  ]
}`;

  const pass1User = `Ngày: ${date}
Giọng đọc: ${voice} (tốc độ ${speed}x)
${extraNotes ? `Góc nhìn bổ sung từ biên tập viên: ${extraNotes}\n` : ''}
Tài liệu bài báo gốc đã thu thập:
${JSON.stringify(enriched, null, 2)}`;

  const p1 = await callWithFallback(
    env,
    'script',
    [
      { role: 'system', content: pass1Sys },
      { role: 'user', content: pass1User },
    ],
    { preferredProviderId: providerId, preferredModel: model, jsonMode: true, temperature: 0.7, maxTokens: 2600 },
  );
  const p1Data = JSON.parse(cleanJsonString(p1.text)) as {
    title?: string;
    note?: string;
    lines?: Array<{ id: string; vo: string }>;
  };
  if (!Array.isArray(p1Data.lines) || !p1Data.lines.length) {
    throw new Error('Lượt 1 (Biên tập lời đọc) không trả về danh sách lines hợp lệ.');
  }
  passLogs.push(`Lượt 1 xong bằng ${p1.providerId} (${p1.model}): ${p1Data.lines.length} đoạn thoại.`);

  // PASS 2: 3D Director scene breakdown
  const pass2Sys = `Bạn là đạo diễn hình ảnh 3D cho video dọc 9:16 kênh "${channel.name}".
Nhiệm vụ (Lượt 2 - Chia cảnh & đồ hoạ bảng tin):
Dựa trên lời thoại đã chốt, trả về DUY NHẤT JSON {"scenes":[...]} gồm:
- 1 cảnh intro đầu tiên (type:"intro", duration:2.2)
- Đúng mỗi đoạn thoại 1 cảnh khớp chính xác "id"
- 1 cảnh outro_card cuối cùng (type:"outro_card", duration:2.8)
Mỗi cảnh chọn đa dạng:
- set: ${VALID_SETS.join('|')}
- shot: ${VALID_SHOTS.join('|')}
- light: ${VALID_LIGHTS.join('|')}
- guest (tuỳ chọn): ${VALID_GUESTS.join('|')}
- gesture (tuỳ chọn): ${VALID_GESTURES.join('|')}
- mood: ${VALID_MOODS.join('|')}
- clip: "agree"|"headShake"|"idle"
- badge (nhãn ngắn), headline (tiêu đề bảng ngắn gọn), bullets (tối đa 2 dòng ngắn), accent (hex)
- callout (tuỳ chọn): { "value": "1.573", "label": "VN-INDEX", "trend": "up"|"down"|"neutral" }
- flow_arrows (tuỳ chọn): mảng 3 bước ngắn KHÔNG dùng ký tự ⇄
- art_prompt (tiếng Anh ngắn mô tả ảnh minh hoạ, no text)
- source_item_index (0-based nếu khớp bài báo đầu vào)
Gợi ý mapping trụ cột -> set:
${pillars.map((p) => `- ${p.key}: ${p.preset_set}`).join('\n')}`;

  const p2 = await callWithFallback(
    env,
    'script',
    [
      { role: 'system', content: pass2Sys },
      {
        role: 'user',
        content: `Lời thoại đã chốt:\n${JSON.stringify(p1Data.lines, null, 2)}\nTiêu đề tin gốc:\n${enriched
          .map((e) => `${e.index}: [${e.pillar}] ${e.title} (${e.source})`)
          .join('\n')}`,
      },
    ],
    { preferredProviderId: providerId, preferredModel: model, jsonMode: true, temperature: 0.5, maxTokens: 3200 },
  );
  let scenes: EpisodePayload['scenes'] = [];
  try {
    const p2Data = JSON.parse(cleanJsonString(p2.text)) as { scenes?: EpisodePayload['scenes'] };
    scenes = Array.isArray(p2Data.scenes) ? p2Data.scenes : [];
  } catch {
    scenes = [];
  }
  passLogs.push(`Lượt 2 xong bằng ${p2.providerId} (${p2.model}): ${scenes.length} cảnh.`);

  // PASS 3: Auto-QA & sanitize
  const cleanedLines = p1Data.lines.map((l, i) => ({
    id: String(l.id || `scene_${i}`).trim(),
    vo: expandAbbreviations(String(l.vo || '').trim()),
  }));

  if (!scenes.some((s) => s.type === 'intro')) {
    scenes.unshift({
      id: 'intro',
      type: 'intro',
      duration: 2.2,
      set: 'cafe',
      shot: 'wide_set',
      light: 'morning',
      mood: 'grin',
      clip: 'agree',
      badge: `${channel.name.toUpperCase()} • ${date}`,
      headline: String(p1Data.title || channel.name).toUpperCase().slice(0, 48),
      bullets: pillars.slice(0, 3).map((p) => p.label),
      accent: channel.accent_color || '#FF3C64',
      cam: [[0, 1.62, 4.05], [0, 1.52, -0.45], 45],
    });
  }

  for (const ln of cleanedLines) {
    if (!scenes.some((s) => s.id === ln.id)) {
      scenes.push({
        id: ln.id,
        start: 0,
        end: 14,
        set: 'cafe',
        shot: 'medium',
        light: 'morning',
        mood: 'talk',
        clip: 'agree',
        badge: channel.name.toUpperCase(),
        headline: ln.vo.slice(0, 56).toUpperCase(),
        bullets: ['Tóm tắt ý chính'],
        accent: channel.accent_color || '#FF3C64',
        cam: [[0, 1.56, 3.8], [0, 1.5, -0.45], 44],
      });
    }
  }

  if (!scenes.some((s) => s.type === 'outro_card')) {
    scenes.push({
      id: 'outro_card',
      type: 'outro_card',
      duration: 2.8,
      set: 'cafe',
      shot: 'wide_set',
      light: 'morning',
      guest: 'neighbor',
      guest_mood: 'grin',
      mood: 'grin',
      clip: 'agree',
      badge: channel.name.toUpperCase(),
      headline: 'BẠN NGHĨ SAO?',
      bullets: [promptCfg.outro_cta || 'Bình luận góc nhìn bên dưới'],
      accent: channel.accent_color || '#FF3C64',
      cam: [[0, 1.58, 4.08], [0, 1.52, -0.45], 45],
    });
  }

  scenes = scenes.map((sc, i) => {
    const out = { ...sc };
    if (!out.id) out.id = `scene_${i}`;
    if (!out.set || !VALID_SETS.includes(out.set)) out.set = 'cafe';
    if (!out.shot || !VALID_SHOTS.includes(out.shot)) out.shot = 'medium';
    if (!out.light || !VALID_LIGHTS.includes(out.light)) out.light = 'morning';
    if (!out.mood || !VALID_MOODS.includes(out.mood)) out.mood = 'talk';
    if (out.guest && !VALID_GUESTS.includes(out.guest)) delete out.guest;
    if (out.gesture && !VALID_GESTURES.includes(out.gesture)) delete out.gesture;
    if (Array.isArray(out.flow_arrows)) {
      out.flow_arrows = out.flow_arrows.slice(0, 3).map((x) => String(x).replace(/[⇄↔]/g, ' - '));
    }
    if (!Array.isArray(out.cam) || out.cam.length !== 3) {
      out.cam = [[0, 1.56, 3.8], [0, 1.5, -0.45], 44];
    }
    return out;
  });

  let note = String(p1Data.note || `Tổng hợp ngày ${date} từ ${items.length} tin đã chọn.`).trim();
  if (promptCfg.disclaimer && !note.toLowerCase().includes(promptCfg.disclaimer.toLowerCase())) {
    note = `${note} ${promptCfg.disclaimer}`;
  }

  const wordCount = cleanedLines
    .map((l) => l.vo)
    .join(' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  const episode: EpisodePayload = {
    id: date,
    show_title: channel.name.toUpperCase(),
    title: String(p1Data.title || `${channel.name} ${date}`).trim(),
    note,
    topic: items[0]?.pillar || pillars[0]?.key || 'general',
    voice: voice || channel.default_voice,
    speed: Number(speed || channel.default_speed),
    fps: 30,
    duration: Math.round(wordCount / (3.89 * Number(speed || 1.15)) + 5),
    script: { lines: cleanedLines },
    scenes,
  };

  passLogs.push(`Hoàn tất rà soát tự động: ${wordCount} từ, đã mở rộng từ viết tắt còn sót.`);
  return { episode, providerUsed: p1.providerId, modelUsed: p1.model, passLogs };
}
