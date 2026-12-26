import {
  initScrollRail,
  playTextBlockEnter,
  createVortexBackground,
  createVortexTransition,
} from './nzn-motion.js';
import {
  runVipPreloader,
  initOvalScrollReveals,
  initDirectionMarquee,
  initHorizontalTrack,
  initSplitConverge,
  initCascadingGallery,
  initFanOutShowcase,
  initSmoothAnchors,
} from './landing-motion.js';

let landingControllers = [];
function destroyLandingControllers() {
  for (const ctrl of landingControllers) ctrl?.destroy?.();
  landingControllers = [];
}

const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const SET_LABELS = {
  cafe: 'Quán trà đá vỉa hè',
  trading_floor: 'Sàn chứng khoán',
  bank_vault: 'Ngân hàng & Kho tiền',
  seaport_trade: 'Cảng biển xuất nhập khẩu',
  world_map: 'Bản đồ thế giới',
  outlook_city: 'Toàn cảnh thành phố',
};
const SHOT_LABELS = {
  medium: 'Trung cảnh',
  closeup: 'Cận mặt nhấn mạnh',
  board_hero: 'Cận bảng tin',
  low_angle: 'Góc thấp',
  side_3q: 'Góc nghiêng 3/4',
  wide_set: 'Toàn cảnh bối cảnh',
};
const LIGHT_LABELS = {
  morning: 'Sáng sớm tự nhiên',
  alert_red: 'Cảnh báo đỏ',
  studio_blue: 'Xanh bản tin',
  gold_warm: 'Vàng ấm',
  sunrise_2027: 'Bình minh',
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
const GUEST_LABELS = {
  '': 'Không có',
  neighbor: 'Khách ngồi trà đá',
  trader: 'Nhà đầu tư chứng khoán',
  captain: 'Thuyền trưởng cảng biển',
};
const GESTURE_LABELS = {
  '': 'Mặc định',
  point_board: 'Chỉ lên bảng tin',
  open_hands: 'Mở tay giải thích',
  lean_secret: 'Nghiêng người nhấn mạnh',
};

const ABBR_LIST = ['NHNN', 'NHTW', 'FED', 'Fed', 'XNK', 'BĐS', 'CK', 'KCN', 'FDI', 'GDP', 'CPI', 'BCT', 'UBCKNN', 'TPHCM', 'TP.HCM', 'USD', 'VND', 'VNĐ', 'ĐTC', 'NSNN', 'EU', 'WTO', 'CBAM', 'LNST', 'LNTT'];

function detectAbbrs(text) {
  const hits = [];
  for (const a of ABBR_LIST) {
    const e = a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(?<![0-9A-Za-zÀ-ỹ])${e}(?![0-9A-Za-zÀ-ỹ])`).test(text || '')) hits.push(a);
  }
  return hits;
}

const state = {
  user: null,
  pendingUsersCount: 0,
  channels: [],
  activeChannelSlug: '',
  activeTab: 'news',
  adminSub: 'users',
  providers: [],
  digestDate: '',
  digestItems: [],
  usedUrls: new Set(),
  pillarFilter: 'all',
  selectedLinks: new Set(),
  episodes: [],
  episodeCode: '',
  episode: null,
  activeSceneIdx: 0,
  dirty: false,
  playTimer: null,
};

let vortexBg = null;
let vortexSweep = null;
let pendingPollTimer = 0;

function toast(msg, kind = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = msg;
  $('toastStack').appendChild(el);
  setTimeout(() => el.remove(), 4200);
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

function todayICT() {
  return new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
}

function applyTheme(theme) {
  const next = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  localStorage.setItem('trada-theme', next);
  const label = next === 'light' ? 'Tối' : 'Sáng';
  if ($('landingThemeBtn')) $('landingThemeBtn').textContent = label;
  if ($('pendingThemeBtn')) $('pendingThemeBtn').textContent = label;
  if ($('wsThemeBtn')) $('wsThemeBtn').textContent = label;
  if (vortexBg) vortexBg.setTheme(next);
}

function toggleTheme() {
  const cur = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  applyTheme(cur === 'light' ? 'dark' : 'light');
  if (vortexSweep) vortexSweep.trigger(360);
}

function runPreloader() {}

function stopPendingPoll() {
  if (pendingPollTimer) {
    clearInterval(pendingPollTimer);
    pendingPollTimer = 0;
  }
}

function showView(name) {
  $('viewLanding').classList.toggle('hidden', name !== 'landing');
  $('viewPending').classList.toggle('hidden', name !== 'pending');
  $('viewApp').classList.toggle('hidden', name !== 'app');
  if (name !== 'landing') destroyLandingControllers();
  if (name !== 'pending') stopPendingPoll();
}

const ROLE_LABELS_VI = {
  admin: 'Quản trị viên',
  editor: 'Biên tập viên',
  viewer: 'Chỉ xem',
};

function fmtICTDateTime(iso) {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return String(iso).slice(0, 16).replace('T', ' ');
  }
}

function renderPendingView(user) {
  if (location.pathname !== '/pending') {
    window.history.replaceState({}, '', '/pending');
  }
  showView('pending');

  const isDisabled = user.status === 'disabled';
  const pill = $('pendingStatusPill');
  pill.classList.toggle('is-disabled', isDisabled);
  $('pendingStatusLabel').textContent = isDisabled ? 'CHƯA ĐƯỢC CẤP QUYỀN' : 'ĐANG CHỜ PHÊ DUYỆT';

  $('pendingTitle').textContent = isDisabled ? 'Tài khoản đã bị tạm khoá' : 'Tài khoản đang chờ duyệt';
  $('pendingSubtitle').textContent = isDisabled
    ? 'Tài khoản Google này hiện chưa được phép truy cập hệ thống hoặc đã bị quản trị viên tạm khoá. Nếu có nhầm lẫn, vui lòng liên hệ quản trị viên.'
    : 'Khu vực làm việc chỉ mở cho thành viên được quản trị viên xác nhận. Yêu cầu của bạn đã được ghi nhận, vui lòng chờ duyệt hoặc gửi lời nhắn giới thiệu bên dưới.';

  const avatarEl = $('pendingAvatar');
  const initials = String(user.name || user.email || 'TD').trim().slice(0, 2).toUpperCase();
  if (user.avatar_url) {
    avatarEl.innerHTML = `<img src="${esc(user.avatar_url)}" alt="" referrerpolicy="no-referrer" />`;
  } else {
    avatarEl.textContent = initials;
  }

  $('pendingNameText').textContent = user.name || 'Thành viên mới';
  $('pendingEmailText').textContent = user.email || '';
  $('pendingTimeText').textContent = user.created_at ? `Gửi yêu cầu lúc ${fmtICTDateTime(user.created_at)} (GMT+7)` : '';

  $('pendingSteps').classList.toggle('hidden', isDisabled);
  $('pendingNoteForm').classList.toggle('hidden', isDisabled);
  $('pendingRefreshBtn').classList.toggle('hidden', isDisabled);
  $('pendingAutoHint').classList.toggle('hidden', isDisabled);

  if (!isDisabled) {
    $('pendingNoteInput').value = user.request_note || '';
    const savedEl = $('pendingNoteSaved');
    if (user.request_note) {
      savedEl.textContent = `Đã lưu lời nhắn: "${user.request_note}"`;
      savedEl.classList.remove('hidden');
    } else {
      savedEl.classList.add('hidden');
    }

    stopPendingPoll();
    pendingPollTimer = setInterval(async () => {
      if (document.hidden || $('viewPending').classList.contains('hidden')) return;
      try {
        const me = await api('/api/me');
        if (me.user?.status === 'active') {
          stopPendingPoll();
          toast('Tài khoản đã được quản trị viên duyệt!', 'ok');
          await bootstrapSession();
        } else if (me.user?.status === 'disabled') {
          renderPendingView(me.user);
        }
      } catch {
        // Silent retry on next interval
      }
    }, 10000);
  }
}

function getActiveChannel() {
  return state.channels.find((c) => c.slug === state.activeChannelSlug) || state.channels[0] || null;
}

// ---------------- LANDING & AUTH ----------------

const SHOWCASE_CATALOG = [
  {
    slug: 'tra-da-kinh-te',
    index: '01',
    name: 'Trà Đá Kinh Tế',
    category: 'Kinh tế & Dòng tiền',
    still: '/assets/shows/02-cafe.jpg',
    accent: '#FF3C64',
    statusType: 'active',
    statusLabel: 'Đang phát sóng',
    desc: 'Bản tin kinh tế Việt Nam, chứng khoán, ngân hàng và xuất nhập khẩu được kể lại ngắn gọn, đời thường.',
    highlights: [
      'Phân tích đủ số liệu, nguyên nhân và tác động thực tế tới ví tiền.',
      'Phát sóng khung giờ sáng mỗi ngày trên TikTok và YouTube Shorts.',
    ],
    format: 'Video dọc 9:16 • 2 đến 3 phút',
    cadence: 'Mỗi sáng',
  },
  {
    slug: 'co-the-ban-chua-biet',
    index: '02',
    name: 'Có Thể Bạn Chưa Biết',
    category: 'Tri thức ngắn',
    still: '/assets/shows/08-outlook.jpg',
    accent: '#38BDF8',
    statusType: 'draft',
    statusLabel: 'Sắp ra mắt',
    desc: 'Những câu chuyện khoa học, lịch sử và sự thật thú vị quanh cuộc sống được gói gọn trong 60 giây.',
    highlights: [
      'Mở đầu bằng câu hỏi gây tò mò, có kiểm chứng nguồn rõ ràng.',
      'Minh hoạ chuyển động trực quan, dễ xem khi lướt nhanh.',
    ],
    format: 'Video dọc 9:16 • 60 đến 90 giây',
    cadence: '3 đến 5 tập mỗi tuần',
  },
  {
    slug: 'nhip-cong-nghe',
    index: '03',
    name: 'Nhịp Công Nghệ',
    category: 'Công nghệ & Số',
    still: '/assets/shows/03-vnindex.jpg',
    accent: '#22C55E',
    statusType: 'draft',
    statusLabel: 'Định hướng',
    desc: 'Cập nhật xu hướng công nghệ mới, thiết bị và công cụ làm việc theo cách dễ tiếp cận nhất.',
    highlights: [
      'Tập trung vào ứng dụng thực tế thay vì thuật ngữ khó hiểu.',
      'Giúp người xem bắt kịp thay đổi nhanh của đời sống số.',
    ],
    format: 'Video dọc 9:16 • 60 đến 120 giây',
    cadence: 'Dự kiến',
  },
  {
    slug: 'ban-do-the-gioi',
    index: '04',
    name: 'Bản Đồ Thế Giới',
    category: 'Địa lý & Thương mại',
    still: '/assets/shows/06-worldmap.jpg',
    accent: '#F59E0B',
    statusType: 'draft',
    statusLabel: 'Định hướng',
    desc: 'Kể chuyện thế giới thông qua bản đồ trực quan, các tuyến vận tải biển và những biến động toàn cầu.',
    highlights: [
      'Mũi tên chuyển động rõ ràng nối các quốc gia và chuỗi cung ứng.',
      'Liên hệ trực tiếp tới bức tranh khu vực Đông Nam Á.',
    ],
    format: 'Video dọc 9:16 • 90 đến 150 giây',
    cadence: 'Dự kiến',
  },
  {
    slug: 'tai-chinh-doi-song',
    index: '05',
    name: 'Tài Chính Đời Sống',
    category: 'Chi tiêu & Tiết kiệm',
    still: '/assets/shows/04-bank.jpg',
    accent: '#C7CBD4',
    statusType: 'draft',
    statusLabel: 'Định hướng',
    desc: 'Kiến thức quản lý chi tiêu, lãi suất, lạm phát và tiết kiệm cá nhân gần gũi cho người trẻ.',
    highlights: [
      'Ví dụ sát đời sống thường ngày, tránh lý thuyết khô khan.',
      'Luôn giữ tinh thần tham khảo, không tư vấn đầu tư cá nhân.',
    ],
    format: 'Video dọc 9:16 • 60 đến 90 giây',
    cadence: 'Dự kiến',
  },
];

async function renderLanding() {
  showView('landing');
  const noticeEl = $('landingAuthNotice');
  noticeEl.classList.add('hidden');
  noticeEl.textContent = '';

  let landingData = null;
  try {
    landingData = await api('/api/public/landing');
  } catch (err) {
    toast(err.message, 'err');
  }

  // Fix stale ?auth_error=oauth_not_configured once Google OAuth is actually enabled
  const params = new URLSearchParams(location.search);
  const authErr = params.get('auth_error');
  if (authErr) {
    const isStaleOauthErr = authErr === 'oauth_not_configured' && landingData?.googleOAuthReady;
    if (!isStaleOauthErr) {
      const msgMap = {
        oauth_not_configured: 'Chức năng đăng nhập Google đang được quản trị viên kích hoạt.',
        invalid_state: 'Phiên đăng nhập vừa hết hạn, vui lòng bấm đăng nhập lại.',
        token_exchange_failed: 'Không hoàn tất được xác thực Google, vui lòng thử lại.',
        email_unverified: 'Email Google chưa được xác minh.',
      };
      noticeEl.textContent = msgMap[authErr] || 'Đăng nhập chưa thành công, vui lòng thử lại.';
      noticeEl.classList.remove('hidden');
    }
    window.history.replaceState({}, '', '/');
  }

  if (landingData?.devBypassEnabled) {
    $('heroDevLoginBtn').classList.remove('hidden');
  }

  // Merge live DB statuses into orbital showcase items
  const liveBySlug = new Map((landingData?.channels || []).map((c) => [c.slug, c]));
  const orbitItems = SHOWCASE_CATALOG.map((item) => {
    const live = liveBySlug.get(item.slug);
    if (!live) return item;
    return {
      ...item,
      name: live.name || item.name,
      statusType: live.status === 'active' ? 'active' : 'draft',
      statusLabel: live.status === 'active' ? 'Đang phát sóng' : 'Sắp ra mắt',
    };
  });

  destroyLandingControllers();
  const root = $('viewLanding');
  const ovalCtrl = initOvalScrollReveals(root);
  landingControllers = [
    ovalCtrl,
    initSmoothAnchors(root),
    initDirectionMarquee(root),
    initHorizontalTrack($('showcaseReel')),
    initSplitConverge(root.querySelector('[data-otot-section]')),
    initCascadingGallery(root.querySelector('[data-helmet-grid]'), $('stillLightbox')),
    initFanOutShowcase({
      sectionEl: $('showcaseOrbit'),
      wrapEl: $('fanOutStage'),
      annotationEl: $('orbitAnnotation'),
      dotsEl: $('orbitDots'),
      prevBtn: $('orbitPrevBtn'),
      nextBtn: $('orbitNextBtn'),
      items: orbitItems,
    }),
  ];

  runVipPreloader($('preloader'), () => {
    ovalCtrl.unlockHero();
  });
}

// ---------------- WORKSPACE SWITCHING ----------------

function renderChannelBar() {
  const bar = $('channelSwitcherBar');
  const chHtml = state.channels.map((c) => `
    <button class="ch-pill ${state.activeTab !== 'admin' && c.slug === state.activeChannelSlug ? 'active' : ''}" data-slug="${esc(c.slug)}" type="button">
      <i style="background:${esc(c.accent_color || '#FF3C64')}"></i>
      <span>${esc(c.name)}</span>
    </button>
  `).join('');
  const pendingBadge = state.pendingUsersCount > 0
    ? `<span class="pending-count-badge">${state.pendingUsersCount}</span>`
    : '';
  const adminBtn = state.user?.global_role === 'admin'
    ? `<button class="ch-pill admin-pill ${state.activeTab === 'admin' ? 'active' : ''}" data-admin="1" type="button">Quản trị viên${pendingBadge}</button>`
    : '';
  bar.innerHTML = chHtml + adminBtn;

  bar.querySelectorAll('[data-slug]').forEach((b) => {
    b.addEventListener('click', () => {
      state.activeChannelSlug = b.dataset.slug;
      state.selectedLinks.clear();
      state.pillarFilter = 'all';
      setTab(state.activeTab === 'admin' ? 'news' : state.activeTab);
      loadChannelData();
    });
  });
  const adm = bar.querySelector('[data-admin]');
  if (adm) {
    adm.addEventListener('click', () => setTab('admin'));
  }
}

function setTab(tab) {
  if (tab !== 'studio' && state.playTimer) {
    clearInterval(state.playTimer);
    state.playTimer = null;
  }
  state.activeTab = tab;
  $('channelTabs').classList.toggle('hidden', tab === 'admin');
  $('selectionDock').classList.toggle('hidden', tab !== 'news');

  document.querySelectorAll('#channelTabs .tab').forEach((b) => {
    const act = b.dataset.tab === tab;
    b.classList.toggle('active', act);
    b.setAttribute('aria-selected', String(act));
  });
  document.querySelectorAll('.tab-panel').forEach((p) => {
    p.classList.toggle('active', p.id === `panel-${tab}`);
  });
  renderChannelBar();

  if (window.innerWidth > 640) {
    const activePanel = $(`panel-${tab}`);
    const titleEl = activePanel?.querySelector('[data-nzn-title]');
    if (titleEl) playTextBlockEnter(titleEl, { maxEnterMs: 260, holdMs: 30 });
  }

  if (tab === 'admin') loadAdminOverview();
  if (tab === 'publish') loadJobs();
  if (tab === 'studio') renderStudio();
}

async function loadChannelData() {
  const ch = getActiveChannel();
  if (!ch) return;
  $('wsBrandTitle').textContent = ch.name.toUpperCase();
  $('wsChannelTagline').textContent = ch.tagline || 'Biên tập video ngắn';
  $('wsChannelBadge').textContent = ch.status === 'active' ? 'ĐANG MỞ' : 'NHÁP';
  $('newsChannelSub').textContent = ch.name;
  $('jobVoiceInput').value = ch.default_voice || 'Minh Đức';
  $('jobSpeedInput').value = ch.default_speed || 1.15;

  renderPillarChips();
  await Promise.all([loadDigest(), loadEpisodes(), loadAiProvidersSelect()]);
}

function renderPillarChips() {
  const ch = getActiveChannel();
  const pillars = ch?.pillars || [];
  const box = $('pillarChips');
  box.innerHTML = `<button class="chip ${state.pillarFilter === 'all' ? 'active' : ''}" data-p="all" type="button">Tất cả (${state.digestItems.length})</button>`
    + pillars.map((p) => {
      const cnt = state.digestItems.filter((x) => x.pillar === p.key).length;
      return `<button class="chip ${state.pillarFilter === p.key ? 'active' : ''}" data-p="${esc(p.key)}" type="button">${esc(p.label)} (${cnt})</button>`;
    }).join('');
  box.querySelectorAll('.chip').forEach((b) => {
    b.addEventListener('click', () => {
      state.pillarFilter = b.dataset.p;
      renderPillarChips();
      renderNewsGrid();
    });
  });
}

async function loadAiProvidersSelect() {
  try {
    const res = await api('/api/ai/providers');
    state.providers = res.providers || [];
    const sel = $('dockProviderSelect');
    sel.innerHTML = '<option value="">AI tự động chọn (dự phòng)</option>'
      + state.providers.map((p) => {
        const tag = p.ready ? '' : p.is_local ? ' (cần tunnel public)' : ' (chưa key)';
        return `<option value="${esc(p.id)}">${esc(p.name)}${tag}</option>`;
      }).join('');
  } catch {}
}

// ---------------- TAB 1: NEWS & HEAT SCORE 0-100 ----------------

async function loadDigest(dateOverride) {
  const ch = getActiveChannel();
  if (!ch) return;
  const date = dateOverride || $('newsDateInput').value || todayICT();
  state.digestDate = date;
  $('newsDateInput').value = date;
  try {
    const res = await api(`/api/channels/${encodeURIComponent(ch.slug)}/digest/${encodeURIComponent(date)}`);
    state.usedUrls = new Set(res.usedUrls || []);
    if (res.digest && Array.isArray(res.digest.items)) {
      state.digestItems = res.digest.items;
      $('digestMeta').textContent = `${state.digestItems.length} tin (${(res.digest.sources_ok || []).length} nguồn báo) ngày ${date}`;
    } else {
      state.digestItems = [];
      $('digestMeta').textContent = `Chưa có bản tin ngày ${date}`;
      // Auto-load latest available date if today empty and no explicit override
      if (!dateOverride && res.availableDates?.length && res.availableDates[0] !== date) {
        return loadDigest(res.availableDates[0]);
      }
    }
  } catch (err) {
    state.digestItems = [];
    $('digestMeta').textContent = err.message;
  }
  renderPillarChips();
  renderNewsGrid();
}

function getFilteredNews() {
  const q = $('newsSearchInput').value.toLowerCase().trim();
  const minHeat = Number($('heatTierSelect').value || 0);
  const winHrs = $('timeWindowSelect').value;
  const hasImg = $('filterHasImg').checked;
  const hideUsed = $('filterHideUsed').checked;
  const sortBy = $('sortSelect').value;
  const nowMs = Date.now();

  const ch = getActiveChannel();
  const pillarMap = Object.fromEntries((ch?.pillars || []).map((p) => [p.key, p.label]));

  const filtered = state.digestItems.filter((it) => {
    if (state.pillarFilter !== 'all' && it.pillar !== state.pillarFilter) return false;
    if ((it.heat_score ?? 0) < minHeat) return false;
    if (hasImg && !it.image_url) return false;
    if (hideUsed && state.usedUrls.has(it.link)) return false;
    if (winHrs !== 'all' && it.published_ts) {
      const ageHrs = (nowMs - it.published_ts) / 3_600_000;
      if (ageHrs > Number(winHrs)) return false;
    }
    if (q) {
      const hay = `${it.title} ${it.summary} ${it.source} ${pillarMap[it.pillar] || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (sortBy === 'newest') filtered.sort((a, b) => (b.published_ts || 0) - (a.published_ts || 0));
  else if (sortBy === 'coverage') filtered.sort((a, b) => (b.outlet_count || 1) - (a.outlet_count || 1) || (b.heat_score || 0) - (a.heat_score || 0));
  else filtered.sort((a, b) => (b.heat_score || 0) - (a.heat_score || 0));

  return filtered;
}

function renderNewsGrid() {
  const grid = $('newsGrid');
  const ch = getActiveChannel();
  const pillarMap = Object.fromEntries((ch?.pillars || []).map((p) => [p.key, p.label]));
  const items = getFilteredNews();
  $('selectedCount').textContent = state.selectedLinks.size;

  if (!items.length) {
    grid.innerHTML = '<div class="empty-state">Chưa có tin khớp bộ lọc. Bấm <strong>Quét tin &amp; chấm điểm</strong> để cập nhật tin mới.</div>';
    return;
  }

  grid.innerHTML = items.map((it) => {
    const score = Number(it.heat_score || 0);
    const tier = score >= 80 ? 'hot' : score >= 60 ? 'warm' : 'cool';
    const b = it.heat_breakdown || {};
    const sel = state.selectedLinks.has(it.link);
    const isUsed = state.usedUrls.has(it.link);
    const hasUrl = /^https?:\/\//i.test(it.link || '');
    const pLabel = pillarMap[it.pillar] || it.pillar || 'Tin';
    return `
      <article class="news-card ${sel ? 'selected' : ''} ${isUsed ? 'is-used' : ''}" data-link="${esc(it.link)}">
        <div class="news-thumb-wrap">
          ${it.image_url ? `<img class="news-thumb" src="${esc(it.image_url)}" alt="${esc(it.title)}" loading="lazy" />` : '<div class="news-thumb-ph">Chưa có ảnh xem trước</div>'}
          <div class="news-badges-tl">
            ${(it.outlet_count || 1) >= 2 ? `<span class="mini-tag">${it.outlet_count} báo đưa</span>` : ''}
            ${it.trend_matched ? '<span class="mini-tag trend">Xu hướng VN</span>' : ''}
            ${it.top_read_matched ? '<span class="mini-tag trend">Đọc nhiều</span>' : ''}
            ${isUsed ? '<span class="mini-tag">Đã làm</span>' : ''}
          </div>
          <div class="heat-badge ${tier}" title="Điểm độ nóng trên thang 100">${score}<small>/100</small></div>
        </div>
        <div class="news-body">
          <div class="news-meta">
            <span class="pillar-tag">${esc(pLabel)}</span>
            <span class="muted-text">${esc(it.source || '')}</span>
          </div>
          <div class="news-title">${esc(it.title)}</div>
          <div class="news-summary">${esc(it.summary || '')}</div>
          <div class="heat-breakdown">
            <span>Đa báo ${b.coverage ?? 0}/30</span>
            <span>• Xu hướng ${b.trending ?? 0}/25</span>
            <span>• Mới ${b.freshness ?? 0}/20</span>
            <span>• Tác động ${b.impact ?? 0}/15</span>
            <span>• Ảnh ${b.visual ?? 0}/10</span>
          </div>
          <div class="news-foot">
            ${hasUrl ? `<a href="${esc(it.link)}" target="_blank" rel="noopener noreferrer">Đọc bài gốc ↗</a>` : '<span class="muted-text">Không có link</span>'}
            <span class="check-ind">${sel ? '✓ Đã chọn' : '+ Chọn tin'}</span>
          </div>
        </div>
      </article>
    `;
  }).join('');

  grid.querySelectorAll('img.news-thumb').forEach((img) => {
    img.addEventListener('error', () => {
      const ph = document.createElement('div');
      ph.className = 'news-thumb-ph';
      ph.textContent = 'Không tải được ảnh nguồn';
      img.replaceWith(ph);
    }, { once: true });
  });

  grid.querySelectorAll('.news-card').forEach((card) => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('a, button')) return;
      const lnk = card.dataset.link;
      if (state.selectedLinks.has(lnk)) state.selectedLinks.delete(lnk);
      else state.selectedLinks.add(lnk);
      renderNewsGrid();
    });
  });
}

