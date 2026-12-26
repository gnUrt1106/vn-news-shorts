#!/usr/bin/env node
// Local zero-dependency News Review & Video Studio Dashboard for VN News 3D Shorts.
// Run via: bash scripts/studio.sh   (or node dashboard/server.mjs)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const DASHBOARD_DIR = __dirname;
const CONTENT_DIR = path.join(PROJECT_ROOT, 'content');
const DIGEST_DIR = path.join(CONTENT_DIR, 'digest');
const IMAGES_DIR = path.join(CONTENT_DIR, 'images');
const REQUESTS_DIR = path.join(CONTENT_DIR, 'requests');
const CONFIG_DIR = path.join(PROJECT_ROOT, 'config');
const ENGINE_DIR = path.join(PROJECT_ROOT, 'engine');
const SETTINGS_PATH = path.join(PROJECT_ROOT, '.env.studio.json');
const COLAB_NB_PATH = path.join(PROJECT_ROOT, 'colab', 'render_colab.ipynb');

const PORT = Number(process.env.PORT || 4321);
const HOST = '127.0.0.1';
const COLAB_URL = 'https://colab.research.google.com/github/gnUrt1106/vn-news-shorts/blob/main/colab/render_colab.ipynb';
const DRIVE_URL = 'https://drive.google.com/drive/folders/16aFU0WdKM_IfsSJUqL46iBxkzAsYnt5P';

const VOICES = ['Minh Đức', 'Minh Triết', 'Minh Quân', 'Mai Anh', 'Thùy Dung', 'Adam bựa'];
const SPEEDS = [1.0, 1.08, 1.15, 1.22, 1.3];
const SETS = ['cafe', 'trading_floor', 'bank_vault', 'seaport_trade', 'world_map', 'outlook_city'];
const SHOTS = ['medium', 'closeup', 'board_hero', 'low_angle', 'side_3q', 'wide_set'];
const LIGHTS = ['morning', 'alert_red', 'studio_blue', 'gold_warm', 'sunrise_2027'];
const GUESTS = ['', 'neighbor', 'trader', 'captain'];
const GESTURES = ['', 'point_board', 'open_hands', 'lean_secret'];
const MOODS = ['deadpan', 'smug', 'talk', 'grin', 'shock', 'sigh', 'suspicious'];

const PILLAR_PRESETS = {
  vnindex: { set: 'trading_floor', light: 'alert_red', guest: 'trader', accent: '#ff5b4d', badge: 'VN-INDEX • DÒNG TIỀN' },
  banking_trade: { set: 'bank_vault', light: 'studio_blue', guest: 'neighbor', accent: '#4dc3ff', badge: 'NGÂN HÀNG & LÃI SUẤT' },
  import_export: { set: 'seaport_trade', light: 'studio_blue', guest: 'captain', accent: '#ff8a4d', badge: 'XUẤT NHẬP KHẨU' },
  tariffs: { set: 'world_map', light: 'studio_blue', guest: '', accent: '#7cf29c', badge: 'THUẾ QUAN & THƯƠNG MẠI' },
  geopolitics_vn: { set: 'world_map', light: 'gold_warm', guest: 'captain', accent: '#ffd400', badge: 'ĐỊA CHÍNH TRỊ → VN' },
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.glb': 'model/gltf-binary',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data, null, 2);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendError(res, status, message, extra = {}) {
  sendJson(res, status, { ok: false, error: message, ...extra });
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > 8 * 1024 * 1024) {
        reject(new Error('Body quá lớn (>8MB)'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('JSON không hợp lệ'));
      }
    });
    req.on('error', reject);
  });
}

function safeId(raw, fallback = '') {
  const s = String(raw || '').trim();
  if (!s) return fallback;
  if (!/^[a-zA-Z0-9._-]+$/.test(s) || s.includes('..')) {
    throw new Error(`Mã định danh không hợp lệ: ${s}`);
  }
  return s;
}

