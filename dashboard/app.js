// Frontend logic for Trà Đá Kinh Tế editorial dashboard
import {
  initScrollRail,
  playTextBlockEnter,
  attachHoverTextBlock,
  createVortexBackground,
  createVortexTransition,
  observeCardReveals,
} from './nzn-motion.js';

let vortexBg = null;
let vortexSweep = null;

function applyTheme(theme) {
  const next = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  localStorage.setItem('nzn-theme', next);
  const label = document.getElementById('themeToggleLabel');
  const sun = document.getElementById('themeIconSun');
  const moon = document.getElementById('themeIconMoon');
  if (label) label.textContent = next === 'light' ? 'Tối' : 'Sáng';
  if (sun) sun.classList.toggle('hidden', next === 'light');
  if (moon) moon.classList.toggle('hidden', next !== 'light');
  if (vortexBg) vortexBg.setTheme(next);
}

const state = {
  status: null,
  digestDate: '',
  digestItems: [],
  pillarFilter: 'all',
  searchQuery: '',
  selectedIds: new Set(),
  episodeId: '',
  episode: null,
  stats: null,
  activeSceneIdx: 0,
  dirty: false,
  show3d: false,
  activeTab: 'news',
  playTimer: null,
  lastFocusBeforeModal: null,
  jobs: [],
  activeJobId: null,
  jobEventSource: null,
};

const $ = (id) => document.getElementById(id);

const getItemUrl = (it) => String(it?.link || it?.url || '').trim();

const PILLAR_LABELS = {
  vnindex: 'VN-Index',
  banking_trade: 'Ngân hàng & Lãi suất',
  import_export: 'Xuất nhập khẩu',
  tariffs: 'Thuế quan',
  geopolitics_vn: 'Địa chính trị → VN',
};

const SET_LABELS = {
  cafe: 'Quán trà đá vỉa hè',
  trading_floor: 'Sàn chứng khoán',
  bank_vault: 'Ngân hàng & Kho tiền',
  seaport_trade: 'Cảng biển xuất nhập khẩu',
  world_map: 'Bản đồ thế giới',
  outlook_city: 'Toàn cảnh thành phố',
};

const SET_SHORT_LABELS = {
  cafe: 'Trà đá',
  trading_floor: 'Sàn CK',
  bank_vault: 'Ngân hàng',
  seaport_trade: 'Cảng biển',
  world_map: 'Bản đồ',
  outlook_city: 'Thành phố',
};

const SHOT_LABELS = {
  medium: 'Trung cảnh',
  closeup: 'Cận mặt nhấn mạnh',
  board_hero: 'Cận bảng tin',
  low_angle: 'Góc thấp',
  side_3q: 'Góc nghiêng 3/4',
  wide_set: 'Toàn cảnh bối cảnh',
};

const SHOT_SHORT_LABELS = {
  medium: 'Trung cảnh',
  closeup: 'Cận mặt',
  board_hero: 'Cận bảng',
  low_angle: 'Góc thấp',
  side_3q: 'Nghiêng 3/4',
  wide_set: 'Toàn cảnh',
};

const LIGHT_LABELS = {
  morning: 'Sáng sớm tự nhiên',
  alert_red: 'Cảnh báo đỏ',
  studio_blue: 'Xanh bản tin',
  gold_warm: 'Vàng ấm',
  sunrise_2027: 'Bình minh',
};

const GUEST_LABELS = {
  '': 'Không có',
  neighbor: 'Khách ngồi trà đá',
  trader: 'Nhà đầu tư chứng khoán',
  captain: 'Thuyền trưởng cảng biển',
};

const GUEST_SHORT_LABELS = {
  neighbor: 'Khách trà đá',
  trader: 'Nhà đầu tư',
  captain: 'Thuyền trưởng',
};

const GESTURE_LABELS = {
  '': 'Mặc định',
  point_board: 'Chỉ lên bảng tin',
  open_hands: 'Mở tay giải thích',
  lean_secret: 'Nghiêng người nhấn mạnh',
};

const MOOD_LABELS = {
  deadpan: 'Nghiêm túc',
  smug: 'Tự tin',
  talk: 'Đang nói',
  grin: 'Cười tươi',
  shock: 'Bất ngờ',
  sigh: 'Thở dài',
  suspicious: 'Nghi ngờ',
};

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const ICONS = {
  check: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>',
  plus: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
  ext: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
  img: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>',
  file: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>',
  play: '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true"><polygon points="5 3 19 12 5 21 5 3"/></svg>',
  pause: '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>',
  up: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="18 15 12 9 6 15"/></svg>',
  down: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>',
  trash: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>',
};

function toast(msg, kind = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.setAttribute('role', 'status');
  el.textContent = msg;
  $('toastStack').appendChild(el);
  setTimeout(() => el.remove(), 4400);
}

async function api(url, opts = {}) {
  const resp = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || data.ok === false) {
    throw new Error(data.error || `HTTP ${resp.status}`);
  }
  return data;
}

function todayStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function detectAbbrsClient(text) {
  const glossary = state.status?.glossary || {};
  const found = [];
  for (const abbr of Object.keys(glossary)) {
    const escaped = abbr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<![0-9A-Za-zÀ-ỹ])${escaped}(?![0-9A-Za-zÀ-ỹ])`);
    if (re.test(text || '')) found.push(abbr);
  }
  if (/(?<![0-9A-Za-zÀ-ỹ])USD\/VND(?![0-9A-Za-zÀ-ỹ])/.test(text || '') && !found.includes('USD/VND')) {
    found.push('USD/VND');
  }
  return found;
}

function getLineById(id) {
  return state.episode?.script?.lines?.find((l) => l.id === id) || null;
}

function sceneDurationEst(sc) {
  if (sc.type === 'intro') return Number(sc.duration || 2.2);
  if (sc.type === 'outro_card') return Number(sc.duration || 2.8);
  const line = getLineById(sc.id);
  const words = String(line?.vo || '').trim().split(/\s+/).filter(Boolean).length;
  const speed = Number($('speedSelect').value || 1.15);
  return Math.max(2, Math.round(words / (3.89 * speed)));
}

function computeLiveWordStats() {
  const lines = state.episode?.script?.lines || [];
  const words = lines.map((l) => String(l.vo || '').trim()).join(' ').trim().split(/\s+/).filter(Boolean).length;
  const speed = Number($('speedSelect').value || 1.15);
  const introSec = Number(state.episode?.scenes?.find((s) => s.type === 'intro')?.duration || 2.2);
  const outroSec = Number(state.episode?.scenes?.find((s) => s.type === 'outro_card')?.duration || 2.8);
  const dur = Math.round(words / (3.89 * speed) + introSec + outroSec);
  return { words, dur, frames: dur * 30 };
}

function updateLiveStatPill() {
  if (!state.episode) {
    $('liveStatPill').textContent = '0 từ • ~0s';
    return;
  }
  const { words, dur, frames } = computeLiveWordStats();
  $('liveStatPill').textContent = `${words} từ • ~${dur}s (~${frames}f)${state.dirty ? ' • Chưa lưu' : ''}`;
  if ($('totalDurMini')) $('totalDurMini').textContent = `~${dur}s`;
}

function stopPlayback() {
  if (state.playTimer) {
    clearInterval(state.playTimer);
    state.playTimer = null;
  }
  if ($('playPreviewBtn')) {
    $('playPreviewBtn').innerHTML = `${ICONS.play}<span>Chạy thử</span>`;
  }
}

function setActiveTab(tabName) {
  const changed = state.activeTab !== tabName;
  state.activeTab = tabName;
  if (tabName !== 'studio') stopPlayback();
  document.querySelectorAll('.tab').forEach((b) => {
    const active = b.dataset.tab === tabName;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', String(active));
    if (active) {
      b.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  });
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `panel-${tabName}`));
  $('selectionDock').classList.toggle('hidden', tabName !== 'news');

  if (changed && vortexSweep) vortexSweep.trigger(420);
  const panelEl = $(`panel-${tabName}`);
  const mastheadTitle = panelEl?.querySelector('[data-nzn-title]');
  if (mastheadTitle) playTextBlockEnter(mastheadTitle, { maxEnterMs: 420, holdMs: 70 });

  if (tabName === 'publish') {
    renderPublishChecklist();
    loadJobs();
    loadLocalOutputs();
  }
  if (tabName === 'studio') renderStudio();
  if (tabName === 'pipeline') loadPipelineHealth();
}

function fillSelectOptions(el, items, selectedVal, labelFn = (x) => x) {
  el.innerHTML = items.map((v) => {
    const sel = String(v) === String(selectedVal) ? 'selected' : '';
    return `<option value="${esc(v)}" ${sel}>${esc(labelFn(v))}</option>`;
  }).join('');
}

function openModal(id) {
  state.lastFocusBeforeModal = document.activeElement;
  const modal = $(id);
  modal.classList.remove('hidden');
  const firstInput = modal.querySelector('input, select, textarea, button:not([aria-label="Đóng hộp thoại"])');
  if (firstInput) firstInput.focus();
}

function closeModal(id) {
  $(id).classList.add('hidden');
  if (state.lastFocusBeforeModal && typeof state.lastFocusBeforeModal.focus === 'function') {
    state.lastFocusBeforeModal.focus();
  }
}

// ---------- Boot & Status ----------
async function refreshStatus() {
  const st = await api('/api/status');
  state.status = st;
  const git = st.git || {};
  $('gitBadge').textContent = git.dirtyCount
    ? 'Kênh bản tin kinh tế 9:16 • Có thay đổi chưa đồng bộ'
    : 'Kênh bản tin kinh tế 9:16 • Đã đồng bộ';
  $('openColabLink').href = st.colabUrl;
  $('openDriveLink').href = st.driveUrl;

  fillSelectOptions($('voiceSelect'), st.voices, st.defaultVoice);
  fillSelectOptions($('speedSelect'), st.speeds, st.defaultSpeed, (v) => `${v}x`);
  fillSelectOptions($('settingsVoiceSelect'), st.voices, st.defaultVoice);
  fillSelectOptions($('settingsSpeedSelect'), st.speeds, st.defaultSpeed, (v) => `${v}x`);
  $('geminiModelSelect').value = st.geminiModel || 'gemini-2.5-flash';
  $('geminiKeyHint').textContent = st.geminiConfigured
    ? `Đã lưu khoá Gemini (${st.keyHint})`
    : 'Chưa có khoá API. Có thể dùng nút Gửi Antigravity hoặc dán khoá từ Google AI Studio.';

  const agCard = $('antigravityConnStatus');
  agCard.className = `conn-card ${st.antigravityConnected ? 'on' : ''}`;
  agCard.innerHTML = st.antigravityConnected
    ? '<strong>Antigravity trên máy: Đã kết nối</strong><br/>Bấm "Gửi Antigravity" để mở thẳng hội thoại mới viết kịch bản và lấy ảnh.'
    : '<strong>Antigravity trên máy: Chế độ sao chép nội dung</strong><br/>Bấm "Gửi Antigravity" để lưu yêu cầu và sao chép nội dung dán vào khung chat.';

  // Automation statuses (Colab CLI, YouTube, TikTok)
  const colabCard = $('colabCliStatusCard');
  if (colabCard) {
    colabCard.className = `conn-card ${st.colabCliInstalled ? 'on' : ''}`;
    colabCard.innerHTML = st.colabCliInstalled
      ? '<strong>Google Colab CLI: Đã cài đặt (.venv/bin/colab)</strong><br/>Bấm "Kiểm tra" để xem trạng thái đăng nhập và hạn mức Colab Pro.'
      : '<strong>Google Colab CLI: Chưa cài đặt</strong><br/>Cần cài google-colab-cli trong thư mục .venv.';
  }
  if ($('ghTokenHint')) $('ghTokenHint').textContent = st.ghTokenReady ? `Đã có GitHub Token (${st.ghTokenHint || 'qua biến môi trường/gh'})` : 'Dùng gh auth token nếu đã đăng nhập gh CLI.';
  if ($('hfTokenHint')) $('hfTokenHint').textContent = st.hfTokenReady ? `Đã lưu Hugging Face Token (${st.hfTokenHint})` : 'Tuỳ chọn, dùng khi cần tạo ảnh dự phòng trên Colab.';

  if ($('ytRedirectUriInput')) $('ytRedirectUriInput').value = st.youtubeRedirectUri || '';
  if ($('ytClientIdInput') && st.youtubeClientId) $('ytClientIdInput').value = st.youtubeClientId;
  if ($('ytSecretHint')) $('ytSecretHint').textContent = st.youtubeSecretHint ? `Đã lưu Secret (${st.youtubeSecretHint})` : '';
  const ytCard = $('ytConnStatusCard');
  if (ytCard) {
    ytCard.className = `conn-card ${st.youtubeConnected ? 'on' : ''}`;
    ytCard.innerHTML = st.youtubeConnected
      ? '<strong>YouTube Shorts: Đã kết nối</strong>. Sẵn sàng đăng và hẹn giờ.'
      : '<strong>YouTube Shorts: Chưa kết nối tài khoản</strong>';
  }
  if ($('ytConnInline')) $('ytConnInline').textContent = st.youtubeConnected ? 'Đã kết nối YouTube Shorts' : 'Chưa kết nối tài khoản (mở Cài đặt)';

  if ($('ttRedirectUriInput')) $('ttRedirectUriInput').value = st.tiktokRedirectUri || '';
  if ($('ttClientKeyInput') && st.tiktokClientKey) $('ttClientKeyInput').value = st.tiktokClientKey;
  if ($('ttSecretHint')) $('ttSecretHint').textContent = st.tiktokSecretHint ? `Đã lưu Secret (${st.tiktokSecretHint})` : '';
  const ttCard = $('ttConnStatusCard');
  if (ttCard) {
    ttCard.className = `conn-card ${st.tiktokConnected ? 'on' : ''}`;
    ttCard.innerHTML = st.tiktokConnected
      ? '<strong>TikTok: Đã kết nối</strong>. Sẵn sàng lưu nháp (Inbox) hoặc đăng trực tiếp.'
      : '<strong>TikTok: Chưa kết nối tài khoản</strong>';
  }
  if ($('ttConnInline')) $('ttConnInline').textContent = st.tiktokConnected ? 'Đã kết nối TikTok' : 'Chưa kết nối tài khoản (mở Cài đặt)';

  const eps = st.episodes || [];
  if (!state.episodeId && eps.length) state.episodeId = eps[0];
  fillSelectOptions($('episodeSelect'), eps, state.episodeId);

  if (!state.digestDate) {
    state.digestDate = st.digests?.[0] || todayStr();
    $('newsDateInput').value = state.digestDate;
  }
}

// ---------- Tab 1: Digest & Selection ----------
function updatePillarCounts() {
  const counts = { all: state.digestItems.length, vnindex: 0, banking_trade: 0, import_export: 0, tariffs: 0, geopolitics_vn: 0 };
  for (const it of state.digestItems) {
    if (it.pillar && Object.prototype.hasOwnProperty.call(counts, it.pillar)) {
      counts[it.pillar] += 1;
    }
  }
  Object.entries(counts).forEach(([k, v]) => {
    const el = $(`cnt-${k}`);
    if (el) el.textContent = v;
  });
}

async function loadDigest(date) {
  state.digestDate = date;
  try {
    const res = await api(`/api/digest/${encodeURIComponent(date)}`);
    const items = res.digest?.items || res.digest || [];
    state.digestItems = Array.isArray(items) ? items : [];
    state.selectedIds.clear();
    $('digestMeta').textContent = `Đã tải ${state.digestItems.length} tin ngày ${date}`;
  } catch {
    state.digestItems = [];
    $('digestMeta').textContent = `Chưa có bản tin ngày ${date}`;
  }
  updatePillarCounts();
  renderNewsGrid();
}

function toggleNewsSelection(key) {
  if (state.selectedIds.has(key)) state.selectedIds.delete(key);
  else state.selectedIds.add(key);
  renderNewsGrid();
}

function renderNewsGrid() {
  const grid = $('newsGrid');
  const q = state.searchQuery.toLowerCase().trim();
  const filtered = state.digestItems.filter((it) => {
    if (state.pillarFilter !== 'all' && it.pillar !== state.pillarFilter) return false;
    if (q) {
      const hay = `${it.title || ''} ${it.summary || ''} ${it.source || ''} ${it.pillar || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (!filtered.length) {
    grid.innerHTML = '<div class="empty-state">Không có tin phù hợp bộ lọc. Bấm <strong>Lấy 20 tin mới hôm nay</strong> để tải bản mới.</div>';
    $('selectedCount').textContent = state.selectedIds.size;
    return;
  }

  grid.innerHTML = filtered.map((it, idx) => {
    const itemUrl = getItemUrl(it);
    const hasValidUrl = /^https?:\/\//i.test(itemUrl);
    const key = itemUrl || it.title;
    const isSel = state.selectedIds.has(key);
    const idxLabel = String(idx + 1).padStart(2, '0');
    const pillarLabel = PILLAR_LABELS[it.pillar] || it.pillar || 'Tin kinh tế';
    const thumb = it.image_url
      ? `<div class="news-thumb-wrap"><img class="news-thumb" src="${esc(it.image_url)}" alt="${esc(it.title || 'Ảnh tin tức')}" loading="lazy" /><span class="news-card-num" aria-hidden="true">${idxLabel}</span></div>`
      : `<div class="news-thumb-wrap"><div class="news-thumb-placeholder">${ICONS.img}<span>Chưa có ảnh xem trước</span></div><span class="news-card-num" aria-hidden="true">${idxLabel}</span></div>`;
    const sourceLinkHtml = hasValidUrl
      ? `<a class="nzn-blur-link news-source-link" href="${esc(itemUrl)}" target="_blank" rel="noopener noreferrer">Đọc bài gốc ${ICONS.ext}</a>`
      : `<span class="muted-text">Không có link bài gốc</span>`;
    return `
      <article class="news-card ${isSel ? 'selected' : ''}" data-key="${esc(key)}" tabindex="0" role="checkbox" aria-checked="${isSel}">
        ${thumb}
        <div class="news-body">
          <div class="news-meta">
            <span class="tag tag-${esc(it.pillar || 'vnindex')}">${esc(pillarLabel)}</span>
            <span class="muted-text">${esc(it.source || '')}</span>
          </div>
          <div class="news-title">${esc(it.title || '')}</div>
          <div class="news-summary">${esc(it.summary || '')}</div>
          <div class="news-foot">
            ${sourceLinkHtml}
            <span class="check-indicator">${isSel ? `${ICONS.check} Đã chọn` : `${ICONS.plus} Chọn tin`}</span>
          </div>
        </div>
      </article>
    `;
  }).join('');

  observeCardReveals(grid, '.news-card');

  grid.querySelectorAll('img.news-thumb').forEach((img) => {
    img.addEventListener('error', () => {
      const ph = document.createElement('div');
      ph.className = 'news-thumb-placeholder';
      ph.innerHTML = `${ICONS.img}<span>Không tải được ảnh nguồn</span>`;
      img.replaceWith(ph);
    }, { once: true });
  });

  grid.querySelectorAll('.news-card').forEach((card) => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('a, button')) return;
      toggleNewsSelection(card.dataset.key);
    });
    card.addEventListener('keydown', (e) => {
      if (e.target.closest('a, button')) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleNewsSelection(card.dataset.key);
      }
    });
  });
  $('selectedCount').textContent = state.selectedIds.size;
}