// ---------------- TAB 2: STUDIO & 9:16 PREVIEW ----------------

async function loadEpisodes() {
  const ch = getActiveChannel();
  if (!ch) return;
  const res = await api(`/api/channels/${encodeURIComponent(ch.slug)}/episodes`);
  state.episodes = res.episodes || [];
  const sel = $('episodeSelect');
  sel.innerHTML = state.episodes.map((e) => `<option value="${esc(e.episode_code)}">${esc(e.episode_code)} (${e.word_count || 0} từ)</option>`).join('');
  if (state.episodes.length) {
    const pick = state.episodes.some((e) => e.episode_code === state.episodeCode)
      ? state.episodeCode
      : state.episodes[0].episode_code;
    await loadEpisode(pick);
  } else {
    state.episodeCode = '';
    state.episode = null;
    renderStudio();
  }
}

async function loadEpisode(code) {
  const ch = getActiveChannel();
  if (!ch || !code) return;
  const res = await api(`/api/channels/${encodeURIComponent(ch.slug)}/episodes/${encodeURIComponent(code)}`);
  state.episodeCode = code;
  state.episode = res.episode;
  state.activeSceneIdx = 0;
  state.dirty = false;
  $('episodeSelect').value = code;
  renderStudio();
}

function getLine(id) {
  return state.episode?.script?.lines?.find((l) => l.id === id) || null;
}