function slugifyId(str, idx = 1) {
  const s = String(str || '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28);
  return s || `news_${idx}`;
}

function loadSettings() {
  const defaults = {
    geminiApiKey: '',
    geminiModel: 'gemini-2.5-flash',
    defaultVoice: 'Minh Đức',
    defaultSpeed: 1.15,
  };
  try {
    if (fs.existsSync(SETTINGS_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8'));
      return { ...defaults, ...parsed };
    }
  } catch {}
  return defaults;
}

function saveSettings(next) {
  fs.writeFileSync(SETTINGS_PATH, JSON.stringify(next, null, 2) + '\n', 'utf8');
}

function maskKey(key) {
  const s = String(key || '').trim();
  if (!s) return '';
  if (s.length <= 8) return '****';
  return `${s.slice(0, 4)}••••${s.slice(-4)}`;
}

function loadGlossary() {
  const p = path.join(CONFIG_DIR, 'tts_glossary.json');
  try {
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {}
  return {};
}

function detectAbbreviations(text, glossary) {
  if (!text) return [];
  const found = [];
  const abbrs = Object.keys(glossary || {});
  if (!abbrs.length) return found;
  for (const abbr of abbrs) {
    const escaped = abbr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<![0-9A-Za-zÀ-ỹ])${escaped}(?![0-9A-Za-zÀ-ỹ])`);
    if (re.test(text)) found.push(abbr);
  }
  if (/(?<![0-9A-Za-zÀ-ỹ])USD\/VND(?![0-9A-Za-zÀ-ỹ])/.test(text) && !found.includes('USD/VND')) {
    found.push('USD/VND');
  }
  return found;
}

function computeEpisodeStats(ep, episodeId, glossary) {
  const lines = ep?.script?.lines || [];
  const scenes = ep?.scenes || [];
  const fullVo = lines.map((l) => String(l.vo || '')).join(' ').trim();
  const wordCount = fullVo ? fullVo.split(/\s+/).filter(Boolean).length : 0;
  const abbreviationsFound = [];
  const linesWithAbbr = [];
  for (const l of lines) {
    const hits = detectAbbreviations(l.vo || '', glossary);
    if (hits.length) {
      linesWithAbbr.push({ id: l.id, abbrs: hits });
      for (const h of hits) {
        if (!abbreviationsFound.includes(h)) abbreviationsFound.push(h);
      }
    }
  }
  const photoStatus = {};
  const spokenScenes = scenes.filter((s) => s.type !== 'intro' && s.type !== 'outro_card');
  let photosReady = 0;
  for (const sc of scenes) {
    const relImg = path.join('content', 'images', episodeId, `${sc.id}.jpg`);
    const absImg = path.join(PROJECT_ROOT, relImg);
    const exists = fs.existsSync(absImg) && fs.statSync(absImg).size > 1024;
    let webPath = exists ? `/${relImg.replace(/\\/g, '/')}` : null;
    if (!webPath && sc.art) {
      const candidate = String(sc.art).replace(/^\.\.\//, '/');
      if (candidate.startsWith('/content/')) {
        const candAbs = path.join(PROJECT_ROOT, candidate.slice(1));
        if (fs.existsSync(candAbs)) webPath = candidate;
      }
    }
    const isBumper = sc.type === 'intro' || sc.type === 'outro_card';
    if (!isBumper && webPath) photosReady += 1;
    photoStatus[sc.id] = { exists: Boolean(webPath), webPath, localPath: absImg };
  }
  const settings = loadSettings();
  const baseWps = 3.89; // Empirical VieNeu speech rate at 1.0x
  const estSpokenSec = wordCount / (baseWps * (Number(settings.defaultSpeed) || 1.15));
  const introSec = Number(scenes.find((s) => s.type === 'intro')?.duration || 2.2);
  const outroSec = Number(scenes.find((s) => s.type === 'outro_card')?.duration || 2.8);
  const estDuration = Math.round(estSpokenSec + introSec + outroSec);
  const disclaimerText = `${ep?.note || ''} ${ep?.disclaimer || ''} ${fullVo}`.toLowerCase();
  const hasDisclaimer = disclaimerText.includes('không phải lời khuyên đầu tư') || disclaimerText.includes('thông tin tham khảo');

  return {
    wordCount,
    sceneCount: scenes.length,
    spokenSceneCount: spokenScenes.length,
    photosReady,
    photoStatus,
    abbreviationsFound,
    linesWithAbbr,
    estDuration,
    estFrames: estDuration * 30,
    hasDisclaimer,
  };
}

function listEpisodes() {
  if (!fs.existsSync(CONTENT_DIR)) return [];
  return fs.readdirSync(CONTENT_DIR)
    .filter((f) => f.endsWith('.json') && f !== '_synced.json')
    .sort()
    .reverse()
    .map((f) => f.slice(0, -5));
}

function listDigests() {
  if (!fs.existsSync(DIGEST_DIR)) return [];
  return fs.readdirSync(DIGEST_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .reverse()
    .map((f) => f.slice(0, -5));
}

async function getGitInfo() {
  try {
    const [br, log, st] = await Promise.all([
      execFileAsync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: PROJECT_ROOT }),
      execFileAsync('git', ['log', '-1', '--pretty=%h %s'], { cwd: PROJECT_ROOT }),
      execFileAsync('git', ['status', '--porcelain'], { cwd: PROJECT_ROOT }),
    ]);
    const dirtyLines = st.stdout.split('\n').map((l) => l.trim()).filter(Boolean);
    return {
      branch: br.stdout.trim(),
      latestCommit: log.stdout.trim(),
      dirtyCount: dirtyLines.length,
      dirtyFiles: dirtyLines.slice(0, 20),
    };
  } catch (err) {
    return { branch: 'unknown', latestCommit: '', dirtyCount: 0, error: err.message };
  }
}

async function fetchImageForScene(episodeId, sceneId, candidateUrls) {
  const urls = (Array.isArray(candidateUrls) ? candidateUrls : [candidateUrls])
    .map((u) => String(u || '').trim())
    .filter((u) => u.startsWith('http://') || u.startsWith('https://'));
  const outDir = path.join(IMAGES_DIR, episodeId);
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, `${sceneId}.jpg`);
  const relWeb = `/content/images/${episodeId}/${sceneId}.jpg`;

  let lastErr = 'Không có URL ảnh hợp lệ';
  for (const url of urls) {
    try {
      await execFileAsync(
        'python3',
        ['tools/collect_news.py', '--fetch-image', url, '--save', outPath],
        { cwd: PROJECT_ROOT, timeout: 25000 }
      );
      if (fs.existsSync(outPath) && fs.statSync(outPath).size > 1024) {
        return { ok: true, sceneId, url, localPath: outPath, webPath: relWeb };
      }
    } catch (err) {
      lastErr = (err.stderr || err.stdout || err.message || '').trim().split('\n').slice(-1)[0];
    }
  }
  return { ok: false, sceneId, error: lastErr };
}

function buildScaffoldEpisode(date, items, voice, speed) {
  const cleanItems = (items || []).slice(0, 8);
  const dParts = date.split('-');
  const dayLabel = dParts.length === 3 ? `${dParts[2]}/${dParts[1]}` : date;
  const lines = [
    {
      id: 'hook',
      vo: `Sáng ${dayLabel}, rót ly trà đá nghe kỹ chút nha anh em, hôm nay có ${cleanItems.length} tin kinh tế lớn đụng thẳng tới ví tiền người Việt.`,
    },
  ];

  const scenes = [
    {
      id: 'intro',
      type: 'intro',
      duration: 2.2,
      set: 'cafe',
      shot: 'wide_set',
      light: 'morning',
      mood: 'grin',
      clip: 'agree',
      badge: `BẢN TIN SÂU VN • ${dayLabel}`,
      headline: 'KINH TẾ VIỆT NAM TOÀN CẢNH',
      bullets: cleanItems.slice(0, 3).map((it) => String(it.source || it.pillar || 'Tiêu điểm').toUpperCase()),
      accent: '#ffd400',
      cam: [[0.0, 1.62, 4.05], [0.0, 1.52, -0.45], 45],
    },
    {
      id: 'hook',
      start: 0,
      end: 9.0,
      set: 'cafe',
      shot: 'low_angle',
      light: 'morning',
      guest: 'neighbor',
      guest_mood: 'grin',
      guest_clip: 'agree',
      gesture: 'open_hands',
      mood: 'smug',
      clip: 'agree',
      badge: `BẢN TIN SÂU ${dayLabel}`,
      headline: `${cleanItems.length} CHUYỆN NÓNG KINH TẾ VIỆT NAM`,
      bullets: cleanItems.slice(0, 2).map((it) => String(it.title || '').slice(0, 48)),
      accent: '#ffd400',
      art_credit: 'Ảnh minh họa',
      art_prompt: 'Morning Vietnamese sidewalk iced tea glass with lime and folded newspaper on wooden stool, golden sunrise over Ho Chi Minh City skyline, no text',
      cam: [[0.0, 1.62, 4.05], [0.0, 1.52, -0.45], 45],
    },
  ];

  const imageTasks = [];
  const usedSets = ['cafe'];
  const shotCycle = ['closeup', 'board_hero', 'side_3q', 'medium', 'low_angle', 'wide_set'];

  cleanItems.forEach((it, idx) => {
    const pillar = it.pillar || 'vnindex';
    const preset = PILLAR_PRESETS[pillar] || PILLAR_PRESETS.vnindex;
    const sid = `${pillar}_${slugifyId(it.title, idx + 1)}`;
    const shot = shotCycle[idx % shotCycle.length];
    const source = it.source || 'Báo chí';
    const summary = String(it.summary || it.title || '').trim();
    const title = String(it.title || `Tin số ${idx + 1}`).trim();
    const voText = `${title}. ${summary} Điểm mấu chốt anh em cần theo dõi là tác động trực tiếp tới chi phí, lãi suất và dòng tiền trong nước.`;

    lines.push({ id: sid, vo: voText });

    const scObj = {
      id: sid,
      start: 9 + idx * 14,
      end: 9 + (idx + 1) * 14,
      set: preset.set,
      shot,
      light: preset.light,
      gesture: idx % 2 === 0 ? 'point_board' : 'open_hands',
      mood: idx % 3 === 0 ? 'shock' : idx % 3 === 1 ? 'talk' : 'suspicious',
      clip: idx % 2 === 0 ? 'headShake' : 'agree',
      badge: `${preset.badge}`,
      headline: title.toUpperCase().slice(0, 62),
      bullets: [
        summary.slice(0, 56) || 'Diễn biến đáng chú ý trong phiên',
        `Nguồn tham khảo: ${source}`,
      ],
      accent: preset.accent,
      art_credit: `Ảnh: ${source}`,
      art_prompt: `Editorial illustration representing ${title}, clean bold lighting, no text`,
      flow_arrows: ['Diễn biến', 'Nguyên nhân', 'Ví tiền VN'],
      cam: [[idx % 2 === 0 ? -0.24 : 0.24, 1.54, 3.72], [0.0, 1.50, -0.45], 44],
    };
    if (preset.guest && idx % 2 === 0) {
      scObj.guest = preset.guest;
      scObj.guest_mood = 'suspicious';
      scObj.guest_clip = 'idle';
    }
    if (preset.set === 'world_map') {
      scObj.map_routes = [
        ['US', 'CN', '#ffd400', 'Thương mại'],
        ['CN', 'VN', '#7cf29c', 'Chuỗi cung ứng'],
        ['VN', 'US', '#4dc3ff', 'XNK Việt Nam'],
      ];
    }
    if (shot === 'closeup') scObj.impact = true;
    scenes.push(scObj);
    usedSets.push(preset.set);

    if (it.image_url || it.url) {
      imageTasks.push({ sceneId: sid, urls: [it.image_url, it.url].filter(Boolean) });
    }
  });

  lines.push({
    id: 'outro',
    vo: 'Anh em đang quan tâm nhất tới tin nào hôm nay? Bình luận góc nhìn bên dưới nha, sáng mai ngồi trà đá bàn tiếp!',
  });
  const endT = 9 + cleanItems.length * 14;
  scenes.push({
    id: 'outro',
    start: endT,
    end: endT + 10,
    set: 'cafe',
    shot: 'medium',
    light: 'morning',
    guest: 'neighbor',
    guest_mood: 'grin',
    guest_clip: 'agree',
    gesture: 'open_hands',
    mood: 'grin',
    clip: 'agree',
    badge: 'TRÀ ĐÁ BÌNH LUẬN',
    headline: 'BẠN QUAN TÂM TIN NÀO NHẤT HÔM NAY?',
    bullets: ['Bình luận góc nhìn của bạn bên dưới', 'Follow nghe bản tin sâu VN mỗi sáng'],
    accent: '#ffd400',
    art_credit: 'Ảnh minh họa',
    art_prompt: 'Bright morning Saigon cafe table with iced tea glasses and sunlit buildings skyline, no text',
    cam: [[0.0, 1.58, 4.08], [0.0, 1.52, -0.45], 45],
  });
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
    badge: 'TRÀ ĐÁ KINH TẾ',
    headline: 'BẠN CHỌN GÓC NHÌN NÀO?',
    bullets: ['Bình luận góc nhìn của bạn bên dưới', 'Follow nghe bản tin sâu VN mỗi sáng'],
    accent: '#ffd400',
    cam: [[0.0, 1.58, 4.08], [0.0, 1.52, -0.45], 45],
  });

  const episode = {
    id: date,
    show_title: 'TRÀ ĐÁ KINH TẾ',
    title: `Bản tin sâu VN ${dayLabel}: ${cleanItems.map((i) => i.pillar).filter((v, i, a) => a.indexOf(v) === i).join(', ')}`,
    note: `Tổng hợp từ ${cleanItems.length} tin ngày ${dayLabel} (${[...new Set(cleanItems.map((i) => i.source).filter(Boolean))].join(', ')}) — kiểm tra lại số liệu trước khi đăng. Thông tin tham khảo, không phải lời khuyên đầu tư.`,
    topic: cleanItems[0]?.pillar || 'vnindex',
    voice: voice || 'Minh Đức',
    speed: Number(speed || 1.15),
    fps: 30,
    duration: endT + 12.8,
    script: { lines },
    scenes,
  };
  return { episode, imageTasks };
}

function normalizeAiEpisode(rawEp, date, items, voice, speed) {
  const ep = rawEp && typeof rawEp === 'object' ? { ...rawEp } : {};
  ep.id = date;
  ep.show_title = ep.show_title || 'TRÀ ĐÁ KINH TẾ';
  ep.topic = ep.topic || items[0]?.pillar || 'vnindex';
  ep.voice = voice || ep.voice || 'Minh Đức';
  ep.speed = Number(speed || ep.speed || 1.15);
  ep.fps = 30;
  ep.note = ep.note || `Tổng hợp sáng ${date} — kiểm tra lại số liệu trước khi đăng. Thông tin tham khảo, không phải lời khuyên đầu tư.`;
  if (!ep.note.toLowerCase().includes('không phải lời khuyên đầu tư')) {
    ep.note += ' Thông tin tham khảo, không phải lời khuyên đầu tư.';
  }
  const lines = Array.isArray(ep?.script?.lines) ? ep.script.lines : [];
  let scenes = Array.isArray(ep.scenes) ? ep.scenes : [];
  const lineIds = new Set(lines.map((l) => l.id));
  if (!scenes.find((s) => s.type === 'intro')) {
    scenes.unshift({
      id: 'intro', type: 'intro', duration: 2.2, set: 'cafe', shot: 'wide_set', light: 'morning',
      mood: 'grin', clip: 'agree', badge: `BẢN TIN SÂU VN • ${date}`,
      headline: 'KINH TẾ VIỆT NAM TOÀN CẢNH', bullets: ['VN-Index & Dòng tiền', 'NHNN & Lãi suất', 'Thương mại & Vĩ mô'],
      accent: '#ffd400', cam: [[0, 1.62, 4.05], [0, 1.52, -0.45], 45],
    });
  }
  if (!scenes.find((s) => s.type === 'outro_card')) {
    scenes.push({
      id: 'outro_card', type: 'outro_card', duration: 2.8, set: 'cafe', shot: 'wide_set', light: 'morning',
      guest: 'neighbor', guest_mood: 'grin', mood: 'grin', clip: 'agree', badge: 'TRÀ ĐÁ KINH TẾ',
      headline: 'BẠN NGHĨ SAO VỀ DIỄN BIẾN NÀY?', bullets: ['Bình luận góc nhìn bên dưới', 'Follow nghe bản tin sâu VN mỗi sáng'],
      accent: '#ffd400', cam: [[0, 1.58, 4.08], [0, 1.52, -0.45], 45],
    });
  }
  // Ensure every spoken line has a matching scene & valid enum values
  scenes = scenes.map((sc, i) => {
    const out = { ...sc };
    if (!out.id) out.id = `scene_${i}`;
    if (!SETS.includes(out.set)) out.set = 'cafe';
    if (!SHOTS.includes(out.shot)) out.shot = 'medium';
    if (!LIGHTS.includes(out.light)) out.light = 'morning';
    if (!MOODS.includes(out.mood)) out.mood = 'talk';
    if (out.guest && !GUESTS.includes(out.guest)) delete out.guest;
    if (out.gesture && !GESTURES.includes(out.gesture)) delete out.gesture;
    if (!Array.isArray(out.cam) || out.cam.length !== 3) out.cam = [[0, 1.56, 3.8], [0, 1.5, -0.45], 44];
    if (Array.isArray(out.flow_arrows)) {
      out.flow_arrows = out.flow_arrows.slice(0, 3).map((x) => String(x).replace(/⇄/g, ' – ').replace(/↔/g, ' – '));
    }
    return out;
  });
  for (const ln of lines) {
    if (!scenes.some((s) => s.id === ln.id)) {
      scenes.splice(Math.max(1, scenes.length - 1), 0, {
        id: ln.id, start: 0, end: 12, set: 'cafe', shot: 'medium', light: 'morning',
        mood: 'talk', clip: 'agree', badge: 'TIN NÓNG VN', headline: String(ln.vo || '').slice(0, 56).toUpperCase(),
        bullets: ['Thông tin tham khảo'], accent: '#ffd400', cam: [[0, 1.56, 3.8], [0, 1.5, -0.45], 44],
      });
    }
  }
  // Keep only non-bumper scenes in sync
  ep.script = { lines: lines.filter((l) => l && l.id && l.vo && lineIds.has(l.id)) };
  ep.scenes = scenes;
  return ep;
}

function updateColabNotebookDefaults({ episodeId, voice, speed }) {
  if (!fs.existsSync(COLAB_NB_PATH)) return false;
  const nb = JSON.parse(fs.readFileSync(COLAB_NB_PATH, 'utf8'));
  const cell1 = nb.cells?.find((c) => c.cell_type === 'code' && (c.source || []).some((l) => l.includes('EPISODE_ID =')));
  if (!cell1) return false;
  cell1.source = cell1.source.map((line) => {
    if (episodeId && line.startsWith('EPISODE_ID = ')) {
      return `EPISODE_ID = "${episodeId}" #@param {type:"string"}\n`;
    }
    if (voice && line.startsWith('VOICE_PRESET = ')) {
      return `VOICE_PRESET = "${voice}" #@param ["Minh Đức", "Minh Triết", "Minh Quân", "Mai Anh", "Thùy Dung", "Adam bựa"] {allow-input: true}\n`;
    }
    if (speed && line.startsWith('SPEECH_SPEED = ')) {
      return `SPEECH_SPEED = ${Number(speed)} #@param [1.0, 1.08, 1.15, 1.22, 1.3] {type:"raw"}\n`;
    }
    return line;
  });
  fs.writeFileSync(COLAB_NB_PATH, JSON.stringify(nb, null, 2) + '\n', 'utf8');
  return true;
}