function getSelectedItems() {
  return state.digestItems.filter((it) => state.selectedIds.has(getItemUrl(it) || it.title));
}

// ---------- Tab 2: Episode Studio ----------
async function loadEpisode(id) {
  if (!id) return;
  const res = await api(`/api/episode/${encodeURIComponent(id)}`);
  state.episodeId = id;
  state.episode = res.episode;
  state.stats = res.stats;
  state.activeSceneIdx = Math.min(state.activeSceneIdx, Math.max(0, (res.episode.scenes || []).length - 1));
  state.dirty = false;
  $('episodeSelect').value = id;
  if (res.episode.voice && [...$('voiceSelect').options].some((o) => o.value === res.episode.voice)) {
    $('voiceSelect').value = res.episode.voice;
  }
  if (res.episode.speed !== undefined && [...$('speedSelect').options].some((o) => Number(o.value) === Number(res.episode.speed))) {
    $('speedSelect').value = String(Number(res.episode.speed));
  }
  $('commitMsgInput').value = `content(${id}): cập nhật kịch bản`;
  if ($('autoTitleInput')) {
    const rawT = String(res.episode.title || `TRÀ ĐÁ KINH TẾ ${id}`).trim();
    const trimmedT = rawT.length > 88 ? rawT.slice(0, 88).replace(/\s+\S*$/, '').trim() : rawT;
    $('autoTitleInput').value = `${trimmedT} #Shorts`;
  }
  if ($('autoDescInput')) $('autoDescInput').value = `${res.episode.note || 'Bản tin sâu kinh tế Việt Nam.'}\n#kinhtevietnam #vnindex #trada #shorts`;
  updateLiveStatPill();
  renderStudio();
  renderPublishChecklist();
  if (state.activeTab === 'studio') playTextBlockEnter($('studioEpTitle'), { maxEnterMs: 360, holdMs: 50 });
  if (state.activeTab === 'publish') loadLocalOutputs();
}

function updateAbbrWarnings(activeSceneId = null) {
  const abbrs = [];
  (state.episode?.script?.lines || []).forEach((l) => {
    detectAbbrsClient(l.vo).forEach((a) => { if (!abbrs.includes(a)) abbrs.push(a); });
  });
  const warnEl = $('abbrWarnPill');
  const expandBtn = $('autoExpandVoBtn');
  if (warnEl && expandBtn) {
    if (abbrs.length) {
      warnEl.textContent = `Viết tắt trong lời đọc: ${abbrs.join(', ')}`;
      warnEl.classList.remove('hidden');
      expandBtn.classList.remove('hidden');
    } else {
      warnEl.classList.add('hidden');
      expandBtn.classList.add('hidden');
    }
  }
  const inlineWrap = $('inlineAbbrWrap');
  if (inlineWrap && activeSceneId) {
    const ln = getLineById(activeSceneId);
    const voAbbr = ln ? detectAbbrsClient(ln.vo) : [];
    if (voAbbr.length) {
      inlineWrap.innerHTML = `<div class="abbr-alert"><span>Phát hiện từ viết tắt: <strong>${esc(voAbbr.join(', '))}</strong></span><button class="btn btn-xs btn-outline" id="inlineExpandBtn" type="button">Mở rộng ngay</button></div>`;
      if ($('inlineExpandBtn')) $('inlineExpandBtn').addEventListener('click', autoExpandVo);
    } else {
      inlineWrap.innerHTML = '';
    }
  }
}

function renderStudio() {
  if (!state.episode) return;
  const scenes = state.episode.scenes || [];
  const { words, dur, frames } = computeLiveWordStats();
  $('studioEpTitle').textContent = state.episode.title ? `${state.episodeId}: ${state.episode.title}` : state.episodeId;
  $('studioEpMeta').textContent = `${scenes.length} cảnh • ${words} từ • ~${dur}s (~${frames} khung hình ở 30fps)`;
  $('sceneCountLabel').textContent = scenes.length;

  updateAbbrWarnings();

  const photoStatus = state.stats?.photoStatus || {};
  $('sceneList').innerHTML = scenes.map((sc, i) => {
    const isBumper = sc.type === 'intro' || sc.type === 'outro_card';
    const hasPhoto = Boolean(photoStatus[sc.id]?.exists);
    const line = getLineById(sc.id);
    const hasAbbr = line ? detectAbbrsClient(line.vo).length > 0 : false;
    const estS = sceneDurationEst(sc);
    return `
      <button class="scene-item ${i === state.activeSceneIdx ? 'active' : ''}" data-idx="${i}" type="button">
        <div class="scene-item-top">
          <span>#${i + 1} ${esc(sc.id)}</span>
          <span>~${estS}s</span>
        </div>
        <div class="scene-item-title">${esc(sc.headline || sc.badge || sc.id)}</div>
        <div class="scene-item-badges">
          <span class="mini-badge dur">${esc(SET_SHORT_LABELS[sc.set || 'cafe'] || sc.set || 'cafe')}</span>
          <span class="mini-badge">${esc(SHOT_SHORT_LABELS[sc.shot || 'medium'] || sc.shot || 'medium')}</span>
          ${!isBumper ? `<span class="mini-badge ${hasPhoto ? 'ok' : 'warn'}">${hasPhoto ? 'Ảnh 896×448' : 'Thiếu ảnh'}</span>` : '<span class="mini-badge ok">Mở/Kết</span>'}
          ${hasAbbr ? '<span class="mini-badge warn">Viết tắt</span>' : ''}
        </div>
      </button>
    `;
  }).join('');

  $('sceneList').querySelectorAll('.scene-item').forEach((el) => {
    el.addEventListener('click', () => {
      state.activeSceneIdx = Number(el.dataset.idx);
      renderStudio();
    });
  });

  renderSceneEditor();
  renderPreview();
}