function updateAbbrUi() {
  const found = [];
  for (const ln of state.episode?.script?.lines || []) {
    for (const a of detectAbbrs(ln.vo)) if (!found.includes(a)) found.push(a);
  }
  if (found.length) {
    $('abbrWarnPill').textContent = `Viết tắt: ${found.join(', ')}`;
    $('abbrWarnPill').classList.remove('hidden');
    $('expandVoBtn').classList.remove('hidden');
  } else {
    $('abbrWarnPill').classList.add('hidden');
    $('expandVoBtn').classList.add('hidden');
  }
}

function renderStudio() {
  if (!state.episode) {
    $('studioStatText').textContent = 'Chưa có số phát sóng nào. Bấm "+ Tập mới" hoặc chọn tin viết kịch bản.';
    $('sceneList').innerHTML = '';
    $('sceneEditor').innerHTML = '<div class="empty-state">Chưa có kịch bản.</div>';
    $('storyboardPreview').innerHTML = '';
    return;
  }
  const scenes = state.episode.scenes || [];
  const words = (state.episode.script?.lines || []).map((l) => l.vo).join(' ').trim().split(/\s+/).filter(Boolean).length;
  const est = Math.round(words / (3.89 * Number(state.episode.speed || 1.15)) + 5);
  $('studioStatText').textContent = `${state.episodeCode}: ${scenes.length} cảnh • ${words} từ • ~${est}s${state.dirty ? ' • Chưa lưu' : ''}`;
  updateAbbrUi();

  $('sceneList').innerHTML = scenes.map((sc, i) => `
    <button class="scene-item ${i === state.activeSceneIdx ? 'active' : ''}" data-idx="${i}" type="button">
      <div class="muted-text">#${i + 1} ${esc(sc.id)}</div>
      <div class="scene-item-title">${esc(sc.headline || sc.badge || sc.id)}</div>
    </button>
  `).join('');
  $('sceneList').querySelectorAll('.scene-item').forEach((b) => {
    b.addEventListener('click', () => {
      state.activeSceneIdx = Number(b.dataset.idx);
      renderStudio();
    });
  });

  const sc = scenes[state.activeSceneIdx];
  if (!sc) return;
  const isBumper = sc.type === 'intro' || sc.type === 'outro_card';
  const ln = getLine(sc.id);
  const opts = (map, cur) => Object.entries(map).map(([k, v]) => `<option value="${esc(k)}" ${k === (cur || '') ? 'selected' : ''}>${esc(v)}</option>`).join('');

  $('sceneEditor').innerHTML = `
    <div class="pane-head"><span>Cảnh #${state.activeSceneIdx + 1}: ${esc(sc.id)}</span></div>
    ${!isBumper ? `
      <label class="field">
        <span>Lời thoại MC đọc (viết đầy đủ tiếng Việt, không viết tắt)</span>
        <textarea id="edVo" class="input" rows="4">${esc(ln?.vo || '')}</textarea>
      </label>
    ` : '<p class="muted-text">Cảnh chuyển mở/kết (không có lời thoại đọc).</p>'}
    <div class="two-col">
      <label class="field"><span>Nhãn trên bảng</span><input id="edBadge" class="input" value="${esc(sc.badge || '')}" /></label>
      <label class="field"><span>Tiêu đề lớn</span><input id="edHeadline" class="input" value="${esc(sc.headline || '')}" /></label>
    </div>
    <label class="field"><span>Ý phụ (mỗi dòng 1 ý)</span><textarea id="edBullets" class="input" rows="2">${esc((sc.bullets || []).join('\n'))}</textarea></label>
    <div class="three-col">
      <label class="field"><span>Bối cảnh</span><select id="edSet" class="input">${opts(SET_LABELS, sc.set || 'cafe')}</select></label>
      <label class="field"><span>Góc máy</span><select id="edShot" class="input">${opts(SHOT_LABELS, sc.shot || 'medium')}</select></label>
      <label class="field"><span>Ánh sáng</span><select id="edLight" class="input">${opts(LIGHT_LABELS, sc.light || 'morning')}</select></label>
    </div>
    <div class="three-col">
      <label class="field"><span>Nhân vật phụ</span><select id="edGuest" class="input">${opts(GUEST_LABELS, sc.guest || '')}</select></label>
      <label class="field"><span>Cử chỉ tay</span><select id="edGesture" class="input">${opts(GESTURE_LABELS, sc.gesture || '')}</select></label>
      <label class="field"><span>Biểu cảm MC</span><select id="edMood" class="input">${opts(MOOD_LABELS, sc.mood || 'talk')}</select></label>
    </div>
  `;

  const dirty = () => { state.dirty = true; updateAbbrUi(); renderPreview(); };
  if ($('edVo')) {
    $('edVo').addEventListener('input', (e) => {
      let target = getLine(sc.id);
      if (!target) { target = { id: sc.id, vo: '' }; state.episode.script.lines.push(target); }
      target.vo = e.target.value;
      dirty();
    });
  }
  $('edBadge').addEventListener('input', (e) => { sc.badge = e.target.value; dirty(); });
  $('edHeadline').addEventListener('input', (e) => { sc.headline = e.target.value; dirty(); });
  $('edBullets').addEventListener('input', (e) => { sc.bullets = e.target.value.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 3); dirty(); });
  ['edSet:set', 'edShot:shot', 'edLight:light', 'edGuest:guest', 'edGesture:gesture', 'edMood:mood'].forEach((pair) => {
    const [elId, prop] = pair.split(':');
    $(elId).addEventListener('change', (e) => {
      if (e.target.value) sc[prop] = e.target.value;
      else delete sc[prop];
      dirty();
    });
  });

  renderPreview();
}

