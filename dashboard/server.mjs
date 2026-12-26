#!/usr/bin/env node
// Local zero-dependency News Review & Video Studio Dashboard for VN News 3D Shorts.
// Run via: bash scripts/studio.sh   (or node dashboard/server.mjs)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { createJobManager, isColabCliInstalled, resolveColabBin } from './jobs.mjs';
import { getYouTubeAuthUrl, exchangeYouTubeCode } from '../tools/publish_youtube.mjs';
import { getTikTokAuthUrl, exchangeTikTokCode } from '../tools/publish_tiktok.mjs';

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
    ghToken: '',
    hfToken: '',
    youtubeClientId: '',
    youtubeClientSecret: '',
    youtubeRefreshToken: '',
    tiktokClientKey: '',
    tiktokClientSecret: '',
    tiktokAccessToken: '',
    tiktokRefreshToken: '',
    tiktokOpenId: '',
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

function expandTextWithGlossary(text, glossary) {
  if (!text) return '';
  let out = String(text).replace(/(?<![0-9A-Za-zÀ-ỹ])USD\/VND(?![0-9A-Za-zÀ-ỹ])/g, 'đô la Mỹ trên Việt Nam đồng');
  const keys = Object.keys(glossary || {}).sort((a, b) => b.length - a.length);
  for (const abbr of keys) {
    const escaped = abbr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<![0-9A-Za-zÀ-ỹ])${escaped}(?![0-9A-Za-zÀ-ỹ])`, 'g');
    out = out.replace(re, glossary[abbr]);
  }
  return out;
}

function parseColabDefaults() {
  const out = {};
  try {
    if (!fs.existsSync(COLAB_NB_PATH)) return out;
    const nb = JSON.parse(fs.readFileSync(COLAB_NB_PATH, 'utf8'));
    const cell1 = nb.cells?.find((c) => c.cell_type === 'code' && (c.source || []).some((l) => l.includes('EPISODE_ID =')));
    if (!cell1) return out;
    for (const line of cell1.source || []) {
      const m = line.match(/^(EPISODE_ID|VOICE_PRESET|SPEECH_SPEED|RENDER_WORKERS|WHISPER_MODEL|BOARD_IMAGE_MODEL)\s*=\s*(.+?)(?:\s*#@param|$)/);
      if (m) out[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
    }
  } catch {}
  return out;
}

async function runPipelineHealth() {
  const settings = loadSettings();
  const checks = [];

  const runProbe = async (cmd, args, timeout = 8000) => {
    try {
      const { stdout, stderr } = await execFileAsync(cmd, args, { cwd: PROJECT_ROOT, timeout });
      return { ok: true, out: (stdout || stderr || '').trim() };
    } catch (err) {
      return { ok: false, out: (err.stdout || err.stderr || err.message || '').trim() };
    }
  };

  const [pyRes, ffRes, fpRes, gitRes, gdriveVerRes, gdriveQuotaRes, ignoreRes] = await Promise.all([
    runProbe('python3', ['--version']),
    runProbe('ffmpeg', ['-version']),
    runProbe('ffprobe', ['-version']),
    getGitInfo(),
    runProbe('gdrive', ['--version']),
    runProbe('gdrive', ['readonly', 'quota'], 12000),
    runProbe('git', ['check-ignore', '.env.studio.json']),
  ]);
  const originRes = await runProbe('git', ['remote', 'get-url', 'origin']);

  checks.push({
    id: 'runtime_node_py',
    label: 'Node.js & Python Runtime',
    status: pyRes.ok ? 'ok' : 'fail',
    summary: `Node ${process.version} • ${pyRes.ok ? pyRes.out.split('\n')[0] : 'Thiếu Python3'}`,
    detail: pyRes.ok ? 'Sẵn sàng chạy server & công cụ Python.' : pyRes.out,
  });

  const ffLine = ffRes.ok ? ffRes.out.split('\n')[0].replace(/Copyright.*$/i, '').trim() : 'Thiếu ffmpeg';
  const fpOk = fpRes.ok;
  checks.push({
    id: 'ffmpeg_suite',
    label: 'FFmpeg & FFprobe',
    status: ffRes.ok && fpOk ? 'ok' : 'fail',
    summary: ffRes.ok && fpOk ? ffLine : 'Thiếu ffmpeg/ffprobe để crop ảnh 896×448',
    detail: fpOk ? 'FFprobe kiểm tra kích thước ảnh & codec MP4 sẵn sàng.' : fpRes.out,
  });

  checks.push({
    id: 'git_repo',
    label: 'Git Repository & Remote',
    status: gitRes.error ? 'fail' : gitRes.dirtyCount > 0 ? 'warn' : 'ok',
    summary: gitRes.error
      ? 'Lỗi đọc Git'
      : `${gitRes.branch} • ${gitRes.latestCommit.slice(0, 48)}${gitRes.dirtyCount ? ` • ${gitRes.dirtyCount} thay đổi chưa commit` : ''}`,
    detail: originRes.ok ? `Remote: ${originRes.out}` : 'Chưa cấu hình remote origin.',
  });

  if (!gdriveVerRes.ok) {
    checks.push({
      id: 'gdrive_cli',
      label: 'Google Drive CLI & Quota',
      status: 'warn',
      summary: 'Không tìm thấy gdrive CLI',
      detail: 'Chưa thể kiểm tra quota Drive tự động từ Dashboard.',
    });
  } else if (gdriveQuotaRes.ok) {
    const quotaCompact = gdriveQuotaRes.out.split('\n').map((l) => l.trim()).filter(Boolean).join(' • ');
    checks.push({
      id: 'gdrive_cli',
      label: 'Google Drive CLI & Quota',
      status: 'ok',
      summary: quotaCompact || 'Kết nối Google Drive OK',
      detail: gdriveVerRes.out.split('\n')[0],
    });
  } else {
    checks.push({
      id: 'gdrive_cli',
      label: 'Google Drive CLI & Quota',
      status: 'warn',
      summary: 'Đã cài CLI nhưng không đọc được quota',
      detail: gdriveQuotaRes.out.slice(0, 200),
    });
  }

  const colab = parseColabDefaults();
  checks.push({
    id: 'colab_defaults',
    label: 'Cấu hình dựng video Colab',
    status: colab.EPISODE_ID ? 'ok' : 'warn',
    summary: colab.EPISODE_ID
      ? `Tập ${colab.EPISODE_ID} • ${colab.VOICE_PRESET || '?'} @ ${colab.SPEECH_SPEED || '?'}x • ${colab.RENDER_WORKERS || '?'} luồng`
      : 'Không đọc được Cell 1 render_colab.ipynb',
    detail: `Whisper: ${colab.WHISPER_MODEL || '?'} • Ảnh dự phòng: ${colab.BOARD_IMAGE_MODEL || '?'}`,
  });

  const hasRig = fs.existsSync(path.join(ENGINE_DIR, 'assets', 'rigs', 'Xbot.glb'));
  const hasThree = fs.existsSync(path.join(ENGINE_DIR, 'node_modules', 'three'));
  const hasFont = fs.existsSync(path.join(ENGINE_DIR, 'film', 'BeVietnamPro-ExtraBold.ttf'));
  checks.push({
    id: 'engine_3d_local',
    label: 'Xem trước 3D trên máy',
    status: hasRig && hasThree && hasFont ? 'ok' : 'warn',
    summary: hasRig && hasThree
      ? 'Sẵn sàng xem trước 3D ngay trong trình duyệt'
      : 'Đang dùng chế độ kịch bản hình (dựng 3D chạy trên Colab)',
    detail: `Xbot.glb: ${hasRig ? 'OK' : 'thiếu'} • Three.js: ${hasThree ? 'OK' : 'thiếu'} • BeVietnamPro: ${hasFont ? 'OK' : 'thiếu'}`,
  });

  const agConnected = Boolean(process.env.ANTIGRAVITY_LS_ADDRESS && process.env.ANTIGRAVITY_CSRF_TOKEN);
  const gemConfigured = Boolean(settings.geminiApiKey || process.env.GEMINI_API_KEY);
  checks.push({
    id: 'ai_connectors',
    label: 'Kết nối AI viết kịch bản',
    status: agConnected || gemConfigured ? 'ok' : 'warn',
    summary: `Antigravity: ${agConnected ? 'Đã kết nối' : 'Copy prompt'} • Gemini API: ${gemConfigured ? maskKey(settings.geminiApiKey || process.env.GEMINI_API_KEY) : 'Chưa đặt'}`,
    detail: `Model Gemini: ${settings.geminiModel || 'gemini-2.5-flash'} • Mặc định: ${settings.defaultVoice} @ ${settings.defaultSpeed}x`,
  });

  const colabInstalled = isColabCliInstalled();
  const ytOk = Boolean(settings.youtubeClientId && settings.youtubeClientSecret && settings.youtubeRefreshToken);
  const ttOk = Boolean(settings.tiktokClientKey && settings.tiktokClientSecret && settings.tiktokRefreshToken);
  checks.push({
    id: 'automation_connectors',
    label: 'Dựng ngầm Colab & Đăng tự động',
    status: colabInstalled && (ytOk || ttOk) ? 'ok' : 'warn',
    summary: `Colab CLI: ${colabInstalled ? 'Đã cài (.venv)' : 'Chưa cài'} • YouTube: ${ytOk ? 'Đã kết nối' : 'Chưa kết nối'} • TikTok: ${ttOk ? 'Đã kết nối' : 'Chưa kết nối'}`,
    detail: colabInstalled
      ? 'Đăng nhập một lần bằng lệnh .venv/bin/colab auth. Kết nối YouTube và TikTok trong mục Cài đặt.'
      : 'Cần cài google-colab-cli trong .venv.',
  });

  checks.push({
    id: 'secret_safety',
    label: 'Bảo mật khoá API (.gitignore)',
    status: ignoreRes.ok ? 'ok' : 'fail',
    summary: ignoreRes.ok ? '.env.studio.json đã được gitignore an toàn' : 'Cảnh báo: .env.studio.json chưa có trong .gitignore!',
    detail: 'API key chỉ lưu cục bộ trên máy, không push lên GitHub.',
  });

  return { ok: true, checkedAt: new Date().toISOString(), checks };
}

async function runPipelineTests(episodeId) {
  const tAll = Date.now();
  const targetEp = episodeId || listEpisodes()[0] || '2026-12-26';
  const glossary = loadGlossary();
  const results = [];

  const runTimed = async (id, name, fn) => {
    const t0 = Date.now();
    try {
      const r = await fn();
      results.push({ id, name, durationMs: Date.now() - t0, ...r });
    } catch (err) {
      results.push({
        id,
        name,
        status: 'fail',
        durationMs: Date.now() - t0,
        summary: err.message || 'Lỗi không xác định',
        details: (err.stderr || err.stdout || '').trim().slice(0, 1200),
      });
    }
  };

  // 1. Python & JS Syntax Check
  await runTimed('syntax_py_js', 'Kiểm tra cú pháp Python & JavaScript', async () => {
    await execFileAsync('python3', [
      '-m', 'py_compile',
      'tools/tts_vieneu.py', 'tools/captions.py', 'tools/collect_news.py',
      'tools/audio_mix.py', 'tools/gen_board_art.py',
    ], { cwd: PROJECT_ROOT, timeout: 15000 });

    const vnMcSrc = fs.readFileSync(path.join(ENGINE_DIR, 'vn_mc.js'));
    const setsSrc = fs.readFileSync(path.join(ENGINE_DIR, 'sets.js'));
    await new Promise((res, rej) => {
      const cp = execFile('node', ['--input-type=module', '--check'], { cwd: PROJECT_ROOT }, (e, _so, se) => e ? rej(new Error(`vn_mc.js: ${se}`)) : res());
      cp.stdin.end(vnMcSrc);
    });
    await new Promise((res, rej) => {
      const cp = execFile('node', ['--input-type=module', '--check'], { cwd: PROJECT_ROOT }, (e, _so, se) => e ? rej(new Error(`sets.js: ${se}`)) : res());
      cp.stdin.end(setsSrc);
    });
    await execFileAsync('node', ['--check', 'engine/render.cjs'], { cwd: PROJECT_ROOT });
    await execFileAsync('node', ['--check', 'dashboard/server.mjs'], { cwd: PROJECT_ROOT });
    await execFileAsync('node', ['--check', 'dashboard/app.js'], { cwd: PROJECT_ROOT });
    return {
      status: 'pass',
      summary: '5 file Python + 5 file JS/MJS đều sạch lỗi cú pháp.',
      details: 'tools/*.py • engine/vn_mc.js • engine/sets.js • engine/render.cjs • dashboard/{server.mjs,app.js}',
    };
  });

  // 2. Script-Locked TTS Alignment & Voice Resolution
  await runTimed('tts_alignment', 'Test khoá phụ đề 100% chuẩn Script & khớp giọng Minh Đức', async () => {
    const pyScript = `
import sys, types
sys.modules.setdefault('numpy', types.ModuleType('numpy'))
sys.modules.setdefault('soundfile', types.ModuleType('soundfile'))
sys.path.insert(0, 'tools')
import tts_vieneu as t

cases = [
    ("Gốc rễ dòng tiền nằm ở ngân hàng.", [
        {"w":"rễ","t":1.10,"e":1.30},{"w":"ròng","t":1.30,"e":1.50},{"w":"tiền","t":1.50,"e":1.75},
        {"w":"nằm","t":1.75,"e":1.95},{"w":"ở","t":1.95,"e":2.05},{"w":"ngân","t":2.05,"e":2.25},{"w":"hàng.","t":2.25,"e":2.55}
    ], 1.0, 2.6),
    ("hơn 482 tỷ", [
        {"w":"dẫn","t":3.0,"e":3.2},{"w":"82","t":3.2,"e":3.5},{"w":"tỷ","t":3.5,"e":3.7}
    ], 3.0, 3.8),
    ("chênh lệch cho vay", [
        {"w":"tranh","t":4.0,"e":4.25},{"w":"lệch","t":4.25,"e":4.5},{"w":"cho","t":4.5,"e":4.65},{"w":"vay","t":4.65,"e":4.9}
    ], 4.0, 5.0),
    ("nên tâm lý còn dè chừng.", [
        {"w":"nên","t":5.0,"e":5.2},{"w":"tâm","t":5.2,"e":5.4},{"w":"lý","t":5.4,"e":5.6},
        {"w":"còn","t":5.6,"e":5.8},{"w":"rẻ","t":5.8,"e":6.0},{"w":"chừng.","t":6.0,"e":6.3}
    ], 5.0, 6.4),
]
logs = []
for txt, asr, s0, s1 in cases:
    st = {}
    out = t.align_script_words_to_whisper(txt, asr, s0, s1, stats=st)
    got = " ".join(x["w"] for x in out)
    assert got == txt, f"Mismatch {got!r} != {txt!r}"
    for i, x in enumerate(out):
        assert s0 <= x["t"] <= s1 and x["e"] >= x["t"]
        if i > 0:
            assert x["t"] >= out[i-1]["t"]
    logs.append(f"OK ({st['matched']}/{st['total']} matched): {got}")

class FakeTTS:
    def list_preset_voices(self):
        return [("Nam Bắc News", "minh_duc"), ("Nam Nam", "adam_bua")]
    def get_preset_voice(self, vid):
        return {"id": vid}
assert t.resolve_voice(FakeTTS(), "Minh Đức") == {"id": "minh_duc"}
logs.append("OK voice resolve: Minh Đức -> minh_duc")
print("\\n".join(logs))
`;
    const { stdout } = await execFileAsync('python3', ['-c', pyScript], { cwd: PROJECT_ROOT, timeout: 15000 });
    return {
      status: 'pass',
      summary: 'Khớp 4/4 case lỗi ASR thật + resolve giọng Minh Đức thành công.',
      details: stdout.trim(),
    };
  });

  // 3. Caption Scene Boundary & Punctuation Test
  await runTimed('caption_boundaries', 'Test ngắt dòng phụ đề theo cảnh & dấu câu', async () => {
    const pyScript = `
import sys, types
pil = types.ModuleType('PIL')
pil.Image = object; pil.ImageDraw = object; pil.ImageFont = object
sys.modules.setdefault('PIL', pil)
sys.path.insert(0, 'tools')
import captions as c

lines = [
    {"id":"s1","start":0.0,"end":2.0,"words":[
        {"w":"giá","t":0.2,"e":0.5},{"w":"vàng.","t":0.5,"e":0.9},
        {"w":"Đáng","t":1.0,"e":1.3},{"w":"chú","t":1.3,"e":1.6},{"w":"ý","t":1.6,"e":1.9}
    ]},
    {"id":"s2","start":2.1,"end":3.5,"words":[
        {"w":"Bù","t":2.1,"e":2.4},{"w":"lại","t":2.4,"e":2.7}
    ]},
]
items = c.build_caption_items(lines)
chunks = []
for t0, t1, ch, idx in items:
    ws = [x["w"] for x in ch]
    assert not ("vàng." in ws and "Đáng" in ws)
    assert not ("ý" in ws and "Bù" in ws)
    assert t1 > t0
    if idx == 0:
        chunks.append(" ".join(ws))
print("Chunks:", " | ".join(chunks))
`;
    const { stdout } = await execFileAsync('python3', ['-c', pyScript], { cwd: PROJECT_ROOT, timeout: 10000 });
    return {
      status: 'pass',
      summary: 'Không trộn chữ giữa các cảnh, tự tách cụm sau dấu câu.',
      details: stdout.trim(),
    };
  });

  // 4. Episode Guardrails Audit
  await runTimed('episode_guardrails', `Kiểm duyệt Guardrails tập ${targetEp}`, async () => {
    const epPath = path.join(CONTENT_DIR, `${targetEp}.json`);
    if (!fs.existsSync(epPath)) throw new Error(`Không tìm thấy content/${targetEp}.json`);
    const ep = JSON.parse(fs.readFileSync(epPath, 'utf8'));
    const stats = computeEpisodeStats(ep, targetEp, glossary);
    const issues = [];
    const scenes = ep.scenes || [];
    const lines = ep.script?.lines || [];
    const hasIntro = scenes.some((s) => s.type === 'intro');
    const hasOutroCard = scenes.some((s) => s.type === 'outro_card');
    if (!hasIntro) issues.push('Thiếu bumper type:"intro"');
    if (!hasOutroCard) issues.push('Thiếu end-card type:"outro_card"');

    const lineIds = new Set(lines.map((l) => l.id));
    const spokenIds = scenes.filter((s) => s.type !== 'intro' && s.type !== 'outro_card').map((s) => s.id);
    const missingLine = spokenIds.filter((id) => !lineIds.has(id));
    if (missingLine.length) issues.push(`Cảnh chưa có vo: ${missingLine.join(', ')}`);

    if (stats.abbreviationsFound.length) {
      issues.push(`Có từ viết tắt trong vo: ${stats.abbreviationsFound.join(', ')}`);
    }
    const badGlyphs = scenes.filter((s) => Array.isArray(s.flow_arrows) && s.flow_arrows.some((x) => /[⇄↔]/.test(String(x)))).map((s) => s.id);
    if (badGlyphs.length) issues.push(`Ký tự mũi tên dễ lỗi font (⇄/↔) tại: ${badGlyphs.join(', ')}`);

    if (!stats.hasDisclaimer) issues.push('Thiếu câu miễn trừ trách nhiệm đầu tư');
    const smokeTerms = [];
    const smokeRe = /(khói thuốc|hút thuốc|rít điếu|châm lửa)/i;
    for (const l of lines) if (smokeRe.test(l.vo || '')) smokeTerms.push(l.id);
    if (smokeTerms.length) issues.push(`Cảnh báo TikTok safety (từ khoá khói/hút) tại: ${smokeTerms.join(', ')}`);

    const status = issues.length === 0 ? 'pass' : (smokeTerms.length || !stats.hasDisclaimer ? 'fail' : 'warn');
    return {
      status,
      summary: issues.length === 0
        ? `Đạt toàn bộ RULES.md • ${stats.wordCount} từ • ~${stats.estDuration}s (~${stats.estFrames} frame)`
        : `${issues.length} lưu ý cần rà soát`,
      details: issues.length ? issues.join('\n') : `Intro: OK • Outro Card: OK • Disclaimer: OK • 0 viết tắt • 0 từ khoá rủi ro TikTok`,
    };
  });

  // 5. Photo Dimensions Check (ffprobe 896x448)
  await runTimed('photo_dimensions', `Kiểm tra ảnh báo 896×448 tập ${targetEp}`, async () => {
    const epPath = path.join(CONTENT_DIR, `${targetEp}.json`);
    if (!fs.existsSync(epPath)) throw new Error(`Không tìm thấy content/${targetEp}.json`);
    const ep = JSON.parse(fs.readFileSync(epPath, 'utf8'));
    const spoken = (ep.scenes || []).filter((s) => s.type !== 'intro' && s.type !== 'outro_card');
    let okCount = 0;
    const lines = [];
    const missing = [];
    for (const sc of spoken) {
      const p = path.join(IMAGES_DIR, targetEp, `${sc.id}.jpg`);
      if (!fs.existsSync(p)) {
        missing.push(sc.id);
        lines.push(`MISSING: ${sc.id}.jpg (fallback FLUX/Nano Banana)`);
        continue;
      }
      const { stdout } = await execFileAsync('ffprobe', [
        '-v', 'error', '-select_streams', 'v:0',
        '-show_entries', 'stream=width,height',
        '-of', 'csv=p=0:s=x', p,
      ], { timeout: 6000 });
      const dim = stdout.trim();
      const kb = (fs.statSync(p).size / 1024).toFixed(0);
      if (dim === '896x448') {
        okCount += 1;
        lines.push(`OK: ${sc.id}.jpg (${dim}, ${kb} KB)`);
      } else {
        lines.push(`SIZE WARN: ${sc.id}.jpg (${dim}, ${kb} KB, chuẩn là 896x448)`);
      }
    }
    return {
      status: okCount === spoken.length ? 'pass' : (okCount > 0 ? 'warn' : 'fail'),
      summary: `${okCount}/${spoken.length} cảnh có ảnh chuẩn 896×448${missing.length ? ` • ${missing.length} cảnh dùng FLUX/AI` : ''}`,
      details: lines.join('\n'),
    };
  });

  // 6. TTS Glossary Dry-Run
  await runTimed('tts_glossary_dryrun', `Dry-run mở rộng từ điển TTS (${Object.keys(glossary).length} mục)`, async () => {
    const epPath = path.join(CONTENT_DIR, `${targetEp}.json`);
    if (!fs.existsSync(epPath)) throw new Error(`Không tìm thấy content/${targetEp}.json`);
    const ep = JSON.parse(fs.readFileSync(epPath, 'utf8'));
    const expanded = [];
    for (const l of ep.script?.lines || []) {
      const after = expandTextWithGlossary(l.vo || '', glossary);
      if (after !== (l.vo || '')) expanded.push(`[${l.id}] sẽ tự mở rộng khi đọc TTS`);
    }
    return {
      status: 'pass',
      summary: expanded.length
        ? `${expanded.length} dòng sẽ tự mở rộng viết tắt qua config/tts_glossary.json`
        : 'Toàn bộ lời đọc đã là tiếng Việt đầy đủ, sẵn sàng gửi thẳng VieNeu-TTS.',
      details: expanded.length ? expanded.join('\n') : `Đã kiểm tra ${ep.script?.lines?.length || 0} dòng vo với ${Object.keys(glossary).length} mục glossary.`,
    };
  });

  // 7. Automation Publishers, Colab Runner & TikTok Chunk Math
  await runTimed('publishers_and_chunks', 'Test Automation Runner, YouTube/TikTok Publishers & Chunk Math', async () => {
    await execFileAsync('python3', ['-m', 'py_compile', 'pipeline/colab_render_job.py'], { cwd: PROJECT_ROOT });
    await execFileAsync('node', ['--check', 'tools/publish_youtube.mjs'], { cwd: PROJECT_ROOT });
    await execFileAsync('node', ['--check', 'tools/publish_tiktok.mjs'], { cwd: PROJECT_ROOT });
    await execFileAsync('node', ['--check', 'dashboard/jobs.mjs'], { cwd: PROJECT_ROOT });

    const { computeTikTokChunks } = await import('../tools/publish_tiktok.mjs');
    const sizes = [2 * 1024 * 1024, 10 * 1024 * 1024, Math.round(242.8 * 1024 * 1024)];
    const logs = [];
    for (const sz of sizes) {
      const res = computeTikTokChunks(sz);
      let covered = 0;
      for (let i = 0; i < res.ranges.length; i++) {
        const r = res.ranges[i];
        if (r.start !== covered) throw new Error(`Chunk gap at ${sz}: expected ${covered}, got ${r.start}`);
        if (r.end - r.start + 1 !== r.length) throw new Error(`Chunk length mismatch at ${sz}`);
        covered = r.end + 1;
      }
      if (covered !== sz) throw new Error(`Chunks do not cover full file: ${covered} != ${sz}`);
      logs.push(`OK ${(sz / (1024 * 1024)).toFixed(1)} MB -> ${res.totalChunkCount} chunk(s), chunkSize=${(res.chunkSize / (1024 * 1024)).toFixed(1)} MB`);
    }
    logs.push(`Colab CLI (.venv): ${isColabCliInstalled() ? 'OK' : 'missing'}`);
    return {
      status: 'pass',
      summary: 'Colab runner + YT/TikTok publishers sạch lỗi; chunk math khớp 3/3 biên (2MB / 10MB / 242.8MB).',
      details: logs.join('\n'),
    };
  });

  const passed = results.filter((r) => r.status === 'pass').length;
  const warned = results.filter((r) => r.status === 'warn').length;
  const failed = results.filter((r) => r.status === 'fail').length;
  return {
    ok: true,
    episodeId: targetEp,
    passed,
    warned,
    failed,
    total: results.length,
    durationMs: Date.now() - tAll,
    results,
  };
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
  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  return fs.readdirSync(CONTENT_DIR)
    .filter((f) => f.endsWith('.json') && f !== '_synced.json')
    .map((f) => f.slice(0, -5))
    .sort((a, b) => {
      const aDate = dateRe.test(a);
      const bDate = dateRe.test(b);
      if (aDate && !bDate) return -1;
      if (!aDate && bDate) return 1;
      return b.localeCompare(a);
    });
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

    const itemUrl = String(it.link || it.url || '').trim();
    if (it.image_url || itemUrl) {
      imageTasks.push({ sceneId: sid, urls: [it.image_url, itemUrl].filter(Boolean) });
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
    note: `Tổng hợp từ ${cleanItems.length} tin ngày ${dayLabel} (${[...new Set(cleanItems.map((i) => i.source).filter(Boolean))].join(', ')}). Kiểm tra lại số liệu trước khi đăng. Thông tin tham khảo, không phải lời khuyên đầu tư.`,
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
  ep.note = ep.note || `Tổng hợp sáng ${date}. Kiểm tra lại số liệu trước khi đăng. Thông tin tham khảo, không phải lời khuyên đầu tư.`;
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

  if (method === 'GET' && pathname === '/api/pipeline/health') {
    return sendJson(res, 200, await runPipelineHealth());
  }

  if (method === 'POST' && pathname === '/api/pipeline/test') {
    const body = await readJsonBody(req);
    const epId = body.episodeId ? safeId(body.episodeId) : undefined;
    return sendJson(res, 200, await runPipelineTests(epId));
  }

  if (method === 'POST' && pathname === '/api/pipeline/test-gemini') {
    const body = await readJsonBody(req);
    const settings = loadSettings();
    const apiKey = String(body.apiKey || '').trim() || settings.geminiApiKey || process.env.GEMINI_API_KEY || '';
    const model = String(body.model || '').trim() || settings.geminiModel || 'gemini-2.5-flash';
    if (!apiKey) return sendError(res, 400, 'Chưa có Gemini API Key để test.');
    const t0 = Date.now();
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: 'Reply strictly with OK' }] }],
        generationConfig: { maxOutputTokens: 16 },
      }),
    });
    const latencyMs = Date.now() - t0;
    if (!resp.ok) {
      const errTxt = await resp.text();
      return sendError(res, resp.status, `Gemini lỗi HTTP ${resp.status}: ${errTxt.slice(0, 220)}`, { latencyMs });
    }
    const data = await resp.json();
    const reply = (data?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
    return sendJson(res, 200, { ok: true, model, latencyMs, reply: reply || 'OK' });
  }

  if (method === 'POST' && pathname === '/api/episode/auto-expand-vo') {
    const body = await readJsonBody(req);
    const id = safeId(body.episodeId);
    const p = path.join(CONTENT_DIR, `${id}.json`);
    if (!fs.existsSync(p)) return sendError(res, 404, `Không tìm thấy episode ${id}`);
    const ep = JSON.parse(fs.readFileSync(p, 'utf8'));
    const glossary = loadGlossary();
    const changes = [];
    for (const line of ep.script?.lines || []) {
      const before = String(line.vo || '');
      const after = expandTextWithGlossary(before, glossary);
      if (after !== before) {
        line.vo = after;
        changes.push({ id: line.id, before, after });
      }
    }
    fs.writeFileSync(p, JSON.stringify(ep, null, 2) + '\n', 'utf8');
    const stats = computeEpisodeStats(ep, id, glossary);
    return sendJson(res, 200, { ok: true, id, episode: ep, stats, changes });
  }

  if (method === 'POST' && pathname === '/api/episode/create-blank') {
    const body = await readJsonBody(req);
    const id = safeId(body.episodeId, new Date().toISOString().slice(0, 10));
    const p = path.join(CONTENT_DIR, `${id}.json`);
    if (fs.existsSync(p)) return sendError(res, 409, `Tập ${id} đã tồn tại.`);
    const title = String(body.title || `Bản tin sâu VN ${id}`).trim();
    const settings = loadSettings();
    const episode = {
      id,
      show_title: 'TRÀ ĐÁ KINH TẾ',
      title,
      note: `Tập mới tạo ${id}. Kiểm tra lại số liệu trước khi đăng. Thông tin tham khảo, không phải lời khuyên đầu tư.`,
      topic: 'vnindex',
      voice: settings.defaultVoice || 'Minh Đức',
      speed: Number(settings.defaultSpeed || 1.15),
      fps: 30,
      duration: 38,
      script: {
        lines: [
          { id: 'hook', vo: 'Sáng nay ngồi trà đá điểm nhanh tin kinh tế nóng nhất ảnh hưởng trực tiếp tới ví tiền người Việt.' },
          { id: 'scene_1', vo: 'Nội dung tin chính số một sẽ được biên tập tại đây bằng tiếng Việt đầy đủ, không viết tắt.' },
          { id: 'outro', vo: 'Anh em nghĩ sao về diễn biến này? Bình luận góc nhìn bên dưới nha!' },
        ],
      },
      scenes: [
        {
          id: 'intro', type: 'intro', duration: 2.2, set: 'cafe', shot: 'wide_set', light: 'morning',
          mood: 'grin', clip: 'agree', badge: `BẢN TIN SÂU VN • ${id}`,
          headline: 'KINH TẾ VIỆT NAM TOÀN CẢNH', bullets: ['VN-Index', 'Ngân hàng', 'Vĩ mô'],
          accent: '#f59e0b', cam: [[0, 1.62, 4.05], [0, 1.52, -0.45], 45],
        },
        {
          id: 'hook', start: 0, end: 10, set: 'cafe', shot: 'low_angle', light: 'morning',
          guest: 'neighbor', guest_mood: 'grin', gesture: 'open_hands', mood: 'smug', clip: 'agree',
          badge: 'MỞ ĐẦU', headline: title.toUpperCase().slice(0, 56), bullets: ['Cập nhật nhanh đầu ngày'],
          accent: '#f59e0b', art_credit: 'Ảnh minh họa', art_prompt: 'Morning Vietnamese iced tea glass on wooden stool, golden sunrise skyline, no text',
          cam: [[0, 1.62, 4.05], [0, 1.52, -0.45], 45],
        },
        {
          id: 'scene_1', start: 10, end: 25, set: 'trading_floor', shot: 'medium', light: 'studio_blue',
          gesture: 'point_board', mood: 'talk', clip: 'agree',
          badge: 'TIÊU ĐIỂM 1', headline: 'TIÊU ĐỀ TIN CHÍNH SỐ 1', bullets: ['Số liệu chính', 'Tác động ví tiền'],
          flow_arrows: ['Sự kiện', 'Nguyên nhân', 'Ví tiền VN'],
          callout: { value: '0%', label: 'MỨC BIẾN ĐỘNG', trend: 'neutral' },
          accent: '#38bdf8', art_credit: 'Ảnh minh họa', art_prompt: 'Clean editorial financial illustration, no text',
          cam: [[0.2, 1.56, 3.75], [0, 1.5, -0.45], 44],
        },
        {
          id: 'outro', start: 25, end: 35, set: 'cafe', shot: 'medium', light: 'morning',
          guest: 'neighbor', guest_mood: 'grin', gesture: 'open_hands', mood: 'grin', clip: 'agree',
          badge: 'TRÀ ĐÁ BÌNH LUẬN', headline: 'BẠN NGHĨ SAO?', bullets: ['Bình luận góc nhìn bên dưới', 'Follow mỗi sáng'],
          accent: '#f59e0b', art_credit: 'Ảnh minh họa', art_prompt: 'Morning Saigon cafe table with iced tea, no text',
          cam: [[0, 1.58, 4.08], [0, 1.52, -0.45], 45],
        },
        {
          id: 'outro_card', type: 'outro_card', duration: 2.8, set: 'cafe', shot: 'wide_set', light: 'morning',
          guest: 'neighbor', guest_mood: 'grin', mood: 'grin', clip: 'agree',
          badge: 'TRÀ ĐÁ KINH TẾ', headline: 'BẠN NGHĨ SAO?', bullets: ['Bình luận góc nhìn bên dưới', 'Follow mỗi sáng'],
          accent: '#f59e0b', cam: [[0, 1.58, 4.08], [0, 1.52, -0.45], 45],
        },
      ],
    };
    fs.writeFileSync(p, JSON.stringify(episode, null, 2) + '\n', 'utf8');
    const stats = computeEpisodeStats(episode, id, loadGlossary());
    return sendJson(res, 200, { ok: true, id, episode, stats });
  }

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
      colabCliInstalled: isColabCliInstalled(),
      ghTokenReady: Boolean(settings.ghToken || process.env.GH_TOKEN),
      ghTokenHint: maskKey(settings.ghToken || ''),
      hfTokenReady: Boolean(settings.hfToken || process.env.HF_TOKEN),
      hfTokenHint: maskKey(settings.hfToken || ''),
      youtubeClientId: settings.youtubeClientId || '',
      youtubeSecretHint: maskKey(settings.youtubeClientSecret || ''),
      youtubeConnected: Boolean(settings.youtubeClientId && settings.youtubeClientSecret && settings.youtubeRefreshToken),
      youtubeRedirectUri: `http://${HOST}:${PORT}/api/oauth/youtube/callback`,
      tiktokClientKey: settings.tiktokClientKey || '',
      tiktokSecretHint: maskKey(settings.tiktokClientSecret || ''),
      tiktokConnected: Boolean(settings.tiktokClientKey && settings.tiktokClientSecret && settings.tiktokRefreshToken),
      tiktokRedirectUri: `http://${HOST}:${PORT}/api/oauth/tiktok/callback`,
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
    const secretFields = [
      'geminiApiKey', 'ghToken', 'hfToken',
      'youtubeClientSecret', 'tiktokClientSecret',
    ];
    if (body.clearGeminiKey === true) cur.geminiApiKey = '';
    if (body.clearYouTube === true) { cur.youtubeRefreshToken = ''; cur.youtubeClientSecret = ''; }
    if (body.clearTikTok === true) { cur.tiktokRefreshToken = ''; cur.tiktokAccessToken = ''; cur.tiktokClientSecret = ''; }
    if (body.clearColabTokens === true) { cur.ghToken = ''; cur.hfToken = ''; }

    for (const f of secretFields) {
      if (typeof body[f] === 'string' && body[f].trim()) cur[f] = body[f].trim();
    }
    for (const f of ['geminiModel', 'defaultVoice', 'youtubeClientId', 'tiktokClientKey']) {
      if (typeof body[f] === 'string' && body[f].trim()) cur[f] = body[f].trim();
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
      youtubeConnected: Boolean(cur.youtubeClientId && cur.youtubeClientSecret && cur.youtubeRefreshToken),
      tiktokConnected: Boolean(cur.tiktokClientKey && cur.tiktokClientSecret && cur.tiktokRefreshToken),
    });
  }

  // Background Jobs & Automation Endpoints
  if (method === 'GET' && pathname === '/api/jobs') {
    return sendJson(res, 200, { ok: true, jobs: jobManager.listJobs() });
  }

  if (method === 'POST' && pathname === '/api/jobs/start') {
    const body = await readJsonBody(req);
    const episodeId = safeId(body.episodeId);
    const settings = loadSettings();
    const job = jobManager.enqueueJob(episodeId, {
      renderColab: body.renderColab !== false,
      gpu: ['L4', 'T4', 'A100'].includes(body.gpu) ? body.gpu : 'L4',
      voice: body.voice || settings.defaultVoice || 'Minh Đức',
      speed: Number(body.speed || settings.defaultSpeed || 1.15),
      fps: Number(body.fps || 30),
      workers: Number(body.workers || 4),
      backupDrive: Boolean(body.backupDrive),
      uploadYouTube: Boolean(body.uploadYouTube),
      youtubePrivacy: body.youtubePrivacy || 'private',
      youtubePublishAt: body.youtubePublishAt || '',
      uploadTikTok: Boolean(body.uploadTikTok),
      tiktokMode: body.tiktokMode === 'direct' ? 'direct' : 'inbox',
      title: String(body.title || '').trim(),
      description: String(body.description || '').trim(),
      tags: Array.isArray(body.tags) ? body.tags : ['kinh te viet nam', 'vnindex', 'tin tuc', 'shorts'],
    });
    return sendJson(res, 200, { ok: true, job });
  }

  if (method === 'GET' && pathname.match(/^\/api\/jobs\/[^/]+\/stream$/)) {
    const id = safeId(pathname.split('/')[3]);
    const job = jobManager.getJob(id);
    if (!job) return sendError(res, 404, 'Không tìm thấy job');
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    res.write(`data: ${JSON.stringify({ event: 'snapshot', job })}\n\n`);
    const unsub = jobManager.subscribeJob(id, (payload) => {
      try { res.write(`data: ${JSON.stringify(payload)}\n\n`); } catch {}
    });
    req.on('close', () => unsub());
    return;
  }

  if (method === 'POST' && pathname.match(/^\/api\/jobs\/[^/]+\/cancel$/)) {
    const id = safeId(pathname.split('/')[3]);
    const job = await jobManager.cancelJob(id);
    if (!job) return sendError(res, 404, 'Không tìm thấy job');
    return sendJson(res, 200, { ok: true, job });
  }

  if (method === 'GET' && pathname.startsWith('/api/jobs/')) {
    const id = safeId(decodeURIComponent(pathname.slice('/api/jobs/'.length)));
    const job = jobManager.getJob(id);
    if (!job) return sendError(res, 404, 'Không tìm thấy job');
    return sendJson(res, 200, { ok: true, job });
  }

  if (method === 'GET' && pathname.startsWith('/api/outputs/')) {
    const id = safeId(decodeURIComponent(pathname.slice('/api/outputs/'.length)));
    const dir = path.join(PROJECT_ROOT, 'outputs', id);
    if (!fs.existsSync(dir)) return sendJson(res, 200, { ok: true, files: [] });
    const files = fs.readdirSync(dir)
      .filter((f) => f.endsWith('.mp4') || f.endsWith('.jpg') || f.endsWith('.png'))
      .map((f) => {
        const st = fs.statSync(path.join(dir, f));
        return { name: f, size: st.size, mtime: st.mtime.toISOString(), url: `/outputs/${id}/${f}` };
      })
      .sort((a, b) => b.mtime.localeCompare(a.mtime));
    return sendJson(res, 200, { ok: true, files });
  }

  if (method === 'POST' && pathname === '/api/colab/auth-status') {
    const installed = isColabCliInstalled();
    if (!installed) {
      return sendJson(res, 200, { ok: true, installed: false, authenticated: false, message: 'Chưa cài google-colab-cli trong .venv.' });
    }
    try {
      const { stdout, stderr } = await execFileAsync(resolveColabBin(), ['usage'], { cwd: PROJECT_ROOT, timeout: 12000 });
      return sendJson(res, 200, { ok: true, installed: true, authenticated: true, message: (stdout || stderr || 'Đã đăng nhập Colab CLI').trim() });
    } catch (err) {
      return sendJson(res, 200, { ok: true, installed: true, authenticated: false, message: (err.stderr || err.stdout || err.message || 'Chưa đăng nhập Colab CLI').trim().slice(0, 240) });
    }
  }

  // OAuth 2.0 Loops (YouTube + TikTok)
  if (method === 'GET' && pathname === '/api/oauth/youtube/start') {
    const s = loadSettings();
    if (!s.youtubeClientId) return sendError(res, 400, 'Chưa nhập YouTube Client ID trong Cài đặt.');
    const redirectUri = `http://${HOST}:${PORT}/api/oauth/youtube/callback`;
    res.writeHead(302, { Location: getYouTubeAuthUrl({ clientId: s.youtubeClientId, redirectUri }) });
    return res.end();
  }

  if (method === 'GET' && pathname === '/api/oauth/youtube/callback') {
    const code = urlObj.searchParams.get('code');
    if (!code) {
      res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end('<h3>Thiếu mã OAuth từ Google. Đóng tab này và thử lại.</h3>');
    }
    const s = loadSettings();
    const redirectUri = `http://${HOST}:${PORT}/api/oauth/youtube/callback`;
    const tok = await exchangeYouTubeCode({
      clientId: s.youtubeClientId,
      clientSecret: s.youtubeClientSecret,
      redirectUri,
      code,
    });
    if (tok.refresh_token) s.youtubeRefreshToken = tok.refresh_token;
    saveSettings(s);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end('<!doctype html><meta charset="utf-8"><body style="background:#0B1120;color:#F8FAFC;font-family:system-ui;padding:40px;text-align:center;"><h2>Kết nối YouTube Shorts thành công!</h2><p>Bạn có thể đóng tab này và quay lại Dashboard.</p><script>window.opener&&window.opener.postMessage({type:"oauth-done",provider:"youtube"},"*");setTimeout(()=>window.close(),1500);</script></body>');
  }

  if (method === 'GET' && pathname === '/api/oauth/tiktok/start') {
    const s = loadSettings();
    if (!s.tiktokClientKey) return sendError(res, 400, 'Chưa nhập TikTok Client Key trong Cài đặt.');
    const redirectUri = `http://${HOST}:${PORT}/api/oauth/tiktok/callback`;
    res.writeHead(302, { Location: getTikTokAuthUrl({ clientKey: s.tiktokClientKey, redirectUri }) });
    return res.end();
  }

  if (method === 'GET' && pathname === '/api/oauth/tiktok/callback') {
    const code = urlObj.searchParams.get('code');
    if (!code) {
      res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end('<h3>Thiếu mã OAuth từ TikTok. Đóng tab này và thử lại.</h3>');
    }
    const s = loadSettings();
    const redirectUri = `http://${HOST}:${PORT}/api/oauth/tiktok/callback`;
    const tok = await exchangeTikTokCode({
      clientKey: s.tiktokClientKey,
      clientSecret: s.tiktokClientSecret,
      redirectUri,
      code,
    });
    s.tiktokAccessToken = tok.access_token;
    if (tok.refresh_token) s.tiktokRefreshToken = tok.refresh_token;
    if (tok.open_id) s.tiktokOpenId = tok.open_id;
    saveSettings(s);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end('<!doctype html><meta charset="utf-8"><body style="background:#0B1120;color:#F8FAFC;font-family:system-ui;padding:40px;text-align:center;"><h2>Kết nối TikTok thành công!</h2><p>Bạn có thể đóng tab này và quay lại Dashboard.</p><script>window.opener&&window.opener.postMessage({type:"oauth-done",provider:"tiktok"},"*");setTimeout(()=>window.close(),1500);</script></body>');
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
      url: it.link || it.url || '',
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
      const srcUrl = idx >= 0 && items[idx] ? String(items[idx].link || items[idx].url || '').trim() : '';
      if (idx >= 0 && items[idx] && (items[idx].image_url || srcUrl)) {
        imageJobs.push({ sceneId: sc.id, urls: [items[idx].image_url, srcUrl].filter(Boolean) });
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

function serveStatic(req, res, reqPath) {
  let targetFile = null;
  const decoded = decodeURIComponent(reqPath.split('?')[0]);

  if (decoded === '/' || decoded === '/index.html') {
    targetFile = path.join(DASHBOARD_DIR, 'index.html');
  } else if (decoded.startsWith('/content/') || decoded.startsWith('/config/') || decoded.startsWith('/engine/') || decoded.startsWith('/outputs/')) {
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
  const stat = fs.statSync(resolved);
  const contentType = ext === '.mp4' ? 'video/mp4' : (MIME_TYPES[ext] || 'application/octet-stream');

  // HTTP Range support so <video controls> scrubs local MP4 smoothly
  const range = req.headers.range;
  if (range && ext === '.mp4') {
    const m = range.match(/bytes=(\d+)-(\d*)/);
    if (m) {
      const start = parseInt(m[1], 10);
      const end = m[2] ? Math.min(parseInt(m[2], 10), stat.size - 1) : stat.size - 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1,
        'Content-Type': contentType,
      });
      return fs.createReadStream(resolved, { start, end }).pipe(res);
    }
  }

  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': stat.size,
    'Accept-Ranges': ext === '.mp4' ? 'bytes' : 'none',
    'Cache-Control': ext === '.jpg' || ext === '.png' ? 'no-cache' : 'no-store',
  });
  fs.createReadStream(resolved).pipe(res);
}

const jobManager = createJobManager({
  loadSettings,
  saveSettings,
  updateColabDefaults: updateColabNotebookDefaults,
  getGitRemoteUrl: async () => {
    try {
      const { stdout } = await execFileAsync('git', ['remote', 'get-url', 'origin'], { cwd: PROJECT_ROOT });
      return stdout.trim();
    } catch {
      return '';
    }
  },
});

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url || '/', `http://${HOST}:${PORT}`);
    if (urlObj.pathname.startsWith('/api/')) {
      return await handleApi(req, res, urlObj);
    }
    return serveStatic(req, res, urlObj.pathname);
  } catch (err) {
    console.error('[Studio Error]', err);
    if (!res.headersSent) sendError(res, 500, err.message || 'Lỗi server nội bộ');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`\nTrà Đá Kinh Tế: Bảng điều khiển biên tập`);
  console.log(`   URL: http://${HOST}:${PORT}`);
  console.log(`   Antigravity LS: ${process.env.ANTIGRAVITY_LS_ADDRESS ? 'CONNECTED' : 'standalone (clipboard mode)'}`);
  console.log(`   Root: ${PROJECT_ROOT}\n`);
});
