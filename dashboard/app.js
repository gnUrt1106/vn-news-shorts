// Frontend logic for TRÀ ĐÁ KINH TẾ — Local News & Video Studio Dashboard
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
};

const $ = (id) => document.getElementById(id);

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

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
  return found;
}

function getLineById(id) {
  return state.episode?.script?.lines?.find((l) => l.id === id) || null;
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
  $('liveStatPill').textContent = `${words} từ • ~${dur}s (~${frames} frame)${state.dirty ? ' • Chưa lưu' : ''}`;
}

function setActiveTab(tabName) {
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `panel-${tabName}`));
  if (tabName === 'publish') renderPublishChecklist();
  if (tabName === 'studio') renderStudio();
}

function fillSelectOptions(el, items, selectedVal, labelFn = (x) => x) {
  el.innerHTML = items.map((v) => {
    const sel = String(v) === String(selectedVal) ? 'selected' : '';
    return `<option value="${esc(v)}" ${sel}>${esc(labelFn(v))}</option>`;
  }).join('');
}

// ---------- Boot & Status ----------
async function refreshStatus() {
  const st = await api('/api/status');
  state.status = st;
  const git = st.git || {};
  $('gitBadge').textContent = `${git.branch || 'main'} @ ${git.latestCommit || ''} ${git.dirtyCount ? `(${git.dirtyCount} sửa)` : ''}`;
  $('openColabLink').href = st.colabUrl;
  $('openDriveLink').href = st.driveUrl;

  fillSelectOptions($('voiceSelect'), st.voices, st.defaultVoice);
  fillSelectOptions($('speedSelect'), st.speeds, st.defaultSpeed, (v) => `${v}x`);
  fillSelectOptions($('settingsVoiceSelect'), st.voices, st.defaultVoice);
  fillSelectOptions($('settingsSpeedSelect'), st.speeds, st.defaultSpeed, (v) => `${v}x`);
  $('geminiModelSelect').value = st.geminiModel || 'gemini-2.5-flash';
  $('geminiKeyHint').textContent = st.geminiConfigured
    ? `Đã cấu hình Gemini Key (${st.keyHint})`
    : 'Chưa cấu hình key — bấm nút "Gửi sang Antigravity" hoặc dán key miễn phí từ Google AI Studio.';

  const agCard = $('antigravityConnStatus');
  agCard.className = `conn-card ${st.antigravityConnected ? 'on' : ''}`;
  agCard.innerHTML = st.antigravityConnected
    ? '<strong>🟢 Antigravity Local Server: ĐÃ KẾT NỐI</strong><br/>Bấm "Gửi sang Antigravity" sẽ mở thẳng hội thoại mới tự viết kịch bản &amp; kéo ảnh.'
    : '<strong>🟡 Antigravity Local Server: Chế độ Copy Prompt</strong><br/>Bấm "Gửi sang Antigravity" sẽ lưu request JSON và hiện prompt để dán 1 chạm vào chat.';

  const eps = st.episodes || [];
  if (!state.episodeId && eps.length) state.episodeId = eps[0];
  fillSelectOptions($('episodeSelect'), eps, state.episodeId);

  if (!state.digestDate) {
    state.digestDate = st.digests?.[0] || todayStr();
    $('newsDateInput').value = state.digestDate;
  }
}