function renderSceneEditor() {
  const pane = $('sceneEditorPane');
  const scenes = state.episode?.scenes || [];
  const sc = scenes[state.activeSceneIdx];
  if (!sc) {
    pane.innerHTML = '<div class="empty-state">Chưa có cảnh nào. Bấm <strong>Thêm cảnh</strong>.</div>';
    return;
  }
  const isBumper = sc.type === 'intro' || sc.type === 'outro_card';
  const line = getLineById(sc.id);
  const photo = state.stats?.photoStatus?.[sc.id];
  const st = state.status || {};
  const voAbbr = line ? detectAbbrsClient(line.vo) : [];
  const bullets = Array.isArray(sc.bullets) ? sc.bullets : [];
  const flow = Array.isArray(sc.flow_arrows) ? sc.flow_arrows : ['', '', ''];
  const callout = sc.callout || { value: '', label: '', trend: 'neutral' };

  pane.innerHTML = `
    <div class="editor-section-head">
      <span>Cảnh #${state.activeSceneIdx + 1}: <code>${esc(sc.id)}</code> (~${sceneDurationEst(sc)}s)</span>
      <div style="display:flex;gap:6px;">
        <button class="btn btn-xs btn-outline" id="moveUpBtn" type="button" ${state.activeSceneIdx === 0 ? 'disabled' : ''} aria-label="Chuyển cảnh lên">${ICONS.up}</button>
        <button class="btn btn-xs btn-outline" id="moveDownBtn" type="button" ${state.activeSceneIdx >= scenes.length - 1 ? 'disabled' : ''} aria-label="Chuyển cảnh xuống">${ICONS.down}</button>
        <button class="btn btn-xs btn-danger" id="delSceneBtn" type="button">${ICONS.trash}<span>Xoá</span></button>
      </div>
    </div>

    ${!isBumper ? `
      <label class="field">
        <span>Lời thoại MC đọc (viết đầy đủ tiếng Việt, không viết tắt)</span>
        <textarea id="edVo" class="input" rows="4">${esc(line?.vo || '')}</textarea>
        <div id="inlineAbbrWrap">${voAbbr.length ? `<div class="abbr-alert"><span>Phát hiện từ viết tắt: <strong>${esc(voAbbr.join(', '))}</strong></span><button class="btn btn-xs btn-outline" id="inlineExpandBtn" type="button">Mở rộng ngay</button></div>` : ''}</div>
      </label>
    ` : `<div class="muted-text" style="margin-bottom:10px;">Cảnh chuyển <strong>${sc.type === 'intro' ? 'mở đầu' : 'kết thúc'}</strong> (không có lời thoại đọc).</div>`}

    <div class="two-col">
      <label class="field"><span>Nhãn trên bảng</span><input id="edBadge" class="input" value="${esc(sc.badge || '')}" /></label>
      <label class="field"><span>Tiêu đề lớn</span><input id="edHeadline" class="input" value="${esc(sc.headline || '')}" /></label>
    </div>

    <label class="field">
      <span>Ý phụ trên bảng (mỗi dòng 1 ý, tối đa 3 dòng)</span>
      <textarea id="edBullets" class="input" rows="2">${esc(bullets.join('\n'))}</textarea>
    </label>

    <div class="editor-section">
      <div class="editor-section-head"><span>Bối cảnh, góc máy và diễn xuất</span></div>
      <div class="three-col">
        <label class="field"><span>Bối cảnh</span><select id="edSet" class="input">${(st.sets || []).map((v) => `<option value="${esc(v)}" ${v === sc.set ? 'selected' : ''}>${esc(SET_LABELS[v] || v)}</option>`).join('')}</select></label>
        <label class="field"><span>Góc máy</span><select id="edShot" class="input">${(st.shots || []).map((v) => `<option value="${esc(v)}" ${v === sc.shot ? 'selected' : ''}>${esc(SHOT_LABELS[v] || v)}</option>`).join('')}</select></label>
        <label class="field"><span>Ánh sáng</span><select id="edLight" class="input">${(st.lights || []).map((v) => `<option value="${esc(v)}" ${v === sc.light ? 'selected' : ''}>${esc(LIGHT_LABELS[v] || v)}</option>`).join('')}</select></label>
      </div>
      <div class="three-col">
        <label class="field"><span>Nhân vật phụ</span><select id="edGuest" class="input">${(st.guests || ['']).map((v) => `<option value="${esc(v)}" ${v === (sc.guest || '') ? 'selected' : ''}>${esc(GUEST_LABELS[v] ?? (v || 'Không có'))}</option>`).join('')}</select></label>
        <label class="field"><span>Cử chỉ tay</span><select id="edGesture" class="input">${(st.gestures || ['']).map((v) => `<option value="${esc(v)}" ${v === (sc.gesture || '') ? 'selected' : ''}>${esc(GESTURE_LABELS[v] ?? (v || 'Mặc định'))}</option>`).join('')}</select></label>
        <label class="field"><span>Biểu cảm MC</span><select id="edMood" class="input">${(st.moods || []).map((v) => `<option value="${esc(v)}" ${v === sc.mood ? 'selected' : ''}>${esc(MOOD_LABELS[v] || v)}</option>`).join('')}</select></label>
      </div>
    </div>

    <div class="editor-section">
      <div class="editor-section-head"><span>Số liệu nổi bật góc trên và thanh tiến trình</span></div>
      <div class="three-col">
        <label class="field"><span>Giá trị</span><input id="edCallVal" class="input" placeholder="1.573" value="${esc(callout.value || '')}" /></label>
        <label class="field"><span>Nhãn</span><input id="edCallLbl" class="input" placeholder="VN-INDEX" value="${esc(callout.label || '')}" /></label>
        <label class="field"><span>Xu hướng</span><select id="edCallTrend" class="input">
          <option value="up" ${callout.trend === 'up' ? 'selected' : ''}>Tăng (▲)</option>
          <option value="down" ${callout.trend === 'down' ? 'selected' : ''}>Giảm (▼)</option>
          <option value="neutral" ${!callout.trend || callout.trend === 'neutral' ? 'selected' : ''}>Trung tính (●)</option>
        </select></label>
      </div>
      <div class="three-col">
        <label class="field"><span>Bước 1</span><input id="edFlow0" class="input" value="${esc(flow[0] || '')}" /></label>
        <label class="field"><span>Bước 2</span><input id="edFlow1" class="input" value="${esc(flow[1] || '')}" /></label>
        <label class="field"><span>Bước 3</span><input id="edFlow2" class="input" value="${esc(flow[2] || '')}" /></label>
      </div>
    </div>

    ${!isBumper ? `
      <div class="editor-section">
        <div class="editor-section-head"><span>Ảnh bảng tin 896×448</span></div>
        <div class="photo-box">
          ${photo?.webPath ? `<img src="${esc(photo.webPath)}?v=${Date.now()}" alt="Ảnh bảng tin cảnh ${esc(sc.id)}" />` : '<div class="photo-empty">Chưa có ảnh thật. Dán link ảnh báo hoặc link bài viết bên dưới để tải và cắt về chuẩn 896×448.</div>'}
        </div>
        <div class="inline-fetch" style="margin-bottom:8px;">
          <input id="edPhotoUrl" class="input" placeholder="Dán link ảnh hoặc link bài báo (VnExpress, Tuổi Trẻ, VnEconomy...)" aria-label="URL ảnh hoặc bài báo" />
          <button class="btn btn-cyan" id="fetchImgBtn" type="button">Tải &amp; Cắt ảnh</button>
        </div>
        <div class="two-col">
          <label class="field"><span>Ghi nguồn ảnh</span><input id="edArtCredit" class="input" value="${esc(sc.art_credit || '')}" /></label>
          <label class="field"><span>Mô tả tạo ảnh dự phòng (tiếng Anh)</span><input id="edArtPrompt" class="input" value="${esc(sc.art_prompt || '')}" /></label>
        </div>
      </div>
    ` : ''}
  `;

  const markDirty = () => {
    state.dirty = true;
    updateLiveStatPill();
    renderPreview();
  };

  if ($('inlineExpandBtn')) {
    $('inlineExpandBtn').addEventListener('click', autoExpandVo);
  }
  if (!isBumper && $('edVo')) {
    $('edVo').addEventListener('input', (e) => {
      let ln = getLineById(sc.id);
      if (!ln) {
        if (!state.episode.script) state.episode.script = { lines: [] };
        ln = { id: sc.id, vo: '' };
        state.episode.script.lines.push(ln);
      }
      ln.vo = e.target.value;
      updateAbbrWarnings(sc.id);
      markDirty();
    });
  }
  $('edBadge').addEventListener('input', (e) => { sc.badge = e.target.value; markDirty(); });
  $('edHeadline').addEventListener('input', (e) => { sc.headline = e.target.value; markDirty(); });
  $('edBullets').addEventListener('input', (e) => {
    sc.bullets = e.target.value.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 3);
    markDirty();
  });
  $('edSet').addEventListener('change', (e) => { sc.set = e.target.value; markDirty(); });
  $('edShot').addEventListener('change', (e) => { sc.shot = e.target.value; markDirty(); });
  $('edLight').addEventListener('change', (e) => { sc.light = e.target.value; markDirty(); });
  $('edGuest').addEventListener('change', (e) => { if (e.target.value) sc.guest = e.target.value; else delete sc.guest; markDirty(); });
  $('edGesture').addEventListener('change', (e) => { if (e.target.value) sc.gesture = e.target.value; else delete sc.gesture; markDirty(); });
  $('edMood').addEventListener('change', (e) => { sc.mood = e.target.value; markDirty(); });

  const syncCallout = () => {
    const val = $('edCallVal').value.trim();
    const lbl = $('edCallLbl').value.trim();
    if (!val && !lbl) delete sc.callout;
    else sc.callout = { value: val, label: lbl, trend: $('edCallTrend').value };
    markDirty();
  };
  ['edCallVal', 'edCallLbl', 'edCallTrend'].forEach((id) => $(id).addEventListener('input', syncCallout));

  const syncFlow = () => {
    const arr = [$('edFlow0').value, $('edFlow1').value, $('edFlow2').value].map((x) => x.trim()).filter(Boolean);
    if (arr.length >= 2) sc.flow_arrows = arr;
    else delete sc.flow_arrows;
    markDirty();
  };
  ['edFlow0', 'edFlow1', 'edFlow2'].forEach((id) => $(id).addEventListener('input', syncFlow));

  if ($('edArtCredit')) $('edArtCredit').addEventListener('input', (e) => { sc.art_credit = e.target.value; markDirty(); });
  if ($('edArtPrompt')) $('edArtPrompt').addEventListener('input', (e) => { sc.art_prompt = e.target.value; markDirty(); });

  if ($('fetchImgBtn')) {
    $('fetchImgBtn').addEventListener('click', async () => {
      const url = $('edPhotoUrl').value.trim();
      if (!url) return toast('Dán URL ảnh hoặc link bài báo trước nha.', 'err');
      $('fetchImgBtn').disabled = true;
      try {
        const res = await api('/api/fetch-image', {
          method: 'POST',
          body: JSON.stringify({ episodeId: state.episodeId, sceneId: sc.id, url }),
        });
        if (!state.stats.photoStatus) state.stats.photoStatus = {};
        state.stats.photoStatus[sc.id] = { exists: true, webPath: res.webPath };
        toast('Đã tải và crop ảnh 896×448 thành công!', 'ok');
        renderStudio();
      } catch (err) {
        toast(err.message, 'err');
      } finally {
        $('fetchImgBtn').disabled = false;
      }
    });
  }

  $('moveUpBtn').addEventListener('click', () => {
    if (state.activeSceneIdx <= 0) return;
    const i = state.activeSceneIdx;
    [scenes[i - 1], scenes[i]] = [scenes[i], scenes[i - 1]];
    state.activeSceneIdx = i - 1;
    state.dirty = true;
    renderStudio();
  });
  $('moveDownBtn').addEventListener('click', () => {
    if (state.activeSceneIdx >= scenes.length - 1) return;
    const i = state.activeSceneIdx;
    [scenes[i + 1], scenes[i]] = [scenes[i], scenes[i + 1]];
    state.activeSceneIdx = i + 1;
    state.dirty = true;
    renderStudio();
  });
  $('delSceneBtn').addEventListener('click', () => {
    if (!confirm(`Xoá cảnh "${sc.id}"?`)) return;
    scenes.splice(state.activeSceneIdx, 1);
    if (state.episode.script?.lines) {
      state.episode.script.lines = state.episode.script.lines.filter((l) => l.id !== sc.id);
    }
    state.activeSceneIdx = Math.max(0, state.activeSceneIdx - 1);
    state.dirty = true;
    renderStudio();
  });
}