function renderPreview() {
  const scenes = state.episode?.scenes || [];
  const sc = scenes[state.activeSceneIdx];
  $('previewIdx').textContent = scenes.length ? `${state.activeSceneIdx + 1} / ${scenes.length}` : '0 / 0';
  if (!sc) return;
  const ln = getLine(sc.id);
  const ws = String(ln?.vo || '').split(/\s+/).filter(Boolean).slice(0, 3);
  const cap = ws.length ? `${esc(ws[0])} <em>${esc(ws[1] || '')}</em> ${esc(ws[2] || '')}` : '';
  const pv = $('storyboardPreview');
  pv.style.background = sc.light === 'alert_red'
    ? 'linear-gradient(180deg,#2d141a,#110d14)'
    : sc.light === 'studio_blue'
      ? 'linear-gradient(180deg,#0d1d33,#0b1320)'
      : 'linear-gradient(180deg,#22304a,#131926)';
  pv.innerHTML = `
    <div class="pv-brand">${esc(state.episode.show_title || 'TRÀ ĐÁ STUDIO')}</div>
    <div class="pv-board" style="border-color:${esc(sc.accent || '#FF3C64')}">
      <div class="pv-badge" style="background:${esc(sc.accent || '#FF3C64')}">${esc(sc.badge || '')}</div>
      <div class="pv-headline">${esc(sc.headline || '')}</div>
      <ul class="pv-bullets">${(sc.bullets || []).slice(0, 3).map((b) => `<li>${esc(b)}</li>`).join('')}</ul>
    </div>
    ${cap ? `<div class="pv-caption">${cap}</div>` : ''}
    <div class="pv-meta">
      <span class="pv-chip">${esc(SET_LABELS[sc.set] || sc.set || 'Trà đá')}</span>
      <span class="pv-chip">${esc(SHOT_LABELS[sc.shot] || sc.shot || 'Trung cảnh')}</span>
      <span class="pv-chip">${esc(MOOD_LABELS[sc.mood] || sc.mood || 'Đang nói')}</span>
    </div>
  `;
}