// ---------- Tab 1: Digest & Selection ----------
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
    $('digestMeta').textContent = `Chưa có digest ngày ${date}`;
  }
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
    grid.innerHTML = '<div class="empty-state">Không có tin phù hợp bộ lọc. Bấm <strong>Cào 20 tin mới hôm nay</strong> để lấy bản mới nhất.</div>';
    $('selectedCount').textContent = state.selectedIds.size;
    return;
  }

  grid.innerHTML = filtered.map((it) => {
    const key = it.url || it.title;
    const isSel = state.selectedIds.has(key);
    const thumb = it.image_url
      ? `<img class="news-thumb" src="${esc(it.image_url)}" alt="" loading="lazy" onerror="this.style.display='none'" />`
      : `<div class="news-thumb-placeholder">Chưa có ảnh thumbnail</div>`;
    return `
      <article class="news-card ${isSel ? 'selected' : ''}" data-key="${esc(key)}">
        ${thumb}
        <div class="news-body">
          <div class="news-meta">
            <span class="tag tag-${esc(it.pillar || 'vnindex')}">${esc(it.pillar || 'news')}</span>
            <span class="muted-text">${esc(it.source || '')}</span>
          </div>
          <div class="news-title">${esc(it.title || '')}</div>
          <div class="news-summary">${esc(it.summary || '')}</div>
          <div class="news-foot">
            <a href="${esc(it.url || '#')}" target="_blank" rel="noreferrer" onclick="event.stopPropagation()">Đọc gốc ↗</a>
            <span class="check-indicator">${isSel ? '✓ Đã chọn' : '+ Chọn đưa vào clip'}</span>
          </div>
        </div>
      </article>
    `;
  }).join('');

  grid.querySelectorAll('.news-card').forEach((card) => {
    card.addEventListener('click', () => {
      const k = card.dataset.key;
      if (state.selectedIds.has(k)) state.selectedIds.delete(k);
      else state.selectedIds.add(k);
      renderNewsGrid();
    });
  });
  $('selectedCount').textContent = state.selectedIds.size;
}

function getSelectedItems() {
  return state.digestItems.filter((it) => state.selectedIds.has(it.url || it.title));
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
  $('commitMsgInput').value = `content(${id}): update episode via Studio`;
  updateLiveStatPill();
  renderStudio();
  renderPublishChecklist();
}