function renderPreview() {
  const scenes = state.episode?.scenes || [];
  const sc = scenes[state.activeSceneIdx];
  const boardEl = $('storyboardPreview');
  const iframe = $('threePreviewIframe');
  if (!sc) return;

  const pct = scenes.length > 1 ? (state.activeSceneIdx / (scenes.length - 1)) * 100 : 100;
  $('playerProgressFill').style.width = `${pct.toFixed(1)}%`;
  $('playerIndexLabel').textContent = `${state.activeSceneIdx + 1} / ${scenes.length}`;

  if (state.show3d) {
    if (!state.status?.engineReady) {
      toast('Máy này chưa tải bộ nhân vật 3D. Video 3D được dựng trên Colab, tại đây bạn có thể xem trước dạng khung hình.', 'err');
      state.show3d = false;
      $('toggle3dPreviewBtn').querySelector('span').textContent = 'Xem 3D';
    } else {
      boardEl.classList.add('hidden');
      iframe.classList.remove('hidden');
      const midT = (Number(sc.start || 0) + Number(sc.end || (sc.start || 0) + 2)) / 2;
      const targetSrc = `/engine/mc.html?episode=${encodeURIComponent(state.episodeId)}&t=${midT.toFixed(2)}`;
      if (!iframe.src.includes(`/engine/mc.html?episode=${encodeURIComponent(state.episodeId)}`)) {
        iframe.src = targetSrc;
      } else {
        iframe.contentWindow?.postMessage({ type: 'seek', t: midT }, '*');
      }
      return;
    }
  }

  iframe.classList.add('hidden');
  boardEl.classList.remove('hidden');
  const accent = sc.accent || '#F59E0B';
  const lightBg = {
    morning: 'linear-gradient(180deg, #22304a 0%, #5c4b34 66%, #131926 100%)',
    alert_red: 'linear-gradient(180deg, #2d141a 0%, #4d1b22 66%, #110d14 100%)',
    studio_blue: 'linear-gradient(180deg, #0d1d33 0%, #173459 66%, #0b1320 100%)',
    gold_warm: 'linear-gradient(180deg, #332714 0%, #59411b 66%, #16120c 100%)',
    sunrise_2027: 'linear-gradient(180deg, #3c3a62 0%, #a56c54 66%, #1f1b2b 100%)',
  }[sc.light || 'morning'] || 'linear-gradient(180deg, #1b2436 0%, #0f1522 100%)';

  const photo = state.stats?.photoStatus?.[sc.id];
  const line = getLineById(sc.id);
  const sampleWords = String(line?.vo || '').split(/\s+/).filter(Boolean).slice(0, 3);
  const captionHtml = sampleWords.length
    ? `${esc(sampleWords[0])} <em>${esc(sampleWords[1] || '')}</em> ${esc(sampleWords[2] || '')}`
    : '';
  const flow = Array.isArray(sc.flow_arrows) && sc.flow_arrows.length >= 2
    ? `<div class="pv-flow" style="border-color:${esc(accent)}">${sc.flow_arrows.slice(0, 3).map((x, idx, arr) => `<span class="${idx === arr.length - 1 ? 'last' : ''}" style="${idx === arr.length - 1 ? `background:${esc(accent)}` : ''}">${esc(x)}</span>`).join('›')}</div>`
    : '';
  const trendColor = sc.callout?.trend === 'up' ? '#22C55E' : sc.callout?.trend === 'down' ? '#EF4444' : '#FBBF24';
  const trendArrow = sc.callout?.trend === 'up' ? '▲' : sc.callout?.trend === 'down' ? '▼' : '●';
  const calloutHtml = sc.callout?.value
    ? `<div class="pv-callout" style="border-color:${trendColor}"><div class="pv-callout-val">${trendArrow} ${esc(sc.callout.value)}</div><div class="pv-callout-lbl" style="color:${trendColor}">${esc(sc.callout.label || '')}</div></div>`
    : '';

  boardEl.style.background = lightBg;
  boardEl.innerHTML = `
    <div class="pv-brand"><i></i> ${esc(state.episode?.show_title || 'TRÀ ĐÁ KINH TẾ')}</div>
    ${calloutHtml}
    ${flow}
    <div class="pv-board" style="border-color:${esc(accent)}">
      ${photo?.webPath ? `<img class="pv-board-img" src="${esc(photo.webPath)}" alt="" />` : ''}
      <div class="pv-board-body">
        <div class="pv-badge" style="background:${esc(accent)}">${esc(sc.badge || '')}</div>
        <div class="pv-headline">${esc(sc.headline || '')}</div>
        <ul class="pv-bullets">${(sc.bullets || []).slice(0, 3).map((b) => `<li>${esc(b)}</li>`).join('')}</ul>
      </div>
    </div>
    ${captionHtml ? `<div class="pv-caption">${captionHtml}</div>` : ''}
    <div class="pv-stage-meta">
      <span class="pv-stage-chip">${esc(SET_SHORT_LABELS[sc.set || 'cafe'] || sc.set || 'cafe')}</span>
      <span class="pv-stage-chip">${esc(SHOT_SHORT_LABELS[sc.shot || 'medium'] || sc.shot || 'medium')}</span>
      <span class="pv-stage-chip">${esc(MOOD_LABELS[sc.mood || 'talk'] || sc.mood || 'talk')}</span>
      ${sc.guest ? `<span class="pv-stage-chip">+ ${esc(GUEST_SHORT_LABELS[sc.guest] || sc.guest)}</span>` : ''}
    </div>
  `;
}

async function autoExpandVo() {
  if (!state.episodeId) return;
  try {
    const res = await api('/api/episode/auto-expand-vo', {
      method: 'POST',
      body: JSON.stringify({ episodeId: state.episodeId }),
    });
    state.episode = res.episode;
    state.stats = res.stats;
    state.dirty = false;
    updateLiveStatPill();
    renderStudio();
    toast(res.changes.length ? `Đã tự mở rộng viết tắt ở ${res.changes.length} dòng thoại!` : 'Không còn từ viết tắt nào cần sửa.', 'ok');
  } catch (err) {
    toast(err.message, 'err');
  }
}

async function saveCurrentEpisode() {
  if (!state.episode || !state.episodeId) return;
  try {
    const res = await api(`/api/episode/${encodeURIComponent(state.episodeId)}`, {
      method: 'PUT',
      body: JSON.stringify({ episode: state.episode }),
    });
    state.stats = res.stats;
    state.dirty = false;
    updateLiveStatPill();
    renderStudio();
    renderPublishChecklist();
    toast(`Đã lưu ${state.episodeId}.json thành công!`, 'ok');
  } catch (err) {
    toast(`Lỗi lưu file: ${err.message}`, 'err');
  }
}

// ---------- Tab 3: Publish Checklist ----------
function renderPublishChecklist() {
  if (!state.episode) {
    $('qaChecklist').innerHTML = '<li class="qa-item warn">Chưa chọn số phát sóng nào.</li>';
    return;
  }
  const { words, dur, frames } = computeLiveWordStats();
  const abbrs = [];
  (state.episode.script?.lines || []).forEach((l) => {
    detectAbbrsClient(l.vo).forEach((a) => { if (!abbrs.includes(a)) abbrs.push(a); });
  });
  const spoken = (state.episode.scenes || []).filter((s) => s.type !== 'intro' && s.type !== 'outro_card');
  const photoReady = spoken.filter((s) => state.stats?.photoStatus?.[s.id]?.exists).length;
  const hasDisc = state.stats?.hasDisclaimer;

  const rows = [
    { cls: abbrs.length === 0 ? 'ok' : 'bad', label: 'Không còn từ viết tắt trong lời đọc', val: abbrs.length === 0 ? 'Đạt (0 viết tắt)' : `Phát hiện: ${abbrs.join(', ')}` },
    { cls: words >= 420 && words <= 720 ? 'ok' : 'warn', label: 'Độ dài bản tin sâu (420 đến 720 từ)', val: `${words} từ (~${dur}s / ~${frames} khung)` },
    { cls: photoReady >= spoken.length ? 'ok' : 'warn', label: 'Ảnh bảng tin thật 896×448 sẵn sàng', val: `${photoReady}/${spoken.length} cảnh` },
    { cls: hasDisc ? 'ok' : 'bad', label: 'Có dòng miễn trừ trách nhiệm tài chính', val: hasDisc ? 'Đạt' : 'Thiếu' },
    { cls: state.dirty ? 'warn' : 'ok', label: 'Đã lưu toàn bộ chỉnh sửa trên máy', val: state.dirty ? 'Chưa lưu' : 'Đã lưu' },
  ];
  $('qaChecklist').innerHTML = rows.map((r) => `<li class="qa-item ${r.cls}"><span>${esc(r.label)}</span><strong>${esc(r.val)}</strong></li>`).join('');
}

// ---------- Tab 3: Automation Jobs & Local Outputs ----------
function closeJobStream() {
  if (state.jobEventSource) {
    state.jobEventSource.close();
    state.jobEventSource = null;
  }
}