async function saveEpisode() {
  const ch = getActiveChannel();
  if (!ch || !state.episodeCode || !state.episode) return;
  try {
    await api(`/api/channels/${encodeURIComponent(ch.slug)}/episodes/${encodeURIComponent(state.episodeCode)}`, {
      method: 'PUT',
      body: JSON.stringify({ episode: state.episode }),
    });
    state.dirty = false;
    renderStudio();
    toast('Đã lưu kịch bản lên Cloudflare D1.', 'ok');
  } catch (err) {
    toast(err.message, 'err');
  }
}

// ---------------- TAB 3: JOBS ----------------

async function loadJobs() {
  const ch = getActiveChannel();
  if (!ch) return;
  try {
    const res = await api(`/api/channels/${encodeURIComponent(ch.slug)}/jobs`);
    const list = res.jobs || [];
    $('jobsList').innerHTML = list.length
      ? list.map((j) => `
          <div class="list-row">
            <div><strong>${esc(j.id)}</strong> <span class="muted-text">(${esc(j.runner_mode)} • ${esc(j.requested_by || '')})</span></div>
            <span class="status-chip ${j.status === 'done' ? '' : 'draft'}">${esc(j.status)}</span>
          </div>
        `).join('')
      : '<div class="muted-text">Chưa có yêu cầu dựng nào.</div>';
  } catch (err) {
    toast(err.message, 'err');
  }
}

// ---------------- TAB 4: ADMIN CONSOLE ----------------