async function handleApi(req, res, urlObj) {
  const pathname = urlObj.pathname;
  const method = req.method || 'GET';

  if (method === 'GET' && pathname === '/api/status') {
    const settings = loadSettings();
    const git = await getGitInfo();
    const engineReady = fs.existsSync(path.join(ENGINE_DIR, 'assets', 'rigs', 'Xbot.glb'))
      && fs.existsSync(path.join(ENGINE_DIR, 'node_modules', 'three'));
    return sendJson(res, 200, {
      ok: true,
      git,
      episodes: listEpisodes(),
      digests: listDigests(),
      engineReady,
      antigravityConnected: Boolean(process.env.ANTIGRAVITY_LS_ADDRESS && process.env.ANTIGRAVITY_CSRF_TOKEN),
      geminiConfigured: Boolean(settings.geminiApiKey || process.env.GEMINI_API_KEY),
      keyHint: maskKey(settings.geminiApiKey || process.env.GEMINI_API_KEY || ''),
      geminiModel: settings.geminiModel || 'gemini-2.5-flash',
      defaultVoice: settings.defaultVoice || 'Minh Đức',
      defaultSpeed: Number(settings.defaultSpeed || 1.15),
      voices: VOICES,
      speeds: SPEEDS,
      sets: SETS,
      shots: SHOTS,
      lights: LIGHTS,
      guests: GUESTS,
      gestures: GESTURES,
      moods: MOODS,
      colabUrl: COLAB_URL,
      driveUrl: DRIVE_URL,
      glossary: loadGlossary(),
    });
  }

  if (method === 'POST' && pathname === '/api/settings') {
    const body = await readJsonBody(req);
    const cur = loadSettings();
    if (body.clearGeminiKey === true) {
      cur.geminiApiKey = '';
    } else if (typeof body.geminiApiKey === 'string' && body.geminiApiKey.trim()) {
      cur.geminiApiKey = body.geminiApiKey.trim();
    }
    if (typeof body.geminiModel === 'string' && body.geminiModel.trim()) {
      cur.geminiModel = body.geminiModel.trim();
    }
    if (typeof body.defaultVoice === 'string' && body.defaultVoice.trim()) {
      cur.defaultVoice = body.defaultVoice.trim();
    }
    if (body.defaultSpeed !== undefined) {
      const sp = Number(body.defaultSpeed);
      if (sp >= 0.75 && sp <= 1.5) cur.defaultSpeed = sp;
    }
    saveSettings(cur);
    return sendJson(res, 200, {
      ok: true,
      geminiConfigured: Boolean(cur.geminiApiKey || process.env.GEMINI_API_KEY),
      keyHint: maskKey(cur.geminiApiKey || process.env.GEMINI_API_KEY || ''),
      geminiModel: cur.geminiModel,
      defaultVoice: cur.defaultVoice,
      defaultSpeed: cur.defaultSpeed,
    });
  }

  if (method === 'POST' && pathname === '/api/collect') {
    const body = await readJsonBody(req);
    const date = safeId(body.date, new Date().toISOString().slice(0, 10));
    const limit = Math.max(5, Math.min(40, Number(body.limit || 20)));
    fs.mkdirSync(DIGEST_DIR, { recursive: true });
    const outPath = path.join(DIGEST_DIR, `${date}.json`);
    const { stdout, stderr } = await execFileAsync(
      'python3',
      ['tools/collect_news.py', '--limit', String(limit), '--out', outPath],
      { cwd: PROJECT_ROOT, timeout: 60000 }
    );
    const digest = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    return sendJson(res, 200, { ok: true, date, digest, log: (stdout + '\n' + stderr).trim() });
  }

  if (method === 'GET' && pathname.startsWith('/api/digest/')) {
    const date = safeId(decodeURIComponent(pathname.slice('/api/digest/'.length)));
    const p = path.join(DIGEST_DIR, `${date}.json`);
    if (!fs.existsSync(p)) return sendError(res, 404, `Chưa có digest ngày ${date}. Bấm "Cào 20 tin mới" trước nhé.`);
    const digest = JSON.parse(fs.readFileSync(p, 'utf8'));
    return sendJson(res, 200, { ok: true, date, digest });
  }

  if (method === 'GET' && pathname.startsWith('/api/episode/')) {
    const id = safeId(decodeURIComponent(pathname.slice('/api/episode/'.length)));
    const p = path.join(CONTENT_DIR, `${id}.json`);
    if (!fs.existsSync(p)) return sendError(res, 404, `Không tìm thấy episode ${id}`);
    const episode = JSON.parse(fs.readFileSync(p, 'utf8'));
    const stats = computeEpisodeStats(episode, id, loadGlossary());
    return sendJson(res, 200, { ok: true, id, episode, stats });
  }

  if (method === 'PUT' && pathname.startsWith('/api/episode/')) {
    const id = safeId(decodeURIComponent(pathname.slice('/api/episode/'.length)));
    const body = await readJsonBody(req);
    const ep = body.episode || body;
    if (!ep || typeof ep !== 'object' || !ep.script || !Array.isArray(ep.script.lines) || !Array.isArray(ep.scenes)) {
      return sendError(res, 400, 'Cấu trúc episode JSON thiếu script.lines hoặc scenes[]');
    }
    ep.id = id;
    const p = path.join(CONTENT_DIR, `${id}.json`);
    fs.writeFileSync(p, JSON.stringify(ep, null, 2) + '\n', 'utf8');
    const stats = computeEpisodeStats(ep, id, loadGlossary());
    return sendJson(res, 200, { ok: true, id, episode: ep, stats });
  }

  if (method === 'POST' && pathname === '/api/episode/scaffold') {
    const body = await readJsonBody(req);
    const date = safeId(body.date, new Date().toISOString().slice(0, 10));
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length) return sendError(res, 400, 'Chọn ít nhất 1 tin trước khi tạo kịch bản nhé.');
    const settings = loadSettings();
    const { episode, imageTasks } = buildScaffoldEpisode(
      date,
      items,
      body.voice || settings.defaultVoice,
      body.speed || settings.defaultSpeed
    );
    const imageResults = await Promise.all(
      imageTasks.map((t) => fetchImageForScene(date, t.sceneId, t.urls))
    );
    fs.writeFileSync(path.join(CONTENT_DIR, `${date}.json`), JSON.stringify(episode, null, 2) + '\n', 'utf8');
    const stats = computeEpisodeStats(episode, date, loadGlossary());
    return sendJson(res, 200, { ok: true, id: date, episode, stats, imageResults });
  }

  if (method === 'POST' && pathname === '/api/fetch-image') {
    const body = await readJsonBody(req);
    const episodeId = safeId(body.episodeId);
    const sceneId = safeId(body.sceneId);
    const url = String(body.url || '').trim();
    if (!url.startsWith('http')) return sendError(res, 400, 'URL ảnh phải bắt đầu bằng http:// hoặc https://');
    const result = await fetchImageForScene(episodeId, sceneId, [url]);
    if (!result.ok) return sendError(res, 422, `Tải ảnh thất bại: ${result.error}`, result);
    return sendJson(res, 200, result);
  }

  if (method === 'POST' && pathname === '/api/ai/generate-script') {
    const body = await readJsonBody(req);
    const provider = body.provider || 'antigravity';
    const date = safeId(body.date, new Date().toISOString().slice(0, 10));
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length) return sendError(res, 400, 'Chọn ít nhất 1 tin trước khi nhờ AI viết kịch bản nhé.');
    const settings = loadSettings();
    const voice = body.voice || settings.defaultVoice || 'Minh Đức';
    const speed = Number(body.speed || settings.defaultSpeed || 1.15);
    const extraNotes = String(body.extraNotes || '').trim();

    if (provider === 'antigravity') {
      fs.mkdirSync(REQUESTS_DIR, { recursive: true });
      const reqFile = path.join(REQUESTS_DIR, `${date}.selected.json`);
      const reqRel = `content/requests/${date}.selected.json`;
      fs.writeFileSync(reqFile, JSON.stringify({
        date,
        voice,
        speed,
        extraNotes,
        items,
        createdAt: new Date().toISOString(),
      }, null, 2) + '\n', 'utf8');

      const prompt = [
        `Hãy viết tập bản tin sâu VN News 3D Shorts cho ngày ${date} từ danh sách tin đã duyệt tại \`${reqRel}\`.`,
        `Yêu cầu bắt buộc: đọc \`RULES.md\` & \`AGENTS.md\`; giọng mặc định \`${voice}\` tốc độ \`${speed}x\`; dài ~560–640 từ tiếng Việt (10–12 cảnh ngắn); \`vo\` viết FULL tiếng Việt không viết tắt (bảng tin dùng viết tắt ngắn gọn); không phím mã cổ phiếu/không lời khuyên đầu tư; dùng đa dạng 6 set/6 shot/3 guest/callout/flow_arrows/map_routes.`,
        extraNotes ? `Góc nhìn bổ sung từ mình: ${extraNotes}` : '',
        `Sau khi ghi \`content/${date}.json\`, tải & crop ảnh báo thật về \`content/images/${date}/<scene_id>.jpg\` (dùng \`tools/collect_news.py --fetch-image\`; cảnh thiếu thì gen Nano Banana), kiểm tra JSON hợp lệ rồi báo lại để mình review trên Dashboard!`,
      ].filter(Boolean).join('\n');

      const lsAddr = process.env.ANTIGRAVITY_LS_ADDRESS;
      const csrf = process.env.ANTIGRAVITY_CSRF_TOKEN;
      if (lsAddr && csrf) {
        try {
          const payload = {
            title: `TRÀ ĐÁ KINH TẾ ${date} — Kịch bản từ Studio`,
            model: 'pro',
            tags: ['vn-news-shorts', 'studio'],
            prompt: [{ text: prompt }],
          };
          if (process.env.ANTIGRAVITY_PROJECT_ID) {
            payload.projectId = process.env.ANTIGRAVITY_PROJECT_ID;
          }
          const resp = await fetch(`http://${lsAddr}/product.v1.ConversationService/CreateConversation`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Connect-Protocol-Version': '1',
              'x-antigravity-csrf-token': csrf,
            },
            body: JSON.stringify(payload),
          });
          if (resp.ok) {
            const data = await resp.json();
            return sendJson(res, 200, {
              ok: true,
              provider: 'antigravity',
              mode: 'launched',
              conversationId: data?.conversation?.id || null,
              requestFile: reqRel,
              prompt,
            });
          }
          const errTxt = await resp.text();
          return sendJson(res, 200, {
            ok: true,
            provider: 'antigravity',
            mode: 'clipboard',
            reason: `Antigravity HTTP ${resp.status}: ${errTxt.slice(0, 140)}`,
            requestFile: reqRel,
            prompt,
          });
        } catch (err) {
          return sendJson(res, 200, {
            ok: true,
            provider: 'antigravity',
            mode: 'clipboard',
            reason: err.message,
            requestFile: reqRel,
            prompt,
          });
        }
      }
      return sendJson(res, 200, {
        ok: true,
        provider: 'antigravity',
        mode: 'clipboard',
        reason: 'Chưa phát hiện biến môi trường Antigravity LS (chạy Dashboard qua Antigravity để bắn thẳng 1 chạm).',
        requestFile: reqRel,
        prompt,
      });
    }

    // Gemini API provider
    const apiKey = settings.geminiApiKey || process.env.GEMINI_API_KEY || '';
    if (!apiKey) {
      return sendError(res, 400, 'Chưa cài Gemini API Key. Mở ⚙️ Cài đặt AI góc trên phải để dán key nhé (hoặc dùng nút Gửi sang Antigravity miễn phí!).');
    }
    const model = settings.geminiModel || 'gemini-2.5-flash';
    const systemPrompt = `Bạn là biên tập viên trưởng kênh TikTok tin tức kinh tế Việt Nam "TRÀ ĐÁ KINH TẾ" (MC nam Việt Nam đời thường, dẫn dắt kiểu bản tin chuyên nghiệp nhưng dễ hiểu).
Trả về DUY NHẤT 1 JSON hợp lệ khớp schema episode của repo vn-news-shorts:
- id: "${date}", show_title: "TRÀ ĐÁ KINH TẾ", title, note (kèm câu "Thông tin tham khảo, không phải lời khuyên đầu tư."), topic, fps: 30, duration.
- script.lines: mảng { "id": "...", "vo": "..." } cho các cảnh spoken (KHÔNG gồm intro/outro_card).
  - Tổng độ dài ~560-640 từ tiếng Việt (đủ sâu cho video ~2.5 phút tốc độ ${speed}x).
  - Mỗi tin có 3 lớp: Số liệu -> Nguyên nhân -> Tác động tới ví tiền người Việt.
  - CẤM dùng chữ viết tắt trong "vo" (phải viết đầy đủ: Ngân hàng Nhà nước, Ngân hàng Trung ương, xuất nhập khẩu, bất động sản, chứng khoán, Cục Dự trữ Liên bang Mỹ, tổng sản phẩm quốc nội, đô la Mỹ...).
  - CẤM phím mã cổ phiếu hoặc khuyên mua/bán.
- scenes: mảng gồm intro (type:"intro", duration:2.2), hook, 8-10 cảnh tin (khớp 1-1 id với script.lines), outro, outro_card (type:"outro_card", duration:2.8).
  - Mỗi scene chọn đa dạng: set (${SETS.join('|')}), shot (${SHOTS.join('|')}), light (${LIGHTS.join('|')}), guest (${GUESTS.filter(Boolean).join('|')}), gesture (${GESTURES.filter(Boolean).join('|')}), mood (${MOODS.join('|')}), clip ("agree"|"headShake"|"idle"), badge, headline (ngắn gọn, có thể viết tắt), bullets (2 dòng ngắn), accent (hex), art_credit ("Ảnh: <Nguồn>" hoặc "Ảnh minh họa"), art_prompt (tiếng Anh, 1 ẩn dụ trực quan cụ thể, no text), callout ({value, label, trend:"up"|"down"|"neutral"}), flow_arrows (mảng 3 bước ngắn KHÔNG dùng ký tự ⇄), source_item_index (0-based chỉ về tin đầu vào tương ứng để server tự tải ảnh thật), cam ([[x,y,z],[tx,ty,tz],fov]).
  - Nếu set === "world_map", thêm map_routes: [["US","CN","#ffd400","..."],["CN","VN","#7cf29c","..."]].`;

    const userPrompt = `Ngày: ${date}\nGiọng đọc: ${voice} (${speed}x)\n${extraNotes ? `Ghi chú góc nhìn: ${extraNotes}\n` : ''}\nDanh sách tin đã duyệt:\n${JSON.stringify(items.map((it, idx) => ({
      index: idx,
      source: it.source,
      pillar: it.pillar,
      title: it.title,
      summary: it.summary,
      url: it.url,
    })), null, 2)}`;

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const gResp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.7 },
      }),
    });
    if (!gResp.ok) {
      const errBody = await gResp.text();
      return sendError(res, gResp.status, `Gemini API lỗi (${gResp.status}): ${errBody.slice(0, 260)}`);
    }
    const gData = await gResp.json();
    const rawTxt = gData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    if (!rawTxt) return sendError(res, 502, 'Gemini không trả nội dung JSON.');
    let parsedEp;
    try {
      const cleaned = rawTxt.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      parsedEp = JSON.parse(cleaned);
    } catch {
      return sendError(res, 502, 'Không parse được JSON trả về từ Gemini.');
    }

    const episode = normalizeAiEpisode(parsedEp, date, items, voice, speed);
    // Download real photos for scenes that match source_item_index
    const imageJobs = [];
    for (const sc of episode.scenes) {
      if (sc.type === 'intro' || sc.type === 'outro_card') continue;
      const idx = typeof sc.source_item_index === 'number' ? sc.source_item_index : -1;
      if (idx >= 0 && items[idx] && (items[idx].image_url || items[idx].url)) {
        imageJobs.push({ sceneId: sc.id, urls: [items[idx].image_url, items[idx].url].filter(Boolean) });
        if (!sc.art_credit || sc.art_credit === 'Ảnh minh họa') {
          sc.art_credit = `Ảnh: ${items[idx].source || 'Báo chí'}`;
        }
      }
      delete sc.source_item_index;
    }
    const imageResults = await Promise.all(
      imageJobs.map((j) => fetchImageForScene(date, j.sceneId, j.urls))
    );
    fs.writeFileSync(path.join(CONTENT_DIR, `${date}.json`), JSON.stringify(episode, null, 2) + '\n', 'utf8');
    const stats = computeEpisodeStats(episode, date, loadGlossary());
    return sendJson(res, 200, { ok: true, provider: 'gemini', model, id: date, episode, stats, imageResults });
  }

  if (method === 'POST' && pathname === '/api/publish') {
    const body = await readJsonBody(req);
    const episodeId = safeId(body.episodeId);
    const settings = loadSettings();
    const voice = body.voice || settings.defaultVoice || 'Minh Đức';
    const speed = Number(body.speed || settings.defaultSpeed || 1.15);
    const updateNb = body.updateColabDefaults !== false;
    const commitMsg = String(body.commitMessage || `content(${episodeId}): update episode via Studio Dashboard`).trim();

    const toStage = [];
    const epRel = path.join('content', `${episodeId}.json`);
    if (fs.existsSync(path.join(PROJECT_ROOT, epRel))) toStage.push(epRel);
    const imgRel = path.join('content', 'images', episodeId);
    if (fs.existsSync(path.join(PROJECT_ROOT, imgRel))) toStage.push(imgRel);
    const digRel = path.join('content', 'digest', `${episodeId}.json`);
    if (fs.existsSync(path.join(PROJECT_ROOT, digRel))) toStage.push(digRel);

    if (updateNb && updateColabNotebookDefaults({ episodeId, voice, speed })) {
      toStage.push(path.join('colab', 'render_colab.ipynb'));
    }
    if (!toStage.length) return sendError(res, 400, `Không có file nào để xuất bản cho episode ${episodeId}.`);

    await execFileAsync('git', ['add', '--', ...toStage], { cwd: PROJECT_ROOT });
    let commitOutput = 'Không có thay đổi mới để commit.';
    let committed = false;
    try {
      const c = await execFileAsync('git', ['commit', '-m', commitMsg], { cwd: PROJECT_ROOT });
      commitOutput = (c.stdout + '\n' + c.stderr).trim();
      committed = true;
    } catch (err) {
      const msg = (err.stdout || '') + '\n' + (err.stderr || '');
      if (!msg.includes('nothing to commit')) throw err;
    }

    const push = await execFileAsync('git', ['push', 'origin', 'main'], { cwd: PROJECT_ROOT, timeout: 45000 });
    const hashRes = await execFileAsync('git', ['rev-parse', '--short', 'HEAD'], { cwd: PROJECT_ROOT });
    return sendJson(res, 200, {
      ok: true,
      committed,
      pushed: true,
      commitHash: hashRes.stdout.trim(),
      output: [commitOutput, (push.stdout + '\n' + push.stderr).trim()].filter(Boolean).join('\n'),
      colabUrl: COLAB_URL,
      driveUrl: DRIVE_URL,
    });
  }

  if (method === 'GET' && pathname.startsWith('/api/drive/outputs/')) {
    const id = safeId(decodeURIComponent(pathname.slice('/api/drive/outputs/'.length)));
    try {
      const search = await execFileAsync(
        'gdrive',
        ['readonly', 'search', '--name-exact', id, '--json'],
        { cwd: PROJECT_ROOT, timeout: 15000 }
      );
      const folders = JSON.parse(search.stdout || '[]').filter((f) => f.mimeType === 'application/vnd.google-apps.folder');
      if (!folders.length) {
        return sendJson(res, 200, { ok: true, found: false, files: [], message: `Chưa thấy thư mục ${id} trên Google Drive.` });
      }
      const folder = folders[0];
      const ls = await execFileAsync('gdrive', ['readonly', 'ls', folder.id, '--json'], { cwd: PROJECT_ROOT, timeout: 15000 });
      const files = JSON.parse(ls.stdout || '[]');
      return sendJson(res, 200, {
        ok: true,
        found: true,
        folderId: folder.id,
        folderUrl: folder.webViewLink || DRIVE_URL,
        files,
      });
    } catch (err) {
      return sendError(res, 502, `Không kiểm tra được Drive (kiểm tra gdrive CLI): ${err.message}`);
    }
  }

  return sendError(res, 404, `Không tìm thấy API: ${method} ${pathname}`);
}

