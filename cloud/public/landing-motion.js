// landing-motion.js — Reconstructed motion primitives for Trà Đá Studio public landing page
// Mathematical inspiration drawn from shipped artifacts of:
//   - https://www.vvisual.biz/ (Awwwards SOTD): exponential frame-rate-independent damping `Fp(a,b,k,dt)`
//     and staggered scroll-entry choreography `Kc`
//   - https://nzn.co.jp/en/: optical blur sharpness transition & hairline geometric accents

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Exact vvisual.biz exponential damping: lerp(cur, target, 1 - exp(-lambda * dt))
export function damp(cur, target, lambda, dtSec) {
  return cur + (target - cur) * (1 - Math.exp(-lambda * Math.min(0.08, Math.max(0.001, dtSec))));
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function easeOutExpo(t) {
  return t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

// ---------- 1. VIP Split-Shutter Orbital Preloader ----------
export function runVipPreloader(preloaderEl, onComplete = () => {}) {
  if (!preloaderEl) {
    onComplete();
    return;
  }
  const alreadyPlayed = sessionStorage.getItem('trada-vip-preloaded') === '1';
  if (alreadyPlayed || prefersReducedMotion()) {
    preloaderEl.classList.add('hidden');
    onComplete();
    return;
  }

  sessionStorage.setItem('trada-vip-preloaded', '1');
  preloaderEl.classList.remove('hidden', 'is-parting', 'is-laser');

  const countEl = preloaderEl.querySelector('#vipPreloaderCount');
  const laserEl = preloaderEl.querySelector('#vipPreloaderLaser');
  const skipBtn = preloaderEl.querySelector('#vipPreloaderSkip');

  let finished = false;
  let rafId = 0;

  const finish = () => {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(rafId);
    preloaderEl.classList.add('is-parting');
    onComplete();
    setTimeout(() => {
      preloaderEl.classList.add('hidden');
    }, 560);
  };

  if (skipBtn) skipBtn.addEventListener('click', finish, { once: true });
  preloaderEl.addEventListener('click', finish, { once: true });

  const t0 = performance.now();
  const countDur = 900;
  const laserDur = 170;

  const tick = (now) => {
    if (finished) return;
    const elapsed = now - t0;
    const p = clamp01(elapsed / countDur);
    const eased = easeOutExpo(p);
    const num = Math.round(eased * 100);
    if (countEl) countEl.textContent = String(num).padStart(2, '0');

    if (elapsed >= countDur && !preloaderEl.classList.contains('is-laser')) {
      preloaderEl.classList.add('is-laser');
      if (laserEl) laserEl.style.transform = 'scaleX(1)';
    }

    if (elapsed >= countDur + laserDur) {
      finish();
      return;
    }
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);
}

// ---------- 2. Scroll-Driven Blur-to-Sharp Focus Reveal ----------
export function initScrollFocusReveal(rootEl) {
  if (!rootEl) return { destroy() {} };
  const els = [...rootEl.querySelectorAll('[data-focus-reveal]')];
  if (!els.length) return { destroy() {} };

  if (prefersReducedMotion()) {
    els.forEach((el) => {
      el.style.filter = 'none';
      el.style.opacity = '1';
      el.style.transform = 'none';
      el.classList.add('is-sharp');
    });
    return { destroy() {} };
  }

  const states = els.map((el) => {
    const isHero = el.hasAttribute('data-hero-reveal');
    const delay = Number(el.dataset.focusDelay || 0);
    return {
      el,
      isHero,
      delay,
      cur: isHero ? 0.08 : 0,
      target: isHero ? 0.08 : 0,
    };
  });

  let heroUnlocked = false;
  let lastTs = performance.now();
  let rafId = 0;

  const unlockHero = () => {
    heroUnlocked = true;
  };

  const updateTargets = () => {
    const vh = Math.max(1, window.innerHeight);
    for (const st of states) {
      if (st.isHero) {
        st.target = heroUnlocked ? 1 : 0.08;
        continue;
      }
      const rect = st.el.getBoundingClientRect();
      // Start sharpening as top enters bottom 94% of viewport, fully crisp by 60% of viewport
      const raw = (vh * 0.94 - rect.top) / (vh * 0.38);
      st.target = clamp01(raw);
    }
  };

  const tick = (now) => {
    const dt = (now - lastTs) * 0.001;
    lastTs = now;
    updateTargets();

    for (const st of states) {
      const lam = st.isHero ? 5.8 : 7.8;
      st.cur = damp(st.cur, st.target, lam, dt);
      const p = st.cur;
      const blurPx = (1 - p) * (st.isHero ? 10 : 14);
      const yPx = (1 - p) * (st.isHero ? 26 : 42);
      const sc = 0.972 + 0.028 * p;
      const op = 0.08 + 0.92 * p;

      if (p > 0.985 && st.target >= 0.99) {
        st.el.style.filter = 'none';
        st.el.style.opacity = '1';
        st.el.style.transform = 'translate3d(0, 0, 0) scale(1)';
        st.el.classList.add('is-sharp');
      } else {
        st.el.style.filter = `blur(${blurPx.toFixed(2)}px)`;
        st.el.style.opacity = op.toFixed(3);
        st.el.style.transform = `translate3d(0, ${yPx.toFixed(1)}px, 0) scale(${sc.toFixed(4)})`;
        st.el.classList.toggle('is-sharp', p > 0.85);
      }
    }

    if (!document.hidden) rafId = requestAnimationFrame(tick);
  };

  const onVis = () => {
    if (!document.hidden) {
      lastTs = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  };
  document.addEventListener('visibilitychange', onVis);
  rafId = requestAnimationFrame(tick);

  return {
    unlockHero,
    destroy() {
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVis);
    },
  };
}

// ---------- 3. Tilted 3D Oblique Orbital Product Showcase ----------
function buildShowArtSvg(item) {
  const accent = item.accent || '#FF3C64';
  const motifs = {
    econ: `
      <path d="M24 198 L68 158 L108 172 L152 118 L196 132 L236 74" fill="none" stroke="${accent}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M24 198 L68 158 L108 172 L152 118 L196 132 L236 74 L236 226 L24 226 Z" fill="${accent}" opacity="0.14"/>
      <circle cx="152" cy="118" r="5" fill="#fff"/>
      <circle cx="236" cy="74" r="6" fill="${accent}"/>
      <line x1="24" y1="226" x2="236" y2="226" stroke="currentColor" stroke-opacity="0.24" stroke-width="1"/>
      <rect x="44" y="182" width="16" height="44" fill="currentColor" opacity="0.16"/>
      <rect x="84" y="168" width="16" height="58" fill="currentColor" opacity="0.16"/>
      <rect x="124" y="144" width="16" height="82" fill="currentColor" opacity="0.22"/>
      <rect x="164" y="114" width="16" height="112" fill="${accent}" opacity="0.45"/>
      <rect x="204" y="92" width="16" height="134" fill="${accent}" opacity="0.72"/>
    `,
    facts: `
      <circle cx="130" cy="140" r="68" fill="none" stroke="${accent}" stroke-width="1.5" stroke-dasharray="5 6"/>
      <ellipse cx="130" cy="140" rx="86" ry="30" transform="rotate(-24 130 140)" fill="none" stroke="currentColor" stroke-opacity="0.38" stroke-width="1.2"/>
      <ellipse cx="130" cy="140" rx="86" ry="30" transform="rotate(34 130 140)" fill="none" stroke="${accent}" stroke-opacity="0.65" stroke-width="1.2"/>
      <circle cx="130" cy="140" r="18" fill="${accent}" opacity="0.9"/>
      <circle cx="76" cy="110" r="6" fill="#fff"/>
      <circle cx="188" cy="166" r="5" fill="${accent}"/>
      <circle cx="130" cy="72" r="4" fill="#fff"/>
    `,
    tech: `
      <rect x="64" y="76" width="132" height="132" rx="8" fill="none" stroke="${accent}" stroke-width="2"/>
      <rect x="92" y="104" width="76" height="76" fill="${accent}" opacity="0.18" stroke="currentColor" stroke-opacity="0.4"/>
      <circle cx="130" cy="142" r="16" fill="${accent}"/>
      <g stroke="currentColor" stroke-opacity="0.38" stroke-width="2">
        <line x1="88" y1="54" x2="88" y2="76"/><line x1="130" y1="54" x2="130" y2="76"/><line x1="172" y1="54" x2="172" y2="76"/>
        <line x1="88" y1="208" x2="88" y2="230"/><line x1="130" y1="208" x2="130" y2="230"/><line x1="172" y1="208" x2="172" y2="230"/>
        <line x1="42" y1="104" x2="64" y2="104"/><line x1="42" y1="142" x2="64" y2="142"/><line x1="42" y1="180" x2="64" y2="180"/>
        <line x1="196" y1="104" x2="218" y2="104"/><line x1="196" y1="142" x2="218" y2="142"/><line x1="196" y1="180" x2="218" y2="180"/>
      </g>
    `,
    world: `
      <circle cx="130" cy="142" r="76" fill="none" stroke="currentColor" stroke-opacity="0.32" stroke-width="1.3"/>
      <ellipse cx="130" cy="142" rx="76" ry="26" fill="none" stroke="currentColor" stroke-opacity="0.24" stroke-width="1"/>
      <ellipse cx="130" cy="142" rx="34" ry="76" fill="none" stroke="currentColor" stroke-opacity="0.24" stroke-width="1"/>
      <path d="M68 124 Q130 58 194 134" fill="none" stroke="${accent}" stroke-width="2.5" stroke-dasharray="4 4"/>
      <path d="M90 184 Q146 122 182 104" fill="none" stroke="#fff" stroke-opacity="0.7" stroke-width="1.8"/>
      <circle cx="68" cy="124" r="5" fill="#fff"/>
      <circle cx="194" cy="134" r="6" fill="${accent}"/>
      <circle cx="182" cy="104" r="4" fill="${accent}"/>
    `,
    life: `
      <circle cx="130" cy="142" r="72" fill="none" stroke="currentColor" stroke-opacity="0.18" stroke-width="12"/>
      <path d="M130 70 A72 72 0 1 1 68 178" fill="none" stroke="${accent}" stroke-width="12" stroke-linecap="round"/>
      <circle cx="130" cy="142" r="42" fill="${accent}" opacity="0.14"/>
      <text x="130" y="150" text-anchor="middle" fill="currentColor" font-size="26" font-weight="600" font-family="Cormorant Garamond, Georgia, serif">9:16</text>
    `,
  };
  return `<svg class="orbit-card-svg" viewBox="0 0 260 270" aria-hidden="true">${motifs[item.motif] || motifs.econ}</svg>`;
}

export function initObliqueOrbitShowcase({ sectionEl, stageEl, annotationEl, dotsEl, prevBtn, nextBtn, angleReadoutEl, items }) {
  if (!stageEl || !items || !items.length) return { destroy() {} };

  const count = items.length;
  const stepRad = (Math.PI * 2) / count;
  const slantRad = (-13.5 * Math.PI) / 180; // Signature diagonal tilted ring

  // Build cards DOM
  stageEl.innerHTML = `
    <svg class="orbit-track-svg" viewBox="0 0 1000 540" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <g transform="translate(500 270) rotate(-13.5)">
        <ellipse cx="0" cy="0" rx="370" ry="126" fill="none" stroke="currentColor" stroke-opacity="0.18" stroke-width="1" stroke-dasharray="4 6"/>
        <ellipse cx="0" cy="0" rx="398" ry="142" fill="none" stroke="currentColor" stroke-opacity="0.08" stroke-width="1"/>
        <circle cx="-370" cy="0" r="3" fill="#FF3C64"/>
        <circle cx="370" cy="0" r="3" fill="currentColor" fill-opacity="0.45"/>
      </g>
    </svg>
    <div class="orbit-ring-layer" id="orbitRingLayer"></div>
  `;

  const layer = stageEl.querySelector('#orbitRingLayer');
  const cardEls = items.map((item, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'orbit-card';
    btn.style.setProperty('--item-accent', item.accent || '#FF3C64');
    btn.setAttribute('aria-label', `${item.index} ${item.name}`);
    btn.innerHTML = `
      <div class="orbit-card-top">
        <span class="orbit-card-num">${item.index}</span>
        <span class="orbit-card-status ${item.statusType}">${item.statusLabel}</span>
      </div>
      <div class="orbit-card-art">${buildShowArtSvg(item)}</div>
      <div class="orbit-card-bottom">
        <span class="orbit-card-cat">${item.category}</span>
        <strong class="orbit-card-title">${item.name}</strong>
      </div>
    `;
    btn.addEventListener('click', () => {
      snapToIndex(idx);
    });
    layer.appendChild(btn);
    return btn;
  });

  // Build index dots
  let dotEls = [];
  if (dotsEl) {
    dotsEl.innerHTML = items.map((item, idx) =>
      `<button type="button" class="orbit-dot ${idx === 0 ? 'active' : ''}" data-idx="${idx}" aria-label="Xem ${item.name}">${item.index}</button>`
    ).join('');
    dotEls = [...dotsEl.querySelectorAll('.orbit-dot')];
    dotEls.forEach((d) => {
      d.addEventListener('click', () => snapToIndex(Number(d.dataset.idx)));
    });
  }

  let targetAngle = 0;
  let currentAngle = 0;
  let activeIdx = -1;
  let isHovered = false;
  let isDragging = false;
  let dragStartX = 0;
  let dragStartAngle = 0;
  let lastScrollProgress = 0;
  let hasScrollInit = false;
  let lastTs = performance.now();
  let rafId = 0;

  function updateAnnotation(idx) {
    if (idx === activeIdx) return;
    activeIdx = idx;
    const item = items[idx];

    cardEls.forEach((el, i) => el.classList.toggle('is-active', i === idx));
    dotEls.forEach((el, i) => el.classList.toggle('active', i === idx));

    if (!annotationEl) return;
    annotationEl.classList.add('is-swapping');
    setTimeout(() => {
      annotationEl.innerHTML = `
        <div class="annot-top">
          <span class="annot-index">${item.index} / ${String(count).padStart(2, '0')}</span>
          <span class="status-chip ${item.statusType === 'active' ? '' : 'draft'}">${item.statusLabel}</span>
        </div>
        <h3 class="annot-title">${item.name}</h3>
        <p class="annot-desc">${item.desc}</p>
        <ul class="annot-list">
          ${(item.highlights || []).map((h) => `<li>${h}</li>`).join('')}
        </ul>
        <div class="annot-meta">
          <span><strong>Định dạng:</strong> ${item.format}</span>
          <span><strong>Nhịp đăng:</strong> ${item.cadence}</span>
        </div>
      `;
      annotationEl.classList.remove('is-swapping');
    }, 110);
  }

  function snapToIndex(idx) {
    const desired = -idx * stepRad;
    // Pick shortest angular path
    const diff = ((desired - targetAngle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    targetAngle += diff;
  }

  function getFrontIndex(angle) {
    let bestIdx = 0;
    let bestZ = -Infinity;
    for (let i = 0; i < count; i++) {
      const z = Math.cos(angle + i * stepRad);
      if (z > bestZ) {
        bestZ = z;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  if (prevBtn) prevBtn.addEventListener('click', () => { targetAngle += stepRad; });
  if (nextBtn) nextBtn.addEventListener('click', () => { targetAngle -= stepRad; });

  stageEl.addEventListener('pointerenter', () => { isHovered = true; });
  stageEl.addEventListener('pointerleave', () => { isHovered = false; });
  stageEl.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.orbit-card')) return;
    isDragging = true;
    dragStartX = e.clientX;
    dragStartAngle = targetAngle;
    stageEl.setPointerCapture?.(e.pointerId);
  });
  window.addEventListener('pointermove', (e) => {
    if (!isDragging) return;
    const dx = e.clientX - dragStartX;
    targetAngle = dragStartAngle + dx * 0.0065;
  });
  window.addEventListener('pointerup', () => {
    if (!isDragging) return;
    isDragging = false;
    // Gently snap to nearest card
    const nearest = Math.round(-targetAngle / stepRad);
    targetAngle = -nearest * stepRad;
  });

  const renderOrbit = (now) => {
    const dt = (now - lastTs) * 0.001;
    lastTs = now;

    // Gentle scroll-linked rotation while passing through section
    if (sectionEl && !isDragging) {
      const rect = sectionEl.getBoundingClientRect();
      const vh = Math.max(1, window.innerHeight);
      const total = vh + rect.height;
      const prog = clamp01((vh - rect.top) / total);
      if (hasScrollInit && prog > 0.02 && prog < 0.98) {
        const delta = prog - lastScrollProgress;
        if (Math.abs(delta) > 0.0005 && Math.abs(delta) < 0.25) {
          targetAngle -= delta * Math.PI * 1.15;
        }
      }
      lastScrollProgress = prog;
      hasScrollInit = true;
    }

    // Subtle idle orbit drift when not interacting
    if (!isHovered && !isDragging && !prefersReducedMotion()) {
      targetAngle -= dt * 0.085;
    }

    currentAngle = prefersReducedMotion()
      ? targetAngle
      : damp(currentAngle, targetAngle, 6.5, dt);

    const w = stageEl.clientWidth || 720;
    const h = stageEl.clientHeight || 440;
    const isNarrow = w < 520;
    const rx = isNarrow ? w * 0.34 : Math.min(340, w * 0.39);
    const ry = isNarrow ? 54 : Math.min(92, h * 0.20);
    const reduced = prefersReducedMotion();

    for (let i = 0; i < count; i++) {
      const theta = currentAngle + i * stepRad;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      const x = rx * sinT;
      // Diagonal oblique plane: y combines vertical ellipse radius + slant from x
      const y = x * Math.sin(slantRad) - cosT * ry + (isNarrow ? 12 : 18);
      const depth = (cosT + 1) / 2; // 0 back -> 1 front
      const scale = (isNarrow ? 0.52 : 0.56) + (isNarrow ? 0.42 : 0.48) * depth;
      const opacity = 0.24 + 0.76 * Math.pow(depth, 1.25);
      const blur = reduced ? 0 : Math.max(0, (1 - depth) * 5.2);
      const rotY = reduced ? 0 : -sinT * 22;
      const rotZ = reduced ? 0 : -4.5 + sinT * 3.8;

      const el = cardEls[i];
      el.style.transform = `translate3d(-50%, -50%, 0) translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale.toFixed(3)}) rotateY(${rotY.toFixed(1)}deg) rotateZ(${rotZ.toFixed(1)}deg)`;
      el.style.opacity = opacity.toFixed(3);
      el.style.filter = blur > 0.25 ? `blur(${blur.toFixed(1)}px)` : 'none';
      el.style.zIndex = String(Math.round(depth * 100));
    }

    const frontIdx = getFrontIndex(currentAngle);
    updateAnnotation(frontIdx);

    if (angleReadoutEl) {
      const deg = Math.round((((-currentAngle * 180) / Math.PI) % 360 + 360) % 360);
      angleReadoutEl.textContent = `${String(deg).padStart(3, '0')}°`;
    }

    if (!document.hidden) rafId = requestAnimationFrame(renderOrbit);
  };

  const onVis = () => {
    if (!document.hidden) {
      lastTs = performance.now();
      rafId = requestAnimationFrame(renderOrbit);
    }
  };
  document.addEventListener('visibilitychange', onVis);
  updateAnnotation(0);
  rafId = requestAnimationFrame(renderOrbit);

  return {
    destroy() {
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVis);
    },
  };
}