async function loadAdminOverview() {
  try {
    const data = await api('/api/admin/overview');
    // Users: split Pending approval queue vs Active/Disabled list
    const allUsers = data.users || [];
    const pendingUsers = allUsers.filter((u) => u.status === 'pending');
    const otherUsers = allUsers.filter((u) => u.status !== 'pending');
    state.pendingUsersCount = pendingUsers.length;
    renderChannelBar();

    const pCountEl = $('adminPendingCount');
    if (pCountEl) pCountEl.textContent = String(pendingUsers.length);
    const pCardEl = $('adminPendingCard');
    if (pCardEl) pCardEl.style.opacity = pendingUsers.length ? '1' : '0.82';

    $('adminPendingList').innerHTML = pendingUsers.length
      ? pendingUsers.map((u) => `
          <div class="list-row" data-puid="${esc(u.id)}">
            <div style="flex:1;min-width:220px;">
              <strong>${esc(u.name || u.email)}</strong> <span class="muted-text">(${esc(u.email)})</span>
              <div class="muted-text">Gửi lúc ${esc(fmtICTDateTime(u.created_at))} • Đang chờ duyệt</div>
              ${u.request_note ? `<div class="req-note-box">“${esc(u.request_note)}”</div>` : ''}
            </div>
            <div class="inline-row">
              <select class="input compact" data-pending-role="${esc(u.id)}" aria-label="Chọn vai trò">
                <option value="editor" ${u.global_role === 'editor' ? 'selected' : ''}>Biên tập viên</option>
                <option value="viewer" ${u.global_role === 'viewer' ? 'selected' : ''}>Chỉ xem</option>
                <option value="admin" ${u.global_role === 'admin' ? 'selected' : ''}>Quản trị viên</option>
              </select>
              <button class="btn btn-xs btn-primary" data-approve="${esc(u.id)}" type="button">Duyệt ngay</button>
              <button class="btn btn-xs btn-danger" data-reject="${esc(u.id)}" type="button">Từ chối</button>
            </div>
          </div>
        `).join('')
      : '<div class="muted-text">Hiện chưa có yêu cầu nào đang chờ duyệt.</div>';

    $('adminPendingList').querySelectorAll('[data-approve]').forEach((b) => {
      b.addEventListener('click', async () => {
        const uid = b.dataset.approve;
        const sel = $('adminPendingList').querySelector(`[data-pending-role="${uid}"]`);
        const role = sel ? sel.value : 'editor';
        await api(`/api/admin/users/${encodeURIComponent(uid)}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'active', global_role: role }),
        });
        toast(`Đã duyệt thành viên (${ROLE_LABELS_VI[role] || role}).`, 'ok');
        loadAdminOverview();
      });
    });
    $('adminPendingList').querySelectorAll('[data-reject]').forEach((b) => {
      b.addEventListener('click', async () => {
        const uid = b.dataset.reject;
        if (!confirm('Từ chối và xoá yêu cầu đăng nhập này?')) return;
        await api(`/api/admin/users/${encodeURIComponent(uid)}`, { method: 'DELETE' });
        toast('Đã từ chối và xoá yêu cầu.', 'ok');
        loadAdminOverview();
      });
    });

    $('adminUsersList').innerHTML = otherUsers.map((u) => {
      const isSelf = u.email === state.user.email;
      const statusText = u.status === 'active' ? 'Đang hoạt động' : 'Đã tạm khoá';
      return `
        <div class="list-row">
          <div>
            <strong>${esc(u.name || u.email)}</strong> <span class="muted-text">(${esc(u.email)})</span>
            <div class="muted-text">${esc(ROLE_LABELS_VI[u.global_role] || u.global_role)} • ${statusText}</div>
          </div>
          <div class="inline-row">
            ${!isSelf ? `
              <select class="input compact" data-user-role="${esc(u.id)}" aria-label="Đổi vai trò">
                <option value="editor" ${u.global_role === 'editor' ? 'selected' : ''}>Biên tập viên</option>
                <option value="viewer" ${u.global_role === 'viewer' ? 'selected' : ''}>Chỉ xem</option>
                <option value="admin" ${u.global_role === 'admin' ? 'selected' : ''}>Quản trị viên</option>
              </select>
            ` : '<span class="status-chip">Bạn</span>'}
            ${!isSelf && u.status === 'disabled' ? `<button class="btn btn-xs btn-primary" data-reopen="${esc(u.id)}" type="button">Mở lại</button>` : ''}
            ${!isSelf && u.status === 'active' ? `<button class="btn btn-xs btn-danger" data-disable="${esc(u.id)}" type="button">Khoá</button>` : ''}
            ${!isSelf && u.status === 'disabled' ? `<button class="btn btn-xs btn-outline" data-delete-user="${esc(u.id)}" type="button">Xoá</button>` : ''}
          </div>
        </div>
      `;
    }).join('') || '<div class="muted-text">Chưa có thành viên nào khác.</div>';

    $('adminUsersList').querySelectorAll('[data-user-role]').forEach((sel) => {
      sel.addEventListener('change', async () => {
        try {
          await api(`/api/admin/users/${encodeURIComponent(sel.dataset.userRole)}`, {
            method: 'PATCH',
            body: JSON.stringify({ global_role: sel.value }),
          });
          toast('Đã cập nhật vai trò.', 'ok');
          loadAdminOverview();
        } catch (err) { toast(err.message, 'err'); loadAdminOverview(); }
      });
    });
    $('adminUsersList').querySelectorAll('[data-reopen]').forEach((b) => {
      b.addEventListener('click', async () => {
        await api(`/api/admin/users/${encodeURIComponent(b.dataset.reopen)}`, { method: 'PATCH', body: JSON.stringify({ status: 'active' }) });
        toast('Đã mở lại tài khoản.', 'ok');
        loadAdminOverview();
      });
    });
    $('adminUsersList').querySelectorAll('[data-disable]').forEach((b) => {
      b.addEventListener('click', async () => {
        try {
          await api(`/api/admin/users/${encodeURIComponent(b.dataset.disable)}`, { method: 'PATCH', body: JSON.stringify({ status: 'disabled' }) });
          toast('Đã tạm khoá tài khoản.', 'ok');
          loadAdminOverview();
        } catch (err) { toast(err.message, 'err'); }
      });
    });
    $('adminUsersList').querySelectorAll('[data-delete-user]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (!confirm('Xoá hẳn tài khoản này khỏi hệ thống?')) return;
        try {
          await api(`/api/admin/users/${encodeURIComponent(b.dataset.deleteUser)}`, { method: 'DELETE' });
          toast('Đã xoá tài khoản.', 'ok');
          loadAdminOverview();
        } catch (err) { toast(err.message, 'err'); }
      });
    });

    // Channels
    $('adminChannelsList').innerHTML = (data.channels || []).map((c) => `
      <div class="list-row">
        <div>
          <strong>${esc(c.name)}</strong> <code>${esc(c.slug)}</code>
          <div class="muted-text">${esc(c.tagline)} • Giọng: ${esc(c.default_voice)} (${c.default_speed}x)</div>
        </div>
        <div class="inline-row">
          <span class="status-chip ${c.status === 'active' ? '' : 'draft'}">${c.status === 'active' ? 'Đang mở' : 'Nháp'}</span>
          <button class="btn btn-xs btn-outline" data-toggle-ch="${esc(c.id)}" data-cur="${esc(c.status)}" type="button">
            ${c.status === 'active' ? 'Chuyển về nháp' : 'Kích hoạt'}
          </button>
        </div>
      </div>
    `).join('');
    $('adminChannelsList').querySelectorAll('[data-toggle-ch]').forEach((b) => {
      b.addEventListener('click', async () => {
        const next = b.dataset.cur === 'active' ? 'draft' : 'active';
        await api(`/api/admin/channels/${encodeURIComponent(b.dataset.toggleCh)}`, { method: 'PATCH', body: JSON.stringify({ status: next }) });
        toast('Đã cập nhật trạng thái mảng.', 'ok');
        await bootstrapSession();
        loadAdminOverview();
      });
    });

    // AI Providers
    $('adminProvidersList').innerHTML = (data.aiProviders || []).map((p) => `
      <article class="provider-card ${p.is_enabled ? 'enabled' : ''}" data-pid="${esc(p.id)}">
        <div class="provider-head">
          <strong>${esc(p.name)}</strong>
          <label class="filter-check"><input type="checkbox" class="pv-en" ${p.is_enabled ? 'checked' : ''} /><span>Bật</span></label>
        </div>
        <div class="muted-text">Loại: <code>${esc(p.provider_type)}</code> • Ưu tiên: ${p.priority} ${p.has_key ? `• Key: ${esc(p.api_key_masked)}` : ''}</div>
        ${p.provider_type === 'openai_compatible' || p.provider_type === 'gemini'
          ? `<label class="field"><span>Base URL</span><input class="input pv-url" value="${esc(p.base_url)}" /></label>`
          : ''}
        ${p.provider_type !== 'workers_ai'
          ? `<label class="field"><span>API Key (bỏ trống để giữ key cũ)</span><input class="input pv-key" type="password" placeholder="${p.has_key ? 'Đã lưu key' : 'Dán API key...'}" /></label>`
          : ''}
        <div class="two-col">
          <label class="field"><span>Model mặc định</span><input class="input pv-model" value="${esc(p.default_model)}" list="dl-${esc(p.id)}" /><datalist id="dl-${esc(p.id)}"></datalist></label>
          <label class="field"><span>Mục đích</span><select class="input pv-purpose">
            <option value="both" ${p.purpose === 'both' ? 'selected' : ''}>Cả 2 (Viết &amp; Chấm điểm)</option>
            <option value="script" ${p.purpose === 'script' ? 'selected' : ''}>Viết kịch bản</option>
            <option value="scoring" ${p.purpose === 'scoring' ? 'selected' : ''}>Chấm điểm 0–100</option>
          </select></label>
        </div>
        <div class="btn-row">
          <button class="btn btn-xs btn-primary pv-save" type="button">Lưu</button>
          <button class="btn btn-xs btn-outline pv-models" type="button">Tải model mới nhất</button>
          <button class="btn btn-xs btn-outline pv-test" type="button">Kiểm tra kết nối</button>
        </div>
        <div class="muted-text pv-status"></div>
      </article>
    `).join('');

    $('adminProvidersList').querySelectorAll('.provider-card').forEach((card) => {
      const pid = card.dataset.pid;
      const statusEl = card.querySelector('.pv-status');
      card.querySelector('.pv-save').addEventListener('click', async () => {
        try {
          await api(`/api/admin/ai-providers/${encodeURIComponent(pid)}`, {
            method: 'PATCH',
            body: JSON.stringify({
              is_enabled: card.querySelector('.pv-en').checked,
              base_url: card.querySelector('.pv-url')?.value,
              api_key: card.querySelector('.pv-key')?.value || '',
              default_model: card.querySelector('.pv-model').value,
              purpose: card.querySelector('.pv-purpose').value,
            }),
          });
          toast(`Đã lưu cấu hình ${pid}.`, 'ok');
          loadAiProvidersSelect();
          loadAdminOverview();
        } catch (err) { toast(err.message, 'err'); }
      });
      card.querySelector('.pv-models').addEventListener('click', async () => {
        statusEl.textContent = 'Đang tải danh sách model từ API...';
        try {
          const r = await api(`/api/admin/ai-providers/${encodeURIComponent(pid)}/models`, { method: 'POST' });
          const dl = card.querySelector(`#dl-${pid}`);
          if (dl) dl.innerHTML = (r.models || []).map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('');
          statusEl.textContent = `Đã tải ${(r.models || []).length} model mới nhất. Chọn trong ô Model mặc định rồi bấm Lưu.`;
          toast(`Tìm thấy ${(r.models || []).length} model từ ${pid}!`, 'ok');
        } catch (err) { statusEl.textContent = err.message; toast(err.message, 'err'); }
      });
      card.querySelector('.pv-test').addEventListener('click', async () => {
        statusEl.textContent = 'Đang kiểm tra kết nối...';
        try {
          const r = await api(`/api/admin/ai-providers/${encodeURIComponent(pid)}/test`, { method: 'POST' });
          statusEl.textContent = `Kết nối tốt (${r.latencyMs}ms): ${r.reply}`;
          toast(`${pid} phản hồi OK (${r.latencyMs}ms).`, 'ok');
        } catch (err) { statusEl.textContent = err.message; toast(err.message, 'err'); }
      });
    });

    // Integrations & Audit
    const ig = data.integrations || {};
    $('adminIntegrationsList').innerHTML = [
      ['Google OAuth (Đăng nhập Gmail)', ig.googleOAuthReady ? 'Đã cấu hình' : 'Chưa đặt GOOGLE_CLIENT_ID/SECRET'],
      ['Session Secret (Ký cookie phiên)', ig.sessionSecretCustom ? 'Đã đặt bảo mật riêng' : 'Đang dùng mặc định (nên thêm SESSION_SECRET)'],
      ['GitHub Actions Token', ig.githubTokenReady ? 'Đã sẵn sàng' : 'Chưa đặt GITHUB_TOKEN'],
      ['Worker Shared Secret', ig.workerSecretReady ? 'Đã sẵn sàng' : 'Chưa đặt WORKER_SHARED_SECRET'],
    ].map(([k, v]) => `<div class="list-row"><span>${esc(k)}</span><strong>${esc(v)}</strong></div>`).join('');
    $('adminGoogleUri').value = ig.googleRedirectUri || '';

    $('adminAuditList').innerHTML = (data.auditLogs || []).map((a) => `
      <div class="list-row">
        <div><strong>${esc(a.action)}</strong> • ${esc(a.target || '')}<div class="muted-text">${esc(a.actor_email || '')}</div></div>
        <span class="muted-text">${esc((a.created_at || '').replace('T', ' ').slice(0, 16))}</span>
      </div>
    `).join('') || '<div class="muted-text">Chưa có nhật ký.</div>';
  } catch (err) {
    toast(err.message, 'err');
  }
}