function renderActiveJob(job) {
  const panel = $('activeJobPanel');
  const cancelBtn = $('cancelActiveJobBtn');
  if (!job) {
    panel.innerHTML = '<span class="muted-text">Chưa có tiến trình nào. Bấm <strong>Chạy trọn gói</strong> để bắt đầu.</span>';
    cancelBtn.classList.add('hidden');
    return;
  }
  if (job.status === 'running' || job.status === 'queued') cancelBtn.classList.remove('hidden');
  else cancelBtn.classList.add('hidden');

  const stCls = job.status === 'done' ? 'pass' : job.status === 'failed' ? 'fail' : job.status === 'running' ? 'warn' : '';
  const stepsHtml = (job.steps || []).map((s) => `
    <div class="step-box ${esc(s.status)}">
      <div class="step-box-label">${esc(s.label)}</div>
      <div class="step-box-detail">${esc(s.detail || s.status)}</div>
    </div>
  `).join('');

  const links = [];
  if (job.outputs?.youtubeUrl) links.push(`<a class="btn btn-xs btn-primary" href="${esc(job.outputs.youtubeUrl)}" target="_blank" rel="noreferrer">Mở YouTube Shorts</a>`);
  if (job.outputs?.tiktokPublishId) links.push(`<span class="state-badge ok">TikTok: ${esc(job.outputs.tiktokStatus || 'SENT')}</span>`);
  const videoHtml = job.outputs?.webMp4
    ? `<div class="job-video-wrap"><video class="job-video-player" controls preload="metadata" src="${esc(job.outputs.webMp4)}"></video><div style="display:flex;flex-direction:column;gap:8px;"><strong>Video local sẵn sàng</strong><span class="muted-text">${esc(job.outputs.webMp4)}</span><div style="display:flex;gap:8px;flex-wrap:wrap;">${links.join('')}</div></div></div>`
    : (links.length ? `<div style="display:flex;gap:8px;margin-top:8px;">${links.join('')}</div>` : '');

  const logsText = (job.logs || []).slice(-80).join('\n') || 'Đang chờ log...';
  panel.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
      <div><strong>${esc(job.id)}</strong> • Tập <code>${esc(job.episodeId)}</code> <span class="state-badge ${stCls}">${esc(job.status)}</span></div>
      <span class="muted-text">${esc((job.updatedAt || '').replace('T', ' ').slice(0, 19))}</span>
    </div>
    ${job.error ? `<div class="abbr-alert" style="margin-top:8px;">${esc(job.error)}</div>` : ''}
    <div class="stepper">${stepsHtml}</div>
    ${videoHtml}
    <pre class="log-box" style="margin-top:10px;">${esc(logsText)}</pre>
  `;
}

function attachJobStream(jobId) {
  closeJobStream();
  const es = new EventSource(`/api/jobs/${encodeURIComponent(jobId)}/stream`);
  state.jobEventSource = es;
  es.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data);
      if (msg.job) {
        const idx = state.jobs.findIndex((j) => j.id === msg.job.id);
        if (idx >= 0) state.jobs[idx] = msg.job;
        else state.jobs.unshift(msg.job);
        if (state.activeJobId === msg.job.id) renderActiveJob(msg.job);
        if (['done', 'failed', 'cancelled'].includes(msg.job.status)) {
          closeJobStream();
          loadLocalOutputs();
        }
      }
    } catch {}
  };
  es.onerror = () => { closeJobStream(); };
}

async function loadJobs() {
  try {
    const res = await api('/api/jobs');
    state.jobs = res.jobs || [];
    if (!state.activeJobId && state.jobs.length) state.activeJobId = state.jobs[0].id;
    const active = state.jobs.find((j) => j.id === state.activeJobId) || null;
    renderActiveJob(active);
    if (active && (active.status === 'running' || active.status === 'queued')) {
      attachJobStream(active.id);
    }
    $('jobsHistoryList').innerHTML = state.jobs.slice(0, 8).map((j) => {
      const cls = j.status === 'done' ? 'ok' : j.status === 'failed' ? 'fail' : 'warn';
      return `<div class="job-row ${j.id === state.activeJobId ? 'active' : ''}" data-job="${esc(j.id)}">
        <span><strong>${esc(j.episodeId)}</strong> • <code>${esc(j.id)}</code></span>
        <span><span class="state-badge ${cls}">${esc(j.status)}</span> <span class="muted-text">${esc((j.createdAt || '').replace('T', ' ').slice(0, 16))}</span></span>
      </div>`;
    }).join('');
    $('jobsHistoryList').querySelectorAll('.job-row').forEach((row) => {
      row.addEventListener('click', () => {
        state.activeJobId = row.dataset.job;
        const j = state.jobs.find((x) => x.id === state.activeJobId);
        renderActiveJob(j);
        if (j && (j.status === 'running' || j.status === 'queued')) attachJobStream(j.id);
        else closeJobStream();
      });
    });
  } catch {}
}

async function loadLocalOutputs() {
  if (!state.episodeId) return;
  try {
    const res = await api(`/api/outputs/${encodeURIComponent(state.episodeId)}`);
    const files = res.files || [];
    if (!files.length) {
      $('localOutputsArea').innerHTML = '<span class="muted-text">Chưa có video trên máy cho tập này. Bấm <strong>Chỉ dựng video</strong> để tải MP4 về.</span>';
      return;
    }
    $('localOutputsArea').innerHTML = `<div class="drive-file-list">${files.map((f) => {
      const mb = (f.size / (1024 * 1024)).toFixed(1);
      return `<div class="drive-file-row"><span>${ICONS.file} <a href="${esc(f.url)}" target="_blank" style="color:var(--cyan);text-decoration:none;">${esc(f.name)}</a></span><span class="muted-text">${mb} MB • Local</span></div>`;
    }).join('')}</div>`;
  } catch {}
}

async function startAutomationJob(overrides = {}) {
  if (!state.episodeId) return toast('Chọn 1 tập trước khi chạy!', 'err');
  if (state.dirty) await saveCurrentEpisode();
  const payload = {
    episodeId: state.episodeId,
    renderColab: $('autoRenderColabChk').checked,
    gpu: $('autoGpuSelect').value,
    voice: $('voiceSelect').value,
    speed: Number($('speedSelect').value),
    fps: 30,
    workers: 4,
    backupDrive: $('autoBackupDriveChk').checked,
    uploadYouTube: $('autoUploadYtChk').checked,
    youtubePrivacy: $('autoYtPrivacySelect').value,
    youtubePublishAt: $('autoYtScheduleInput').value ? new Date($('autoYtScheduleInput').value).toISOString() : '',
    uploadTikTok: $('autoUploadTtChk').checked,
    tiktokMode: $('autoTtModeSelect').value,
    title: $('autoTitleInput').value.trim(),
    description: $('autoDescInput').value.trim(),
    ...overrides,
  };
  try {
    const res = await api('/api/jobs/start', { method: 'POST', body: JSON.stringify(payload) });
    state.activeJobId = res.job.id;
    toast(`Đã bắt đầu tiến trình ${res.job.id}.`, 'ok');
    await loadJobs();
    attachJobStream(res.job.id);
  } catch (err) {
    toast(err.message, 'err');
  }
}

// ---------- Tab 4: Pipeline Health & Self-Test ----------
async function loadPipelineHealth() {
  try {
    const res = await api('/api/pipeline/health');
    const checks = res.checks || [];
    const hasFail = checks.some((c) => c.status === 'fail');
    const hasWarn = checks.some((c) => c.status === 'warn');
    const dot = $('headerHealthDot');
    dot.className = `status-dot ${hasFail ? 'fail' : hasWarn ? 'warn' : 'ok'}`;

    $('healthGrid').innerHTML = checks.map((c) => `
      <article class="health-card ${esc(c.status)}">
        <div class="health-card-top">
          <span class="health-label">${esc(c.label)}</span>
          <span class="state-badge ${esc(c.status)}">${esc(c.status)}</span>
        </div>
        <div class="health-summary">${esc(c.summary)}</div>
        <div class="health-detail">${esc(c.detail || '')}</div>
      </article>
    `).join('');
  } catch (err) {
    $('healthGrid').innerHTML = `<div class="empty-state">Lỗi kiểm tra health: ${esc(err.message)}</div>`;
  }
}

async function runPipelineSelfTests() {
  const btn = $('runSelfTestBtn');
  btn.disabled = true;
  const orig = btn.innerHTML;
  btn.innerHTML = '<span>Đang chạy 7 bài kiểm tra...</span>';
  $('testResultsList').innerHTML = '<div class="empty-state">Đang kiểm tra cú pháp, phụ đề theo kịch bản, ranh giới câu, quy định nội dung, kích thước ảnh và công cụ đăng bài...</div>';
  try {
    const res = await api('/api/pipeline/test', {
      method: 'POST',
      body: JSON.stringify({ episodeId: state.episodeId }),
    });
    const pill = $('testSummaryPill');
    pill.classList.remove('hidden', 'warn', 'fail');
    if (res.failed > 0) pill.classList.add('fail');
    else if (res.warned > 0) pill.classList.add('warn');
    pill.textContent = `${res.passed}/${res.total} PASS${res.warned ? ` • ${res.warned} WARN` : ''}${res.failed ? ` • ${res.failed} FAIL` : ''} • ${res.durationMs}ms`;

    const tabBadge = $('pipelineTabBadge');
    tabBadge.classList.remove('hidden', 'warn', 'fail');
    if (res.failed > 0) { tabBadge.classList.add('fail'); tabBadge.textContent = `${res.failed} FAIL`; }
    else if (res.warned > 0) { tabBadge.classList.add('warn'); tabBadge.textContent = `${res.passed}/${res.total}`; }
    else { tabBadge.textContent = `${res.passed}/${res.total}`; }

    $('testResultsList').innerHTML = (res.results || []).map((t, idx) => `
      <details class="test-card" ${t.status !== 'pass' || idx === 1 ? 'open' : ''}>
        <summary>
          <div class="test-card-left">
            <span class="state-badge ${esc(t.status)}">${esc(t.status)}</span>
            <span>${esc(t.name)}</span>
          </div>
          <div class="test-card-meta">
            <span class="muted-text">${esc(t.summary)}</span>
            <span class="mini-badge dur">${t.durationMs}ms</span>
          </div>
        </summary>
        <pre class="test-details-body">${esc(t.details || '')}</pre>
      </details>
    `).join('');
    toast(`Hoàn tất kiểm tra: ${res.passed}/${res.total} đạt (${res.durationMs}ms)`, res.failed ? 'err' : 'ok');
  } catch (err) {
    $('testResultsList').innerHTML = `<div class="empty-state">Lỗi chạy test: ${esc(err.message)}</div>`;
    toast(err.message, 'err');
  } finally {
    btn.disabled = false;
    btn.innerHTML = orig;
  }
}

async function testGeminiConnection(overrideKey = '') {
  try {
    const res = await api('/api/pipeline/test-gemini', {
      method: 'POST',
      body: JSON.stringify({
        apiKey: overrideKey,
        model: $('geminiModelSelect').value,
      }),
    });
    toast(`Gemini kết nối tốt (${res.model}), phản hồi "${res.reply}" trong ${res.latencyMs}ms.`, 'ok');
  } catch (err) {
    toast(err.message, 'err');
  }
}

// ---------- Wire Events ----------
function wireEvents() {
  if ($('themeToggleBtn')) {
    $('themeToggleBtn').addEventListener('click', () => {
      const cur = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
      const next = cur === 'light' ? 'dark' : 'light';
      applyTheme(next);
      if (vortexSweep) vortexSweep.trigger(380);
      toast(`Đã chuyển sang giao diện ${next === 'light' ? 'sáng' : 'tối'}.`, 'ok');
    });
  }

  document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
    attachHoverTextBlock(btn);
  });
  $('healthQuickBtn').addEventListener('click', () => setActiveTab('pipeline'));
  $('jumpPipelineTestBtn').addEventListener('click', () => { setActiveTab('pipeline'); runPipelineSelfTests(); });

  $('episodeSelect').addEventListener('change', (e) => {
    const nextId = e.target.value;
    if (state.dirty && !confirm('Bạn có thay đổi chưa lưu. Chuyển số phát sóng và bỏ các thay đổi này?')) {
      e.target.value = state.episodeId;
      return;
    }
    loadEpisode(nextId);
  });
  $('voiceSelect').addEventListener('change', (e) => {
    if (state.episode) {
      state.episode.voice = e.target.value;
      state.dirty = true;
      updateLiveStatPill();
      renderPublishChecklist();
    }
  });
  $('speedSelect').addEventListener('change', (e) => {
    if (state.episode) {
      state.episode.speed = Number(e.target.value);
      state.dirty = true;
    }
    updateLiveStatPill();
    if (state.activeTab === 'studio') renderStudio();
    renderPublishChecklist();
  });

  $('pillarChips').querySelectorAll('.chip').forEach((ch) => {
    ch.addEventListener('click', () => {
      $('pillarChips').querySelectorAll('.chip').forEach((x) => x.classList.remove('active'));
      ch.classList.add('active');
      state.pillarFilter = ch.dataset.pillar;
      renderNewsGrid();
    });
  });
  $('newsSearchInput').addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderNewsGrid();
  });
  $('newsDateInput').addEventListener('change', (e) => loadDigest(e.target.value));
  $('clearSelectBtn').addEventListener('click', () => {
    state.selectedIds.clear();
    renderNewsGrid();
  });

  $('collectNewsBtn').addEventListener('click', async () => {
    const date = $('newsDateInput').value || todayStr();
    const btn = $('collectNewsBtn');
    const orig = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span>Đang lấy 20 tin...</span>';
    try {
      const res = await api('/api/collect', { method: 'POST', body: JSON.stringify({ date, limit: 20 }) });
      state.digestDate = date;
      state.digestItems = res.digest?.items || [];
      $('digestMeta').textContent = `Vừa lấy xong ${state.digestItems.length} tin mới ngày ${date}`;
      toast(`Đã lấy ${state.digestItems.length} tin kinh tế Việt Nam.`, 'ok');
      updatePillarCounts();
      renderNewsGrid();
    } catch (err) {
      toast(`Lấy tin thất bại: ${err.message}`, 'err');
    } finally {
      btn.disabled = false;
      btn.innerHTML = orig;
    }
  });

  $('scaffoldBtn').addEventListener('click', async () => {
    const items = getSelectedItems();
    if (!items.length) return toast('Tick chọn ít nhất 1 tin trước nhé!', 'err');
    $('scaffoldBtn').disabled = true;
    try {
      const res = await api('/api/episode/scaffold', {
        method: 'POST',
        body: JSON.stringify({
          date: $('newsDateInput').value || todayStr(),
          items,
          voice: $('voiceSelect').value,
          speed: Number($('speedSelect').value),
        }),
      });
      await refreshStatus();
      await loadEpisode(res.id);
      const okImg = (res.imageResults || []).filter((r) => r.ok).length;
      toast(`Đã tạo khung ${res.id}.json và tải ${okImg}/${res.imageResults.length} ảnh thật!`, 'ok');
      setActiveTab('studio');
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      $('scaffoldBtn').disabled = false;
    }
  });

  $('genGeminiBtn').addEventListener('click', async () => {
    const items = getSelectedItems();
    if (!items.length) return toast('Tick chọn ít nhất 1 tin trước nhé!', 'err');
    $('genGeminiBtn').disabled = true;
    const orig = $('genGeminiBtn').textContent;
    $('genGeminiBtn').textContent = 'Gemini đang viết...';
    try {
      const res = await api('/api/ai/generate-script', {
        method: 'POST',
        body: JSON.stringify({
          provider: 'gemini',
          date: $('newsDateInput').value || todayStr(),
          items,
          voice: $('voiceSelect').value,
          speed: Number($('speedSelect').value),
          extraNotes: $('extraNotesInput').value,
        }),
      });
      await refreshStatus();
      await loadEpisode(res.id);
      const okImg = (res.imageResults || []).filter((r) => r.ok).length;
      toast(`Gemini (${res.model}) đã viết xong ${res.id}.json + kéo ${okImg} ảnh!`, 'ok');
      setActiveTab('studio');
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      $('genGeminiBtn').disabled = false;
      $('genGeminiBtn').textContent = orig;
    }
  });

  $('genAntigravityBtn').addEventListener('click', async () => {
    const items = getSelectedItems();
    if (!items.length) return toast('Tick chọn ít nhất 1 tin trước nhé!', 'err');
    $('genAntigravityBtn').disabled = true;
    try {
      const res = await api('/api/ai/generate-script', {
        method: 'POST',
        body: JSON.stringify({
          provider: 'antigravity',
          date: $('newsDateInput').value || todayStr(),
          items,
          voice: $('voiceSelect').value,
          speed: Number($('speedSelect').value),
          extraNotes: $('extraNotesInput').value,
        }),
      });
      if (res.mode === 'launched') {
        toast(`Đã mở hội thoại Antigravity mới (${res.conversationId})!`, 'ok');
      } else {
        $('promptModalNote').textContent = `Đã lưu request tại ${res.requestFile}. (${res.reason || 'Copy prompt bên dưới dán vào Antigravity.'})`;
        $('promptModalText').value = res.prompt;
        openModal('promptModal');
      }
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      $('genAntigravityBtn').disabled = false;
    }
  });

  $('autoExpandVoBtn').addEventListener('click', autoExpandVo);
  $('addSceneBtn').addEventListener('click', () => {
    if (!state.episode) return;
    const sid = `scene_${Date.now().toString().slice(-4)}`;
    const insertAt = Math.max(0, state.episode.scenes.length - 1);
    state.episode.scenes.splice(insertAt, 0, {
      id: sid, start: 0, end: 12, set: 'cafe', shot: 'medium', light: 'morning',
      mood: 'talk', clip: 'agree', badge: 'TIN BỔ SUNG', headline: 'TIÊU ĐỀ MỚI',
      bullets: ['Ý chính 1', 'Ý chính 2'], accent: '#F59E0B', cam: [[0, 1.56, 3.8], [0, 1.5, -0.45], 44],
    });
    if (!state.episode.script) state.episode.script = { lines: [] };
    state.episode.script.lines.push({ id: sid, vo: 'Nội dung lời thoại mới ở đây.' });
    state.activeSceneIdx = insertAt;
    state.dirty = true;
    renderStudio();
  });

  $('saveEpisodeBtn').addEventListener('click', saveCurrentEpisode);
  window.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      saveCurrentEpisode();
    } else if (e.key === 'Escape') {
      ['settingsModal', 'promptModal', 'newEpModal'].forEach((id) => {
        if (!$(id).classList.contains('hidden')) closeModal(id);
      });
    }
  });

  // Preview Player controls
  $('prevSceneBtn').addEventListener('click', () => {
    stopPlayback();
    if (!state.episode?.scenes?.length) return;
    state.activeSceneIdx = (state.activeSceneIdx - 1 + state.episode.scenes.length) % state.episode.scenes.length;
    renderStudio();
  });
  $('nextSceneBtn').addEventListener('click', () => {
    stopPlayback();
    if (!state.episode?.scenes?.length) return;
    state.activeSceneIdx = (state.activeSceneIdx + 1) % state.episode.scenes.length;
    renderStudio();
  });
  $('playPreviewBtn').addEventListener('click', () => {
    if (state.playTimer) {
      stopPlayback();
      return;
    }
    if (!state.episode?.scenes?.length) return;
    $('playPreviewBtn').innerHTML = `${ICONS.pause}<span>Dừng</span>`;
    state.playTimer = setInterval(() => {
      state.activeSceneIdx = (state.activeSceneIdx + 1) % state.episode.scenes.length;
      renderStudio();
    }, 1800);
  });

  $('toggle3dPreviewBtn').addEventListener('click', () => {
    state.show3d = !state.show3d;
    $('toggle3dPreviewBtn').querySelector('span').textContent = state.show3d ? 'Về khung 2D' : 'Xem 3D';
    renderPreview();
  });

  $('publishGitBtn').addEventListener('click', async () => {
    if (!state.episodeId) return;
    if (state.dirty) await saveCurrentEpisode();
    $('publishGitBtn').disabled = true;
    $('publishLogBox').classList.remove('hidden');
    $('publishLogBox').textContent = 'Đang commit & push lên origin/main...';
    try {
      const res = await api('/api/publish', {
        method: 'POST',
        body: JSON.stringify({
          episodeId: state.episodeId,
          voice: $('voiceSelect').value,
          speed: Number($('speedSelect').value),
          updateColabDefaults: $('updateColabDefaultsChk').checked,
          commitMessage: $('commitMsgInput').value,
        }),
      });
      $('publishLogBox').textContent = `PUSHED ${res.commitHash}\n${res.output || ''}`;
      toast(`Đã push lên GitHub (${res.commitHash})!`, 'ok');
      await refreshStatus();
    } catch (err) {
      $('publishLogBox').textContent = `ERROR: ${err.message}`;
      toast(err.message, 'err');
    } finally {
      $('publishGitBtn').disabled = false;
    }
  });

  $('checkDriveBtn').addEventListener('click', async () => {
    if (!state.episodeId) return;
    $('checkDriveBtn').disabled = true;
    $('driveFilesArea').textContent = 'Đang kiểm tra Google Drive...';
    try {
      const res = await api(`/api/drive/outputs/${encodeURIComponent(state.episodeId)}`);
      if (!res.found) {
        $('driveFilesArea').innerHTML = `<span class="muted-text">${esc(res.message)}</span>`;
      } else {
        const rows = (res.files || []).map((f) => {
          const mb = f.size ? `${(Number(f.size) / (1024 * 1024)).toFixed(1)} MB` : '';
          return `<div class="drive-file-row"><span>${ICONS.file} ${esc(f.name)}</span><span class="muted-text">${esc(mb)} • ${esc((f.modifiedTime || '').replace('T', ' ').slice(0, 19))}</span></div>`;
        }).join('');
        $('driveFilesArea').innerHTML = `<div class="drive-file-list">${rows || '<span class="muted-text">Thư mục trống.</span>'}</div>`;
      }
    } catch (err) {
      $('driveFilesArea').innerHTML = `<span style="color:#FCA5A5">${esc(err.message)}</span>`;
    } finally {
      $('checkDriveBtn').disabled = false;
    }
  });

  // Tab 4 actions
  $('refreshHealthBtn').addEventListener('click', loadPipelineHealth);
  $('runSelfTestBtn').addEventListener('click', runPipelineSelfTests);
  $('quickTestGeminiBtn').addEventListener('click', () => testGeminiConnection());

  // Automation Center actions
  $('openAutoSettingsBtn').addEventListener('click', () => { openModal('settingsModal'); switchSettingsSubtab('colab'); });
  $('startFullAutoBtn').addEventListener('click', () => startAutomationJob());
  $('startRenderOnlyBtn').addEventListener('click', () => startAutomationJob({ renderColab: true, uploadYouTube: false, uploadTikTok: false }));
  $('startPublishOnlyBtn').addEventListener('click', () => startAutomationJob({ renderColab: false }));
  $('refreshJobsBtn').addEventListener('click', loadJobs);
  $('checkLocalOutputsBtn').addEventListener('click', loadLocalOutputs);
  $('cancelActiveJobBtn').addEventListener('click', async () => {
    if (!state.activeJobId) return;
    await api(`/api/jobs/${encodeURIComponent(state.activeJobId)}/cancel`, { method: 'POST' });
    toast('Đã gửi yêu cầu huỷ job & tắt Colab VM.', 'ok');
    loadJobs();
  });

  // Settings Modal + 4 subtabs
  const switchSettingsSubtab = (name) => {
    document.querySelectorAll('.subtab').forEach((b) => {
      const act = b.dataset.subtab === name;
      b.classList.toggle('active', act);
      b.setAttribute('aria-selected', String(act));
    });
    document.querySelectorAll('.subtab-panel').forEach((p) => p.classList.toggle('active', p.id === `subtab-${name}`));
    if ($('clearGeminiKeyBtn')) $('clearGeminiKeyBtn').classList.toggle('hidden', name !== 'ai');
  };
  document.querySelectorAll('.subtab').forEach((b) => {
    b.addEventListener('click', () => switchSettingsSubtab(b.dataset.subtab));
  });

  $('openSettingsBtn').addEventListener('click', () => { openModal('settingsModal'); switchSettingsSubtab('ai'); });
  $('closeSettingsBtn').addEventListener('click', () => closeModal('settingsModal'));
  ['settingsModal', 'newEpModal', 'promptModal'].forEach((id) => {
    $(id).addEventListener('click', (e) => {
      if (e.target === $(id)) closeModal(id);
    });
  });
  $('testGeminiModalBtn').addEventListener('click', () => testGeminiConnection($('geminiKeyInput').value));
  $('copyColabCmdBtn').addEventListener('click', async () => {
    await navigator.clipboard.writeText($('colabAuthCmdInput').value);
    toast('Đã copy lệnh: .venv/bin/colab auth', 'ok');
  });
  $('checkColabAuthBtn').addEventListener('click', async () => {
    try {
      const res = await api('/api/colab/auth-status', { method: 'POST' });
      const card = $('colabCliStatusCard');
      card.className = `conn-card ${res.authenticated ? 'on' : ''}`;
      card.innerHTML = res.authenticated
        ? `<strong>Colab CLI: ĐÃ ĐĂNG NHẬP</strong><br/>${esc(res.message)}`
        : `<strong>Colab CLI: Chưa đăng nhập</strong><br/>${esc(res.message)}`;
    } catch (err) { toast(err.message, 'err'); }
  });
  $('copyYtUriBtn').addEventListener('click', async () => {
    await navigator.clipboard.writeText($('ytRedirectUriInput').value);
    toast('Đã copy YouTube Redirect URI', 'ok');
  });
  $('copyTtUriBtn').addEventListener('click', async () => {
    await navigator.clipboard.writeText($('ttRedirectUriInput').value);
    toast('Đã copy TikTok Redirect URI', 'ok');
  });
  const saveAllSettings = async () => {
    await api('/api/settings', {
      method: 'POST',
      body: JSON.stringify({
        geminiApiKey: $('geminiKeyInput').value,
        geminiModel: $('geminiModelSelect').value,
        defaultVoice: $('settingsVoiceSelect').value,
        defaultSpeed: Number($('settingsSpeedSelect').value),
        ghToken: $('ghTokenInput').value,
        hfToken: $('hfTokenInput').value,
        youtubeClientId: $('ytClientIdInput').value,
        youtubeClientSecret: $('ytClientSecretInput').value,
        tiktokClientKey: $('ttClientKeyInput').value,
        tiktokClientSecret: $('ttClientSecretInput').value,
      }),
    });
    ['geminiKeyInput', 'ghTokenInput', 'hfTokenInput', 'ytClientSecretInput', 'ttClientSecretInput'].forEach((id) => { $(id).value = ''; });
    await refreshStatus();
  };
  $('saveSettingsBtn').addEventListener('click', async () => {
    try {
      await saveAllSettings();
      closeModal('settingsModal');
      toast('Đã lưu cài đặt kết nối.', 'ok');
    } catch (err) {
      toast(err.message, 'err');
    }
  });
  $('connectYtBtn').addEventListener('click', async () => {
    try {
      await saveAllSettings();
      window.open('/api/oauth/youtube/start', '_blank', 'width=560,height=680');
    } catch (err) { toast(err.message, 'err'); }
  });
  $('disconnectYtBtn').addEventListener('click', async () => {
    await api('/api/settings', { method: 'POST', body: JSON.stringify({ clearYouTube: true }) });
    await refreshStatus();
    toast('Đã ngắt kết nối YouTube.', 'ok');
  });
  $('connectTtBtn').addEventListener('click', async () => {
    try {
      await saveAllSettings();
      window.open('/api/oauth/tiktok/start', '_blank', 'width=560,height=680');
    } catch (err) { toast(err.message, 'err'); }
  });
  $('disconnectTtBtn').addEventListener('click', async () => {
    await api('/api/settings', { method: 'POST', body: JSON.stringify({ clearTikTok: true }) });
    await refreshStatus();
    toast('Đã ngắt kết nối TikTok.', 'ok');
  });
  window.addEventListener('message', (ev) => {
    if (ev.data?.type === 'oauth-done') {
      toast(`Đã kết nối ${ev.data.provider === 'youtube' ? 'YouTube Shorts' : 'TikTok'} thành công!`, 'ok');
      refreshStatus();
    }
  });
  $('clearGeminiKeyBtn').addEventListener('click', async () => {
    try {
      await api('/api/settings', { method: 'POST', body: JSON.stringify({ clearGeminiKey: true }) });
      await refreshStatus();
      toast('Đã xoá Gemini API Key.', 'ok');
    } catch (err) {
      toast(err.message, 'err');
    }
  });

  // New Episode Modal
  $('openNewEpBtn').addEventListener('click', () => {
    $('newEpIdInput').value = todayStr();
    $('newEpTitleInput').value = `Bản tin sâu VN ${todayStr()}`;
    openModal('newEpModal');
  });
  $('closeNewEpBtn').addEventListener('click', () => closeModal('newEpModal'));
  $('cancelNewEpBtn').addEventListener('click', () => closeModal('newEpModal'));
  $('createNewEpConfirmBtn').addEventListener('click', async () => {
    try {
      const res = await api('/api/episode/create-blank', {
        method: 'POST',
        body: JSON.stringify({
          episodeId: $('newEpIdInput').value.trim(),
          title: $('newEpTitleInput').value.trim(),
        }),
      });
      closeModal('newEpModal');
      await refreshStatus();
      await loadEpisode(res.id);
      setActiveTab('studio');
      toast(`Đã tạo tập mới ${res.id}!`, 'ok');
    } catch (err) {
      toast(err.message, 'err');
    }
  });

  // Prompt modal
  $('closePromptModalBtn').addEventListener('click', () => closeModal('promptModal'));
  $('copyPromptBtn').addEventListener('click', async () => {
    await navigator.clipboard.writeText($('promptModalText').value);
    toast('Đã copy prompt! Dán vào Antigravity chat nhé.', 'ok');
  });
}

(async () => {
  applyTheme(localStorage.getItem('nzn-theme') || 'dark');
  initScrollRail($('nznScrollRail'));
  vortexBg = createVortexBackground($('nznVortexBg'));
  vortexSweep = createVortexTransition($('nznVortexSweep'));

  wireEvents();
  vortexSweep.trigger(560);
  const firstTitle = $('panel-news')?.querySelector('[data-nzn-title]');
  if (firstTitle) playTextBlockEnter(firstTitle, { maxEnterMs: 460, holdMs: 90 });

  await refreshStatus();
  await loadDigest(state.digestDate);
  if (state.episodeId) await loadEpisode(state.episodeId);
  loadPipelineHealth();
})().catch((err) => {
  toast(`Lỗi khởi tạo bảng điều khiển: ${err.message}`, 'err');
});