function renderStudio() {
  if (!state.episode) return;
  $('studioEpTitle').textContent = `${state.episodeId} — ${state.episode.title || ''}`;
  const scenes = state.episode.scenes || [];
  $('sceneCountLabel').textContent = scenes.length;

  // Global abbreviation warning
  const abbrs = [];
  (state.episode.script?.lines || []).forEach((l) => {
    detectAbbrsClient(l.vo).forEach((a) => { if (!abbrs.includes(a)) abbrs.push(a); });
  });
  const warnEl = $('abbrWarnPill');
  if (abbrs.length) {
    warnEl.textContent = `⚠ Có viết tắt trong lời đọc: ${abbrs.join(', ')}`;
    warnEl.classList.remove('hidden');
  } else {
    warnEl.classList.add('hidden');
  }

  const photoStatus = state.stats?.photoStatus || {};
  $('sceneList').innerHTML = scenes.map((sc, i) => {
    const isBumper = sc.type === 'intro' || sc.type === 'outro_card';
    const hasPhoto = Boolean(photoStatus[sc.id]?.exists);
    const line = getLineById(sc.id);
    const hasAbbr = line ? detectAbbrsClient(line.vo).length > 0 : false;
    return `
      <button class="scene-item ${i === state.activeSceneIdx ? 'active' : ''}" data-idx="${i}">
        <div class="scene-item-top">
          <span>#${i + 1} ${esc(sc.id)}</span>
          <span>${esc(sc.set || 'cafe')}</span>
        </div>
        <div class="scene-item-title">${esc(sc.headline || sc.badge || sc.id)}</div>
        <div class="scene-item-badges">
          <span class="mini-badge">${esc(sc.shot || 'medium')}</span>
          ${!isBumper ? `<span class="mini-badge ${hasPhoto ? 'ok' : 'warn'}">${hasPhoto ? 'Ảnh ✓' : 'Thiếu ảnh'}</span>` : '<span class="mini-badge ok">Bumper</span>'}
          ${hasAbbr ? '<span class="mini-badge warn">Viết tắt!</span>' : ''}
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
    pane.innerHTML = '<div class="empty-state">Chưa có cảnh nào. Bấm "+ Thêm cảnh".</div>';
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
      <span>Đang sửa cảnh #${state.activeSceneIdx + 1}: <code>${esc(sc.id)}</code></span>
      <div style="display:flex;gap:6px;">
        <button class="btn btn-xs btn-outline" id="moveUpBtn" ${state.activeSceneIdx === 0 ? 'disabled' : ''}>↑</button>
        <button class="btn btn-xs btn-outline" id="moveDownBtn" ${state.activeSceneIdx >= scenes.length - 1 ? 'disabled' : ''}>↓</button>
        <button class="btn btn-xs btn-danger" id="delSceneBtn">Xoá cảnh</button>
      </div>
    </div>

    ${!isBumper ? `
      <label class="field">
        <span>Lời thoại MC đọc (<code>vo</code> — viết FULL tiếng Việt, không viết tắt)</span>
        <textarea id="edVo" class="input" rows="4">${esc(line?.vo || '')}</textarea>
        ${voAbbr.length ? `<div class="abbr-alert">Phát hiện từ viết tắt: <strong>${esc(voAbbr.join(', '))}</strong> — nên viết đầy đủ để giọng đọc tự nhiên nhất.</div>` : ''}
      </label>
    ` : `<div class="muted-text" style="margin-bottom:10px;">Cảnh bumper <strong>${esc(sc.type)}</strong> (không có lời thoại đọc).</div>`}

    <div class="two-col">
      <label class="field"><span>Nhãn trên bảng (<code>badge</code>)</span><input id="edBadge" class="input" value="${esc(sc.badge || '')}" /></label>
      <label class="field"><span>Tiêu đề lớn (<code>headline</code>)</span><input id="edHeadline" class="input" value="${esc(sc.headline || '')}" /></label>
    </div>

    <label class="field">
      <span>Ý phụ trên bảng (mỗi dòng 1 ý, tối đa 3 dòng)</span>
      <textarea id="edBullets" class="input" rows="2">${esc(bullets.join('\n'))}</textarea>
    </label>

    <div class="editor-section">
      <div class="editor-section-head"><span>🎥 Đạo diễn 3D (Bối cảnh • Góc máy • Diễn xuất)</span></div>
      <div class="three-col">
        <label class="field"><span>Bối cảnh (set)</span><select id="edSet" class="input">${(st.sets || []).map((v) => `<option ${v === sc.set ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
        <label class="field"><span>Góc máy (shot)</span><select id="edShot" class="input">${(st.shots || []).map((v) => `<option ${v === sc.shot ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
        <label class="field"><span>Ánh sáng (light)</span><select id="edLight" class="input">${(st.lights || []).map((v) => `<option ${v === sc.light ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
      </div>
      <div class="three-col">
        <label class="field"><span>Nhân vật phụ</span><select id="edGuest" class="input">${(st.guests || ['']).map((v) => `<option value="${esc(v)}" ${v === (sc.guest || '') ? 'selected' : ''}>${esc(v || '(Không có)')}</option>`).join('')}</select></label>
        <label class="field"><span>Cử chỉ tay</span><select id="edGesture" class="input">${(st.gestures || ['']).map((v) => `<option value="${esc(v)}" ${v === (sc.gesture || '') ? 'selected' : ''}>${esc(v || '(Mặc định)')}</option>`).join('')}</select></label>
        <label class="field"><span>Biểu cảm MC</span><select id="edMood" class="input">${(st.moods || []).map((v) => `<option ${v === sc.mood ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
      </div>
    </div>

    <div class="editor-section">
      <div class="editor-section-head"><span>📊 Số liệu góc trên (callout) &amp; Thanh mũi tên động (flow_arrows)</span></div>
      <div class="three-col">
        <label class="field"><span>Giá trị</span><input id="edCallVal" class="input" placeholder="1.573" value="${esc(callout.value || '')}" /></label>
        <label class="field"><span>Nhãn</span><input id="edCallLbl" class="input" placeholder="VN-INDEX" value="${esc(callout.label || '')}" /></label>
        <label class="field"><span>Xu hướng</span><select id="edCallTrend" class="input">
          <option value="up" ${callout.trend === 'up' ? 'selected' : ''}>▲ Tăng</option>
          <option value="down" ${callout.trend === 'down' ? 'selected' : ''}>▼ Giảm</option>
          <option value="neutral" ${!callout.trend || callout.trend === 'neutral' ? 'selected' : ''}>● Trung tính</option>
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
        <div class="editor-section-head"><span>🖼 Ảnh bảng tin 896×448</span></div>
        <div class="photo-box">
          ${photo?.webPath ? `<img src="${esc(photo.webPath)}?v=${Date.now()}" alt="Ảnh bảng tin" />` : '<div class="photo-empty">Chưa có ảnh thật — dán URL ảnh báo hoặc link bài viết bên dưới để tự tải &amp; crop 896×448.</div>'}
        </div>
        <div class="inline-fetch" style="margin-bottom:8px;">
          <input id="edPhotoUrl" class="input" placeholder="Dán link ảnh hoặc link bài báo (VnExpress, Tuổi Trẻ, VnEconomy...)" />
          <button class="btn btn-cyan" id="fetchImgBtn">📥 Kéo &amp; Crop</button>
        </div>
        <div class="two-col">
          <label class="field"><span>Nguồn ảnh (<code>art_credit</code>)</span><input id="edArtCredit" class="input" value="${esc(sc.art_credit || '')}" /></label>
          <label class="field"><span>Prompt fallback (Nano Banana / FLUX)</span><input id="edArtPrompt" class="input" value="${esc(sc.art_prompt || '')}" /></label>
        </div>
      </div>
    ` : ''}
  `;

  const markDirty = () => {
    state.dirty = true;
    updateLiveStatPill();
    renderPreview();
  };

  if (!isBumper && $('edVo')) {
    $('edVo').addEventListener('input', (e) => {
      let ln = getLineById(sc.id);
      if (!ln) {
        if (!state.episode.script) state.episode.script = { lines: [] };
        ln = { id: sc.id, vo: '' };
        state.episode.script.lines.push(ln);
      }
      ln.vo = e.target.value;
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
        toast('Đã tải & crop ảnh 896×448 thành công!', 'ok');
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
  const sc = state.episode?.scenes?.[state.activeSceneIdx];
  const boardEl = $('storyboardPreview');
  const iframe = $('threePreviewIframe');
  if (!sc) return;

  if (state.show3d) {
    if (!state.status?.engineReady) {
      toast('Máy local chưa tải Xbot.glb / node_modules. Chạy scripts/fetch-assets.sh + npm install trong engine/ để bật 3D thật!', 'err');
      state.show3d = false;
    } else {
      boardEl.classList.add('hidden');
      iframe.classList.remove('hidden');
      const midT = ((Number(sc.start || 0) + Number(sc.end || (sc.start || 0) + 2)) / 2);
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
  const accent = sc.accent || '#ffd400';
  const lightBg = {
    morning: 'linear-gradient(180deg, #2d3850 0%, #5c4b34 65%, #1d222e 100%)',
    alert_red: 'linear-gradient(180deg, #2d141a 0%, #4d1b22 65%, #141016 100%)',
    studio_blue: 'linear-gradient(180deg, #0d1d33 0%, #173459 65%, #0c1422 100%)',
    gold_warm: 'linear-gradient(180deg, #332714 0%, #59411b 65%, #1a1610 100%)',
    sunrise_2027: 'linear-gradient(180deg, #3c3a62 0%, #a56c54 65%, #24212e 100%)',
  }[sc.light || 'morning'] || 'linear-gradient(180deg, #1b2436 0%, #0f1522 100%)';

  const photo = state.stats?.photoStatus?.[sc.id];
  const line = getLineById(sc.id);
  const sampleWords = String(line?.vo || '').split(/\s+/).filter(Boolean).slice(0, 3);
  const captionHtml = sampleWords.length
    ? `${esc(sampleWords[0])} <em>${esc(sampleWords[1] || '')}</em> ${esc(sampleWords[2] || '')}`
    : '';
  const flow = Array.isArray(sc.flow_arrows) && sc.flow_arrows.length >= 2
    ? `<div class="pv-flow" style="border-color:${esc(accent)}">${sc.flow_arrows.slice(0, 3).map((x, idx, arr) => `<span class="${idx === arr.length - 1 ? 'last' : ''}" style="${idx === arr.length - 1 ? `background:${esc(accent)}` : ''}">${esc(x)}</span>`).join('▸')}</div>`
    : '';
  const trendColor = sc.callout?.trend === 'up' ? '#2ee58d' : sc.callout?.trend === 'down' ? '#ff5b4d' : '#ffd400';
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
        <ul class="pv-bullets">${(sc.bullets || []).slice(0, 2).map((b) => `<li>${esc(b)}</li>`).join('')}</ul>
      </div>
    </div>
    ${captionHtml ? `<div class="pv-caption">${captionHtml}</div>` : ''}
    <div class="pv-stage-meta">
      <span class="pv-stage-chip">Set: ${esc(sc.set || 'cafe')}</span>
      <span class="pv-stage-chip">Shot: ${esc(sc.shot || 'medium')}</span>
      <span class="pv-stage-chip">Mood: ${esc(sc.mood || 'talk')}</span>
      ${sc.guest ? `<span class="pv-stage-chip">Guest: ${esc(sc.guest)}</span>` : ''}
    </div>
  `;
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
    $('qaChecklist').innerHTML = '<li class="qa-item warn">Chưa chọn episode nào.</li>';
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
    {
      cls: abbrs.length === 0 ? 'ok' : 'bad',
      label: 'Không còn từ viết tắt trong lời đọc (vo)',
      val: abbrs.length === 0 ? 'PASS (0 viết tắt)' : `Phát hiện: ${abbrs.join(', ')}`,
    },
    {
      cls: words >= 420 && words <= 720 ? 'ok' : 'warn',
      label: 'Độ dài kịch bản bản tin sâu (420–720 từ)',
      val: `${words} từ (~${dur}s / ~${frames} frame)`,
    },
    {
      cls: photoReady >= spoken.length ? 'ok' : 'warn',
      label: 'Ảnh bảng tin thật 896×448 sẵn sàng',
      val: `${photoReady}/${spoken.length} cảnh`,
    },
    {
      cls: hasDisc ? 'ok' : 'bad',
      label: 'Có dòng miễn trừ trách nhiệm tài chính',
      val: hasDisc ? 'Có ✓' : 'Thiếu!',
    },
    {
      cls: state.dirty ? 'warn' : 'ok',
      label: 'Đã lưu toàn bộ chỉnh sửa cục bộ',
      val: state.dirty ? 'Chưa lưu!' : 'Đã lưu ✓',
    },
  ];
  $('qaChecklist').innerHTML = rows.map((r) => `<li class="qa-item ${r.cls}"><span>${esc(r.label)}</span><strong>${esc(r.val)}</strong></li>`).join('');
}

// ---------- Wire Events ----------
function wireEvents() {
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
  });
  $('episodeSelect').addEventListener('change', (e) => loadEpisode(e.target.value));
  $('speedSelect').addEventListener('change', () => updateLiveStatPill());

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
    $('collectNewsBtn').disabled = true;
    $('collectNewsBtn').textContent = '⏳ Đang cào 20 tin...';
    try {
      const res = await api('/api/collect', { method: 'POST', body: JSON.stringify({ date, limit: 20 }) });
      state.digestDate = date;
      state.digestItems = res.digest?.items || [];
      $('digestMeta').textContent = `Vừa cào xong ${state.digestItems.length} tin mới ngày ${date}`;
      toast(`Đã gom ${state.digestItems.length} tin kinh tế VN!`, 'ok');
      renderNewsGrid();
    } catch (err) {
      toast(`Cào tin thất bại: ${err.message}`, 'err');
    } finally {
      $('collectNewsBtn').disabled = false;
      $('collectNewsBtn').textContent = '🔄 Cào 20 tin mới hôm nay';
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
    $('genGeminiBtn').textContent = '⏳ Gemini đang viết...';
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
      $('genGeminiBtn').textContent = '✨ Viết bằng Gemini';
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
        toast(`Đã mở hội thoại Antigravity mới (${res.conversationId}) đang viết kịch bản!`, 'ok');
      } else {
        $('promptModalNote').textContent = `Đã lưu danh sách tin tại ${res.requestFile}. (${res.reason || 'Copy prompt bên dưới dán vào Antigravity chat.'})`;
        $('promptModalText').value = res.prompt;
        $('promptModal').classList.remove('hidden');
      }
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      $('genAntigravityBtn').disabled = false;
    }
  });

  $('addSceneBtn').addEventListener('click', () => {
    if (!state.episode) return;
    const sid = `scene_${Date.now().toString().slice(-4)}`;
    const insertAt = Math.max(0, state.episode.scenes.length - 1);
    state.episode.scenes.splice(insertAt, 0, {
      id: sid, start: 0, end: 12, set: 'cafe', shot: 'medium', light: 'morning',
      mood: 'talk', clip: 'agree', badge: 'TIN BỔ SUNG', headline: 'TIÊU ĐỀ MỚI',
      bullets: ['Ý chính 1', 'Ý chính 2'], accent: '#ffd400', cam: [[0, 1.56, 3.8], [0, 1.5, -0.45], 44],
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
    }
  });

  $('toggle3dPreviewBtn').addEventListener('click', () => {
    state.show3d = !state.show3d;
    $('toggle3dPreviewBtn').textContent = state.show3d ? '🖼 Về Storyboard' : '🌐 Xem 3D thật (Three.js)';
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
      $('publishLogBox').textContent = `✓ Đã push ${res.commitHash}\n${res.output || ''}`;
      toast(`Đã push lên GitHub (${res.commitHash}) — mở Colab Run All được rồi!`, 'ok');
      await refreshStatus();
    } catch (err) {
      $('publishLogBox').textContent = `✗ Lỗi: ${err.message}`;
      toast(err.message, 'err');
    } finally {
      $('publishGitBtn').disabled = false;
    }
  });

  $('checkDriveBtn').addEventListener('click', async () => {
    if (!state.episodeId) return;
    $('checkDriveBtn').disabled = true;
    $('driveFilesArea').textContent = 'Đang hỏi Google Drive...';
    try {
      const res = await api(`/api/drive/outputs/${encodeURIComponent(state.episodeId)}`);
      if (!res.found) {
        $('driveFilesArea').innerHTML = `<span class="muted-text">${esc(res.message)}</span>`;
      } else {
        const rows = (res.files || []).map((f) => {
          const mb = f.size ? `${(Number(f.size) / (1024 * 1024)).toFixed(1)} MB` : '';
          return `<div class="drive-file-row"><span>📄 ${esc(f.name)}</span><span class="muted-text">${esc(mb)} • ${esc((f.modifiedTime || '').replace('T', ' ').slice(0, 19))}</span></div>`;
        }).join('');
        $('driveFilesArea').innerHTML = `<div class="drive-file-list">${rows || '<span class="muted-text">Thư mục trống.</span>'}</div>`;
      }
    } catch (err) {
      $('driveFilesArea').innerHTML = `<span style="color:var(--coral)">${esc(err.message)}</span>`;
    } finally {
      $('checkDriveBtn').disabled = false;
    }
  });

  // Settings modal
  $('openSettingsBtn').addEventListener('click', () => $('settingsModal').classList.remove('hidden'));
  $('closeSettingsBtn').addEventListener('click', () => $('settingsModal').classList.add('hidden'));
  $('saveSettingsBtn').addEventListener('click', async () => {
    try {
      await api('/api/settings', {
        method: 'POST',
        body: JSON.stringify({
          geminiApiKey: $('geminiKeyInput').value,
          geminiModel: $('geminiModelSelect').value,
          defaultVoice: $('settingsVoiceSelect').value,
          defaultSpeed: Number($('settingsSpeedSelect').value),
        }),
      });
      $('geminiKeyInput').value = '';
      $('settingsModal').classList.add('hidden');
      await refreshStatus();
      toast('Đã lưu cài đặt AI & mặc định!', 'ok');
    } catch (err) {
      toast(err.message, 'err');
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

  $('closePromptModalBtn').addEventListener('click', () => $('promptModal').classList.add('hidden'));
  $('copyPromptBtn').addEventListener('click', async () => {
    await navigator.clipboard.writeText($('promptModalText').value);
    toast('Đã copy prompt! Dán vào Antigravity chat nhé.', 'ok');
  });
}

(async () => {
  wireEvents();
  await refreshStatus();
  await loadDigest(state.digestDate);
  if (state.episodeId) await loadEpisode(state.episodeId);
})().catch((err) => {
  toast(`Lỗi khởi tạo Studio: ${err.message}`, 'err');
});