// ---------------- WIRE EVENTS & BOOT ----------------

function wireEvents() {
  $('landingThemeBtn').addEventListener('click', toggleTheme);
  if ($('pendingThemeBtn')) $('pendingThemeBtn').addEventListener('click', toggleTheme);
  $('wsThemeBtn').addEventListener('click', toggleTheme);

  $('heroDevLoginBtn').addEventListener('click', async () => {
    try {
      await api('/auth/dev-login', { method: 'POST', body: '{}' });
      await bootstrapSession();
    } catch (err) { toast(err.message, 'err'); }
  });

  const doLogout = async () => {
    await api('/auth/logout', { method: 'POST' });
    state.user = null;
    renderLanding();
  };
  $('logoutBtn').addEventListener('click', doLogout);
  $('pendingLogoutBtn').addEventListener('click', doLogout);
  if ($('pendingLogoutBtn2')) $('pendingLogoutBtn2').addEventListener('click', doLogout);
  $('pendingRefreshBtn').addEventListener('click', async () => {
    const btn = $('pendingRefreshBtn');
    btn.disabled = true;
    btn.textContent = 'Đang kiểm tra...';
    try {
      const me = await api('/api/me');
      if (me.user?.status === 'active') {
        toast('Tài khoản đã được quản trị viên duyệt!', 'ok');
        await bootstrapSession();
      } else {
        renderPendingView(me.user);
        toast(me.user?.status === 'disabled' ? 'Tài khoản vẫn đang bị tạm khoá.' : 'Vẫn đang chờ quản trị viên phê duyệt.', 'info');
      }
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Kiểm tra ngay';
    }
  });
  $('pendingNoteForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const note = $('pendingNoteInput').value.trim();
    const btn = $('pendingSaveNoteBtn');
    btn.disabled = true;
    try {
      const r = await api('/api/me/request-note', { method: 'POST', body: JSON.stringify({ note }) });
      const savedEl = $('pendingNoteSaved');
      if (r.request_note) {
        savedEl.textContent = `Đã lưu lời nhắn: "${r.request_note}"`;
        savedEl.classList.remove('hidden');
      } else {
        savedEl.classList.add('hidden');
      }
      toast('Đã gửi lời nhắn tới quản trị viên.', 'ok');
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      btn.disabled = false;
    }
  });

  document.querySelectorAll('#channelTabs .tab').forEach((b) => {
    b.addEventListener('click', () => setTab(b.dataset.tab));
  });
  document.querySelectorAll('.admin-subtabs .subtab').forEach((b) => {
    b.addEventListener('click', () => {
      state.adminSub = b.dataset.asub;
      document.querySelectorAll('.admin-subtabs .subtab').forEach((x) => x.classList.toggle('active', x.dataset.asub === state.adminSub));
      document.querySelectorAll('.admin-panel').forEach((p) => p.classList.toggle('active', p.id === `asub-${state.adminSub}`));
    });
  });

  $('newsDateInput').addEventListener('change', (e) => loadDigest(e.target.value));
  ['newsSearchInput', 'sortSelect', 'heatTierSelect', 'timeWindowSelect', 'filterHasImg', 'filterHideUsed'].forEach((id) => {
    $(id).addEventListener('input', renderNewsGrid);
    $(id).addEventListener('change', renderNewsGrid);
  });

  $('collectBtn').addEventListener('click', async () => {
    const ch = getActiveChannel();
    if (!ch) return;
    $('collectBtn').disabled = true;
    $('collectBtn').textContent = 'Đang quét...';
    try {
      const r = await api(`/api/channels/${encodeURIComponent(ch.slug)}/collect`, {
        method: 'POST',
        body: JSON.stringify({ date: $('newsDateInput').value || todayICT(), limit: 25 }),
      });
      toast(`Đã quét ${r.digest.count} tin (chấm bởi ${r.digest.scored_by}).`, 'ok');
      await loadDigest(r.digest.digest_date);
    } catch (err) { toast(err.message, 'err'); }
    finally {
      $('collectBtn').disabled = false;
      $('collectBtn').textContent = 'Quét tin & chấm điểm';
    }
  });

  $('clearSelBtn').addEventListener('click', () => { state.selectedLinks.clear(); renderNewsGrid(); });
  $('gen2PassBtn').addEventListener('click', async () => {
    const ch = getActiveChannel();
    const items = state.digestItems.filter((it) => state.selectedLinks.has(it.link));
    if (!ch || !items.length) return toast('Chọn ít nhất 1 tin trước khi viết kịch bản.', 'err');
    $('gen2PassBtn').disabled = true;
    $('gen2PassBtn').textContent = 'Đang viết 2 lượt...';
    try {
      const r = await api(`/api/channels/${encodeURIComponent(ch.slug)}/episodes/generate`, {
        method: 'POST',
        body: JSON.stringify({
          date: $('newsDateInput').value || todayICT(),
          items,
          extraNotes: $('dockNoteInput').value,
          providerId: $('dockProviderSelect').value || undefined,
        }),
      });
      toast(`Xong kịch bản 2 lượt (${r.providerUsed}: ${r.modelUsed}).`, 'ok');
      await loadEpisodes();
      await loadEpisode(r.episode_code);
      setTab('studio');
    } catch (err) { toast(err.message, 'err'); }
    finally {
      $('gen2PassBtn').disabled = false;
      $('gen2PassBtn').textContent = 'Viết kịch bản 2 lượt';
    }
  });

  $('episodeSelect').addEventListener('change', (e) => loadEpisode(e.target.value));
  $('newEpBtn').addEventListener('click', async () => {
    const ch = getActiveChannel();
    const code = prompt('Nhập mã số phát sóng (ví dụ 2026-12-27):', todayICT());
    if (!ch || !code) return;
    try {
      const r = await api(`/api/channels/${encodeURIComponent(ch.slug)}/episodes/create-blank`, {
        method: 'POST',
        body: JSON.stringify({ episode_code: code.trim() }),
      });
      await loadEpisodes();
      await loadEpisode(r.episode_code);
      toast(`Đã tạo tập ${r.episode_code}.`, 'ok');
    } catch (err) { toast(err.message, 'err'); }
  });
  $('saveEpBtn').addEventListener('click', saveEpisode);
  $('expandVoBtn').addEventListener('click', async () => {
    const ch = getActiveChannel();
    if (!ch || !state.episodeCode) return;
    const r = await api(`/api/channels/${encodeURIComponent(ch.slug)}/episodes/${encodeURIComponent(state.episodeCode)}/expand-vo`, { method: 'POST' });
    state.episode = r.episode;
    renderStudio();
    toast(`Đã mở rộng viết tắt ở ${r.changed} đoạn thoại.`, 'ok');
  });
  $('addSceneBtn').addEventListener('click', () => {
    if (!state.episode) return;
    const sid = `canh_${Date.now().toString().slice(-4)}`;
    state.episode.scenes.push({ id: sid, set: 'cafe', shot: 'medium', light: 'morning', mood: 'talk', badge: 'CẢNH MỚI', headline: 'TIÊU ĐỀ MỚI', bullets: ['Ý chính'], accent: '#FF3C64' });
    state.episode.script.lines.push({ id: sid, vo: 'Lời thoại mới ở đây.' });
    state.activeSceneIdx = state.episode.scenes.length - 1;
    state.dirty = true;
    renderStudio();
  });
  $('prevSceneBtn').addEventListener('click', () => {
    if (!state.episode?.scenes?.length) return;
    state.activeSceneIdx = (state.activeSceneIdx - 1 + state.episode.scenes.length) % state.episode.scenes.length;
    renderStudio();
  });
  $('nextSceneBtn').addEventListener('click', () => {
    if (!state.episode?.scenes?.length) return;
    state.activeSceneIdx = (state.activeSceneIdx + 1) % state.episode.scenes.length;
    renderStudio();
  });
  $('playSceneBtn').addEventListener('click', () => {
    if (state.playTimer) {
      clearInterval(state.playTimer);
      state.playTimer = null;
      $('playSceneBtn').textContent = 'Chạy thử';
      return;
    }
    if (!state.episode?.scenes?.length) return;
    $('playSceneBtn').textContent = 'Dừng';
    state.playTimer = setInterval(() => {
      state.activeSceneIdx = (state.activeSceneIdx + 1) % state.episode.scenes.length;
      renderStudio();
    }, 1800);
  });

  $('startJobBtn').addEventListener('click', async () => {
    const ch = getActiveChannel();
    if (!ch || !state.episodeCode) return toast('Chọn 1 số phát sóng trước.', 'err');
    try {
      const r = await api(`/api/channels/${encodeURIComponent(ch.slug)}/jobs`, {
        method: 'POST',
        body: JSON.stringify({
          episode_code: state.episodeCode,
          runner_mode: $('jobRunnerSelect').value,
          gpu: $('jobGpuSelect').value,
          voice: $('jobVoiceInput').value,
          speed: Number($('jobSpeedInput').value),
        }),
      });
      $('jobResultMsg').textContent = r.message;
      toast('Đã tạo yêu cầu dựng video.', 'ok');
      loadJobs();
    } catch (err) { toast(err.message, 'err'); }
  });
  $('refreshJobsBtn').addEventListener('click', loadJobs);

  // Admin events
  $('inviteUserBtn').addEventListener('click', async () => {
    try {
      await api('/api/admin/users/invite', {
        method: 'POST',
        body: JSON.stringify({
          email: $('inviteEmailInput').value,
          name: $('inviteNameInput').value,
          global_role: $('inviteRoleSelect').value,
        }),
      });
      $('inviteEmailInput').value = '';
      $('inviteNameInput').value = '';
      toast('Đã thêm và duyệt thành viên.', 'ok');
      loadAdminOverview();
    } catch (err) { toast(err.message, 'err'); }
  });

  $('createChannelBtn').addEventListener('click', async () => {
    try {
      await api('/api/admin/channels', {
        method: 'POST',
        body: JSON.stringify({
          name: $('newChName').value,
          tagline: $('newChTagline').value,
          source_type: $('newChSourceType').value,
          status: $('newChStatus').value,
          accent_color: $('newChColor').value,
        }),
      });
      $('newChName').value = '';
      $('newChTagline').value = '';
      toast('Đã tạo mảng nội dung mới.', 'ok');
      await bootstrapSession();
      loadAdminOverview();
    } catch (err) { toast(err.message, 'err'); }
  });

  $('adminCronNowBtn').addEventListener('click', async () => {
    try {
      await api('/api/admin/cron-now', { method: 'POST' });
      toast('Đã quét tin xong cho tất cả mảng đang hoạt động.', 'ok');
    } catch (err) { toast(err.message, 'err'); }
  });

  $('copyGoogleUriBtn').addEventListener('click', async () => {
    await navigator.clipboard.writeText($('adminGoogleUri').value);
    toast('Đã sao chép Redirect URI.', 'ok');
  });

  window.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's' && state.activeTab === 'studio') {
      e.preventDefault();
      saveEpisode();
    }
  });
}

async function bootstrapSession() {
  const me = await api('/api/me');
  state.user = me.user;
  state.pendingUsersCount = Number(me.pendingUsersCount || 0);
  if (!me.user) {
    renderLanding();
    return;
  }
  if (me.user.status !== 'active') {
    renderPendingView(me.user);
    return;
  }
  state.channels = me.channels || [];
  if (!state.activeChannelSlug && state.channels.length) {
    state.activeChannelSlug = state.channels[0].slug;
  }
  $('userDisplayName').textContent = me.user.name || me.user.email;
  if (location.search.includes('auth_error') || location.pathname === '/') {
    window.history.replaceState({}, '', '/app');
  }
  showView('app');
  renderChannelBar();
  await loadChannelData();
}

(async () => {
  applyTheme(localStorage.getItem('trada-theme') || 'dark');
  initScrollRail($('scrollRail'));
  vortexBg = createVortexBackground($('vortexBg'));
  vortexSweep = createVortexTransition($('vortexSweep'));
  wireEvents();
  await bootstrapSession();
})().catch((err) => {
  toast(`Lỗi khởi tạo: ${err.message}`, 'err');
});