function serveStatic(res, reqPath) {
  let targetFile = null;
  const decoded = decodeURIComponent(reqPath.split('?')[0]);

  if (decoded === '/' || decoded === '/index.html') {
    targetFile = path.join(DASHBOARD_DIR, 'index.html');
  } else if (decoded.startsWith('/content/')) {
    targetFile = path.join(PROJECT_ROOT, decoded.slice(1));
  } else if (decoded.startsWith('/config/')) {
    targetFile = path.join(PROJECT_ROOT, decoded.slice(1));
  } else if (decoded.startsWith('/engine/')) {
    targetFile = path.join(PROJECT_ROOT, decoded.slice(1));
  } else {
    targetFile = path.join(DASHBOARD_DIR, decoded.replace(/^\/+/, ''));
  }

  const resolved = path.resolve(targetFile);
  if (!resolved.startsWith(PROJECT_ROOT + path.sep) || !fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Not found');
  }
  const ext = path.extname(resolved).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.jpg' || ext === '.png' ? 'no-cache' : 'no-store',
  });
  fs.createReadStream(resolved).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url || '/', `http://${HOST}:${PORT}`);
    if (urlObj.pathname.startsWith('/api/')) {
      return await handleApi(req, res, urlObj);
    }
    return serveStatic(res, urlObj.pathname);
  } catch (err) {
    console.error('[Studio Error]', err);
    if (!res.headersSent) sendError(res, 500, err.message || 'Lỗi server nội bộ');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`\n🎬 TRÀ ĐÁ KINH TẾ — Local Studio Dashboard`);
  console.log(`   URL: http://${HOST}:${PORT}`);
  console.log(`   Antigravity LS: ${process.env.ANTIGRAVITY_LS_ADDRESS ? 'CONNECTED' : 'standalone (clipboard mode)'}`);
  console.log(`   Root: ${PROJECT_ROOT}\n`);
});
