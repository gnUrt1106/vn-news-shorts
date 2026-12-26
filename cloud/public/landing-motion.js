// landing-motion.js — Trà Đá Studio Landing Motion Engine
// Reconstructed vanilla ES module adaptations of shipped artifacts from:
//   - https://landonorris.com/ (lando-by-OFF+BRAND.05.js, lando.css):
//       1. e0()    [data-oval-scroll]                   — elliptical clip-path + line reveal
//       2. marquee [data-marquee-scroll-direction-target] — scroll-direction-reactive ticker
//       3. I_()    [data-horizontal-section]            — sticky pinned horizontal reel + inner parallax
//       4. H_()    [data-otot-section]                  — opposing split-column convergence
//       5. ZZ()    [data-helmet-grid]                   — 4-column staggered cascading gallery
//       6. q8()    [data-social-callout="wrap"]         — curved fan-out card arc
//   - Mixed with Trà Đá Studio NZN dual-theme tokens & split-shutter orbital preloader.
// ZERO continuous scroll-blur traps: every reveal is one-shot and guaranteed sharp at bottom scroll.

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const clamp01 = (v) => Math.max(0, Math.min(1, v));

export function damp(cur, target, lambda, dtSec) {
  return cur + (target - cur) * (1 - Math.exp(-lambda * Math.min(0.08, Math.max(0.001, dtSec))));
}

function easeOutExpo(t) {
  return t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

// ---------- 1. Full-Bleed 4-Cell Architectural Preloader (chandebootcamp.com REA) ----------
let preloaderPlayedInPage = false;

const CHANDE_CURVE = [
  [0, 0],
  [0.14, 0.15],
  [0.3, 0.16],
  [0.46, 0.5],
  [0.6, 0.53],
  [0.8, 0.88],
  [0.92, 0.93],
  [1, 1],
];

function chandeCurveAt(t) {
  if (t <= CHANDE_CURVE[0][0]) return CHANDE_CURVE[0][1];
  for (let i = 1; i < CHANDE_CURVE.length; i++) {
    if (t <= CHANDE_CURVE[i][0]) {
      const [ta, pa] = CHANDE_CURVE[i - 1];
      const [tb, pb] = CHANDE_CURVE[i];
      const u = (t - ta) / (tb - ta || 1);
      return pa + (pb - pa) * (u * u * (3 - 2 * u));
    }
  }
  return 1;
}

function paintBayerDither(canvas) {
  if (!canvas) return;
  const scale = 6;
  const w = Math.max(80, Math.ceil(window.innerWidth / scale));
  const h = Math.max(60, Math.ceil(window.innerHeight / scale));
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const bayer4 = [
    0, 8, 2, 10,
    12, 4, 14, 6,
    3, 11, 1, 9,
    15, 7, 13, 5,
  ];
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    const ny = y / h;
    for (let x = 0; x < w; x++) {
      const nx = x / w;
      const dx = nx - 0.5;
      const dy = (ny - 0.5) * 1.15;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const glow = Math.max(0, 1 - dist * 1.38);
      const t = bayer4[(y & 3) * 4 + (x & 3)] / 16;
      const idx = (y * w + x) * 4;

      if (glow > t * 0.92) {
        // Subtle obsidian-crimson broadcast warmth matching Trà Đá Studio
        const isAccent = nx > 0.28 && nx < 0.72 && Math.abs(ny - 0.5) < 0.28 && glow > t * 1.05;
        d[idx] = isAccent ? 64 : 26;
        d[idx + 1] = isAccent ? 12 : 28;
        d[idx + 2] = isAccent ? 28 : 34;
      } else {
        d[idx] = 2;
        d[idx + 1] = 3;
        d[idx + 2] = 5;
      }
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

function getHanoiClockText() {
  try {
    const fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    return `${fmt.format(new Date())} GMT+7`;
  } catch {
    return '06:00 GMT+7';
  }
}

function wordifyPreloader(preloaderEl) {
  const nodes = [...preloaderEl.querySelectorAll('[data-cl-word]')];
  const created = [];
  for (const el of nodes) {
    if (el.dataset.wordified === '1') {
      created.push(...el.querySelectorAll('.cl-word'));
      continue;
    }
    const text = el.textContent || '';
    if (!text.trim()) continue;
    el.dataset.wordified = '1';
    el.textContent = '';
    for (const part of text.split(/(\s+)/)) {
      if (!part) continue;
      if (!part.trim()) {
        el.appendChild(document.createTextNode(part));
        continue;
      }
      const w = document.createElement('span');
      w.className = 'cl-word';
      const t = document.createElement('span');
      t.className = 'cl-wt';
      t.textContent = part;
      const b = document.createElement('span');
      b.className = 'cl-wb';
      w.append(t, b);
      el.appendChild(w);
      created.push(w);
    }
  }
  return created;
}

export function runVipPreloader(preloaderEl, onComplete = () => {}) {
  if (!preloaderEl) {
    onComplete();
    return;
  }
  if (preloaderPlayedInPage || prefersReducedMotion()) {
    preloaderEl.classList.add('hidden');
    onComplete();
    return;
  }
  preloaderPlayedInPage = true;

  const backdrop = preloaderEl.querySelector('#clBackdrop');
  const ditherCanvas = preloaderEl.querySelector('#clDitherCanvas');
  const bar = preloaderEl.querySelector('#clBar');
  const fill = preloaderEl.querySelector('#clFill');
  const pctEl = preloaderEl.querySelector('#clPct');
  const clockEl = preloaderEl.querySelector('#clClock');
  const brandCell = preloaderEl.querySelector('#clBrandCell');
  const trackCell = preloaderEl.querySelector('#clTrackCell');
  const nav1Cell = preloaderEl.querySelector('#clNav1Cell');
  const nav2Cell = preloaderEl.querySelector('#clNav2Cell');
  const flippers = [...preloaderEl.querySelectorAll('[data-cl-flip]')];
  const skipBtn = preloaderEl.querySelector('#clSkipBtn');

  if (clockEl) clockEl.textContent = getHanoiClockText();
  preloaderEl.classList.remove('hidden', 'is-revealing');
  document.documentElement.style.overflow = 'hidden';
  paintBayerDither(ditherCanvas);

  const words = wordifyPreloader(preloaderEl);

  // Unified master clock timeline (ms)
  const enterStart = 40;
  const enterDur = 420;
  const loadStart = 280;
  const loadDur = 1200;
  const holdDur = 180;
  const dockStart = loadStart + loadDur + holdDur; // 1660
  const dockDur = 680;
  const revealStart = dockStart + Math.round(dockDur * 0.35); // 1898
  const revealDur = 560;
  const fadeStart = dockStart + dockDur - 120; // 2220
  const fadeDur = 240;
  const totalDur = Math.max(revealStart + revealDur, fadeStart + fadeDur) + 40; // ~2500ms

  const ease = 'cubic-bezier(0.76, 0, 0.24, 1)';
  const sweepEase = 'cubic-bezier(0.86, 0, 0.07, 1)';
  const anims = [];
  const step = (node, keyframes, delay, duration, easing = ease) => {
    if (!node || typeof node.animate !== 'function') return;
    const a = node.animate(keyframes, { delay, duration: Math.max(1, duration), easing, fill: 'both' });
    a.pause();
    anims.push(a);
  };

  // 1. Bar wipes open from center
  step(bar, [{ clipPath: 'inset(0 50% 0 50%)' }, { clipPath: 'inset(0 0% 0 0%)' }], enterStart, enterDur);

  // 2. Per-word crimson block-reveal sweep
  const wIn = 210;
  const wHold = 60;
  const wOut = 230;
  const wTotal = wIn + wHold + wOut;
  const aPt = wIn / wTotal;
  const bPt = (wIn + wHold) / wTotal;
  words.forEach((w, i) => {
    const at = enterStart + enterDur * 0.8 + i * 44;
    const block = w.querySelector('.cl-wb');
    const txt = w.querySelector('.cl-wt');
    step(
      block,
      [
        { transform: 'scaleX(0)', transformOrigin: 'left center', offset: 0, easing: sweepEase },
        { transform: 'scaleX(1)', transformOrigin: 'left center', offset: aPt, easing: 'linear' },
        { transform: 'scaleX(1)', transformOrigin: 'right center', offset: bPt, easing: sweepEase },
        { transform: 'scaleX(0)', transformOrigin: 'right center', offset: 1 },
      ],
      at,
      wTotal,
      'linear'
    );
    step(
      txt,
      [
        { opacity: 0, offset: 0 },
        { opacity: 0, offset: aPt },
        { opacity: 1, offset: Math.min(1, aPt + 0.001) },
        { opacity: 1, offset: 1 },
      ],
      at,
      wTotal,
      'linear'
    );
  });

  // 3. Dock upward from center to top edge
  step(
    bar,
    [{ transform: 'translateY(calc(50vh - var(--cl-bar-h) / 2))' }, { transform: 'translateY(0)' }],
    dockStart,
    dockDur
  );
  // Subtle surface shift on dock so cells tighten onto the navbar
  step(
    brandCell,
    [{ backgroundColor: 'rgba(2,3,5,0)' }, { backgroundColor: 'rgba(10,12,16,0.96)' }],
    dockStart,
    dockDur
  );
  step(
    trackCell,
    [{ backgroundColor: 'rgba(255,255,255,0.04)' }, { backgroundColor: 'rgba(2,3,5,0.96)' }],
    dockStart,
    dockDur
  );
  step(
    nav1Cell,
    [{ backgroundColor: 'rgba(2,3,5,0)' }, { backgroundColor: 'rgba(10,12,16,0.96)' }],
    dockStart,
    dockDur
  );
  step(
    nav2Cell,
    [{ backgroundColor: 'rgba(2,3,5,0)' }, { backgroundColor: 'rgba(17,19,24,0.96)' }],
    dockStart,
    dockDur
  );
  // Sweep crimson fill cleanly off the right edge of cell 2
  step(fill, [{ transform: 'translateX(0)' }, { transform: 'translateX(101%)' }], dockStart, dockDur * 0.72);

  // 4. Vertical text flippers roll up to live clock + section labels
  flippers.forEach((f) => {
    const shiftVar = f.closest('.cl-flip--single') ? 'var(--cl-single-h)' : 'var(--cl-face-h)';
    step(
      f,
      [{ transform: 'translateY(0)' }, { transform: `translateY(calc(${shiftVar} * -1))` }],
      dockStart + 110,
      dockDur - 110
    );
  });

  // 5. Curtain retracts downward, unveiling the Hero
  step(backdrop, [{ clipPath: 'inset(0% 0 0 0)' }, { clipPath: 'inset(100% 0 0 0)' }], revealStart, revealDur);

  // 6. Cross-fade bar smoothly into the sticky landing navbar
  step(bar, [{ opacity: 1 }, { opacity: 0 }], fadeStart, fadeDur, 'linear');

  let finished = false;
  let heroTriggered = false;
  let rafId = 0;

  const finish = () => {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(rafId);
    anims.forEach((a) => a.cancel());
    preloaderEl.classList.add('hidden');
    document.documentElement.style.overflow = '';
    window.removeEventListener('keydown', onKey);
    if (!heroTriggered) {
      heroTriggered = true;
      onComplete();
    }
  };

  const onKey = (e) => {
    if (e.key === 'Escape' || e.key === 'Enter') finish();
  };
  if (skipBtn) skipBtn.addEventListener('click', (e) => { e.stopPropagation(); finish(); }, { once: true });
  preloaderEl.addEventListener('click', finish, { once: true });
  window.addEventListener('keydown', onKey);

  const t0 = performance.now();
  const tick = (now) => {
    if (finished) return;
    const T = Math.min(totalDur, Math.max(0, now - t0));
    for (let i = 0; i < anims.length; i++) anims[i].currentTime = T;

    const prog = chandeCurveAt(clamp01((T - loadStart) / loadDur));
    if (fill) fill.style.width = `${(prog * 100).toFixed(2)}%`;
    const pct = Math.round(prog * 100);
    if (pctEl) pctEl.textContent = `${String(pct).padStart(2, '0')}%`;
    preloaderEl.setAttribute('aria-valuenow', String(pct));

    if (T >= dockStart && !preloaderEl.classList.contains('is-revealing')) {
      preloaderEl.classList.add('is-revealing');
    }
    if (!heroTriggered && T >= revealStart + 180) {
      heroTriggered = true;
      document.documentElement.style.overflow = '';
      onComplete();
    }

    if (T >= totalDur) {
      finish();
      return;
    }
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);
}

// ---------- 2. One-Shot Oval Mask + Slide-Up Reveals (Zero Blur Trap) ----------
export function initOvalScrollReveals(rootEl) {
  if (!rootEl) return { unlockHero() {}, destroy() {} };

  const ovals = [...rootEl.querySelectorAll('[data-oval-scroll]')];
  const reveals = [...rootEl.querySelectorAll('[data-reveal]')];
  const allTargets = [...ovals, ...reveals];

  const markRevealed = (el) => {
    if (el.classList.contains('is-revealed')) return;
    el.classList.add('is-revealed');
    el.style.filter = 'none';
    el.style.opacity = '1';
    if (el.hasAttribute('data-oval-scroll')) {
      const lines = el.querySelectorAll('.ln-oval-line');
      lines.forEach((line, idx) => {
        line.style.transitionDelay = `${idx * 90}ms`;
        line.classList.add('is-open');
        // Clear clip-path once finished so Vietnamese diacritics/descenders are never trimmed
        setTimeout(() => {
          line.style.clipPath = 'none';
        }, 900 + idx * 90);
      });
    }
  };

  if (prefersReducedMotion()) {
    allTargets.forEach(markRevealed);
    return { unlockHero() {}, destroy() {} };
  }

  let heroUnlocked = false;
  const unlockHero = () => {
    heroUnlocked = true;
    allTargets.forEach((el) => {
      if (el.hasAttribute('data-hero-reveal')) markRevealed(el);
    });
  };

  const revealIfVisible = () => {
    const vh = Math.max(1, window.innerHeight);
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - vh);
    const atBottom = window.scrollY >= maxScroll - 120;

    for (const el of allTargets) {
      if (el.classList.contains('is-revealed')) continue;
      if (el.hasAttribute('data-hero-reveal') && !heroUnlocked) continue;
      if (atBottom) {
        markRevealed(el);
        continue;
      }
      const r = el.getBoundingClientRect();
      if (r.top <= vh * 0.96) markRevealed(el);
    }
  };

  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        if (entry.target.hasAttribute('data-hero-reveal') && !heroUnlocked) continue;
        markRevealed(entry.target);
        io.unobserve(entry.target);
      }
    },
    { threshold: 0.05, rootMargin: '0px 0px -10px 0px' }
  );

  for (const el of allTargets) {
    if (!el.hasAttribute('data-hero-reveal')) io.observe(el);
  }

  const onScroll = () => revealIfVisible();
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });

  // Safety fallback: ensure visible hero/above-fold elements never stay hidden
  const fallbackTimer = setTimeout(() => {
    unlockHero();
    revealIfVisible();
  }, 2400);

  return {
    unlockHero,
    destroy() {
      io.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      clearTimeout(fallbackTimer);
    },
  };
}

// ---------- 3. Scroll-Direction-Reactive Marquee ----------
export function initDirectionMarquee(rootEl) {
  if (!rootEl) return { destroy() {} };
  const wraps = [...rootEl.querySelectorAll('[data-marquee-scroll-direction-target]')];
  if (!wraps.length) return { destroy() {} };

  const controllers = wraps.map((wrap) => {
    const track = wrap.querySelector('[data-marquee-scroll-target]');
    const source = wrap.querySelector('[data-marquee-collection-target]');
    if (!track || !source) return () => {};

    // Ensure seamless duplication (3x copies total)
    track.querySelectorAll('[data-marquee-clone="1"]').forEach((n) => n.remove());
    for (let i = 0; i < 2; i++) {
      const clone = source.cloneNode(true);
      clone.setAttribute('aria-hidden', 'true');
      clone.setAttribute('data-marquee-clone', '1');
      track.appendChild(clone);
    }

    if (prefersReducedMotion()) return () => {};

    let offsetPx = 0;
    let direction = -1; // -1 moves left, +1 moves right
    let velBoost = 0;
    let lastScrollY = window.scrollY;
    let lastTs = performance.now();
    let rafId = 0;

    const baseSpeed = Number(wrap.dataset.marqueeSpeed || 46); // px/sec
    const hoverPause = wrap.hasAttribute('data-marquee-hover-pause');
    let speedMul = 1;
    let isHovered = false;

    const onEnter = () => { if (hoverPause) isHovered = true; };
    const onLeave = () => { if (hoverPause) isHovered = false; };
    wrap.addEventListener('pointerenter', onEnter);
    wrap.addEventListener('pointerleave', onLeave);

    const onScroll = () => {
      const y = window.scrollY;
      const dy = y - lastScrollY;
      lastScrollY = y;
      if (Math.abs(dy) > 1) {
        direction = dy > 0 ? -1 : 1;
        velBoost = Math.max(-180, Math.min(180, -dy * 1.4));
        wrap.setAttribute('data-marquee-status', direction === -1 ? 'normal' : 'inverted');
      }
    };

    const tick = (now) => {
      const dt = Math.min(0.06, Math.max(0.001, (now - lastTs) * 0.001));
      lastTs = now;

      const loopW = source.offsetWidth || 1000;
      speedMul = damp(speedMul, isHovered ? 0 : 1, 7.0, dt);
      velBoost = damp(velBoost, 0, 5.5, dt);
      offsetPx += (direction * baseSpeed * speedMul + velBoost * speedMul) * dt;

      if (offsetPx <= -loopW) offsetPx += loopW;
      if (offsetPx > 0) offsetPx -= loopW;

      track.style.transform = `translate3d(${offsetPx.toFixed(1)}px, 0, 0)`;
      if (!document.hidden) rafId = requestAnimationFrame(tick);
    };

    const onVis = () => {
      if (!document.hidden) {
        lastTs = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('visibilitychange', onVis);
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      wrap.removeEventListener('pointerenter', onEnter);
      wrap.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVis);
    };
  });

  return { destroy: () => controllers.forEach((fn) => fn()) };
}

// ---------- 4. Sticky Pinned Horizontal Reel (Lando I_()) ----------
export function initHorizontalTrack(sectionEl) {
  if (!sectionEl) return { destroy() {} };
  const track = sectionEl.querySelector('.ln-hscroll-track');
  const barFill = sectionEl.querySelector('#reelProgressFill');
  const counterEl = sectionEl.querySelector('#reelCounter');
  const cards = [...sectionEl.querySelectorAll('.ln-hcard')];
  const imgs = [...sectionEl.querySelectorAll('.ln-hcard-img')];

  if (!track || !cards.length) return { destroy() {} };

  let curP = 0;
  let maxShift = 0;
  let activeDesktop = false;
  let lastTs = performance.now();
  let rafId = 0;

  const measure = () => {
    activeDesktop = window.innerWidth > 900 && !prefersReducedMotion();
    if (!activeDesktop) {
      sectionEl.style.height = 'auto';
      track.style.transform = 'none';
      imgs.forEach((img) => { img.style.transform = 'none'; });
      return;
    }
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const padTail = 64;
    maxShift = Math.max(0, track.scrollWidth - vw + padTail);
    const totalHeight = Math.max(vh * 1.8, Math.min(vh * 2.8, maxShift + vh));
    sectionEl.style.height = `${Math.round(totalHeight)}px`;
  };

  const updateProgressUi = (p) => {
    if (barFill) barFill.style.transform = `scaleX(${p.toFixed(4)})`;
    if (counterEl) {
      const idx = Math.min(cards.length, Math.max(1, Math.round(p * (cards.length - 1)) + 1));
      counterEl.textContent = `${String(idx).padStart(2, '0')} / ${String(cards.length).padStart(2, '0')}`;
    }
  };

  const tick = (now) => {
    const dt = (now - lastTs) * 0.001;
    lastTs = now;

    if (activeDesktop) {
      const rect = sectionEl.getBoundingClientRect();
      const scrollable = Math.max(1, rect.height - window.innerHeight);
      const targetP = clamp01(-rect.top / scrollable);
      curP = damp(curP, targetP, 9.5, dt);

      const x = -curP * maxShift;
      track.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;

      // Inner image parallax matching Lando's ±horizontal shift
      const vw = window.innerWidth;
      for (let i = 0; i < cards.length; i++) {
        const img = imgs[i];
        if (!img) continue;
        const cr = cards[i].getBoundingClientRect();
        const centerDist = ((cr.left + cr.width * 0.5) - vw * 0.5) / vw;
        const shift = Math.max(-24, Math.min(24, centerDist * 28));
        img.style.transform = `translate3d(${shift.toFixed(1)}px, 0, 0) scale(1.08)`;
      }

      updateProgressUi(curP);
    }

    if (!document.hidden) rafId = requestAnimationFrame(tick);
  };

  const onMobileScroll = () => {
    if (activeDesktop) return;
    const maxS = Math.max(1, track.scrollWidth - track.clientWidth);
    updateProgressUi(clamp01(track.scrollLeft / maxS));
  };

  const onResize = () => measure();
  const onVis = () => {
    if (!document.hidden) {
      lastTs = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  };

  window.addEventListener('resize', onResize, { passive: true });
  track.addEventListener('scroll', onMobileScroll, { passive: true });
  document.addEventListener('visibilitychange', onVis);

  // Remeasure once images finish loading
  imgs.forEach((img) => {
    if (!img.complete) img.addEventListener('load', measure, { once: true });
  });

  measure();
  updateProgressUi(0);
  rafId = requestAnimationFrame(tick);

  return {
    destroy() {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      track.removeEventListener('scroll', onMobileScroll);
      document.removeEventListener('visibilitychange', onVis);
    },
  };
}

// ---------- 5. Split Converging Dual-Column Showcase (Lando H_()) ----------
export function initSplitConverge(sectionEl) {
  if (!sectionEl) return { destroy() {} };
  const leftCol = sectionEl.querySelector('.ln-otot-col.is-left');
  const rightCol = sectionEl.querySelector('.ln-otot-col.is-right');
  if (!leftCol || !rightCol) return { destroy() {} };

  if (prefersReducedMotion()) {
    leftCol.style.transform = 'none';
    rightCol.style.transform = 'none';
    return { destroy() {} };
  }

  let curP = 0;
  let lastTs = performance.now();
  let rafId = 0;

  const tick = (now) => {
    const dt = (now - lastTs) * 0.001;
    lastTs = now;

    if (window.innerWidth <= 900) {
      leftCol.style.transform = 'none';
      rightCol.style.transform = 'none';
    } else {
      const vh = Math.max(1, window.innerHeight);
      const rect = sectionEl.getBoundingClientRect();
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - vh);
      const atBottom = window.scrollY >= maxScroll - 100;
      const raw = atBottom ? 1 : (vh * 0.95 - rect.top) / (vh * 0.6);
      const targetP = clamp01(raw);
      curP = damp(curP, targetP, 8.5, dt);
      const offset = (1 - curP) * 44;
      leftCol.style.transform = `translate3d(${(-offset).toFixed(1)}px, 0, 0)`;
      rightCol.style.transform = `translate3d(${offset.toFixed(1)}px, 0, 0)`;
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
    destroy() {
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVis);
    },
  };
}

// ---------- 6. Single-Row 4-Card Button-Controlled Gallery Slider + Lightbox ----------
export function initCascadingGallery(gridEl, lightboxEl) {
  if (!gridEl) return { destroy() {} };
  const items = [...gridEl.querySelectorAll('.ln-gitem')];
  if (!items.length) return { destroy() {} };

  const section = gridEl.closest('section') || document;
  const prevBtn = section.querySelector('#galPrevBtn');
  const nextBtn = section.querySelector('#galNextBtn');
  const counterEl = section.querySelector('#galCounter');

  const getPerView = () => (window.innerWidth <= 1120 ? 2 : 4);
  let offset = 0;

  const updateSlider = () => {
    const perView = getPerView();
    const maxOffset = Math.max(0, items.length - perView);
    if (offset > maxOffset) offset = maxOffset;
    if (offset < 0) offset = 0;

    const firstRect = items[0].getBoundingClientRect();
    const gap = parseFloat(getComputedStyle(gridEl).gap || '18') || 18;
    const stepPx = firstRect.width + gap;
    gridEl.style.transform = `translate3d(${(-offset * stepPx).toFixed(1)}px, 0, 0)`;

    if (counterEl) {
      const start = String(offset + 1).padStart(2, '0');
      const end = String(Math.min(items.length, offset + perView)).padStart(2, '0');
      const total = String(items.length).padStart(2, '0');
      counterEl.textContent = `${start} – ${end} / ${total}`;
    }
  };

  const stepSlider = (dir) => {
    const perView = getPerView();
    const maxOffset = Math.max(0, items.length - perView);
    if (maxOffset === 0) return;
    offset = offset + dir;
    if (offset > maxOffset) offset = 0;
    if (offset < 0) offset = maxOffset;
    updateSlider();
  };

  const onPrev = () => stepSlider(-1);
  const onNext = () => stepSlider(1);
  if (prevBtn) prevBtn.addEventListener('click', onPrev);
  if (nextBtn) nextBtn.addEventListener('click', onNext);

  // Lightbox with Prev/Next & ArrowLeft/ArrowRight
  const lbImg = lightboxEl?.querySelector('#lbImg');
  const lbTitle = lightboxEl?.querySelector('#lbTitle');
  const lbDesc = lightboxEl?.querySelector('#lbDesc');
  const lbCounter = lightboxEl?.querySelector('#lbCounter');
  const lbPrev = lightboxEl?.querySelector('#lbPrevBtn');
  const lbNext = lightboxEl?.querySelector('#lbNextBtn');
  const lbClose = lightboxEl?.querySelector('#lbCloseBtn');
  let activeLbIdx = -1;

  const renderLb = (idx) => {
    activeLbIdx = ((idx % items.length) + items.length) % items.length;
    const btn = items[activeLbIdx];
    if (!lightboxEl || !lbImg || !btn) return;
    lbImg.src = btn.dataset.fullSrc || '';
    lbImg.alt = btn.dataset.title || '';
    if (lbTitle) lbTitle.textContent = btn.dataset.title || '';
    if (lbDesc) lbDesc.textContent = btn.dataset.desc || '';
    if (lbCounter) {
      lbCounter.textContent = `${String(activeLbIdx + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}`;
    }
  };

  const openLb = (idx) => {
    renderLb(idx);
    if (lightboxEl) lightboxEl.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  };

  const closeLb = () => {
    activeLbIdx = -1;
    if (lightboxEl) lightboxEl.classList.add('hidden');
    document.body.style.overflow = '';
  };

  const onLbPrev = () => { if (activeLbIdx >= 0) renderLb(activeLbIdx - 1); };
  const onLbNext = () => { if (activeLbIdx >= 0) renderLb(activeLbIdx + 1); };

  const itemClicks = items.map((item, idx) => {
    const fn = () => openLb(idx);
    item.addEventListener('click', fn);
    return [item, fn];
  });

  const onBackdrop = (e) => {
    if (e.target === lightboxEl) closeLb();
  };
  const onKey = (e) => {
    if (activeLbIdx < 0) return;
    if (e.key === 'Escape') closeLb();
    else if (e.key === 'ArrowLeft') renderLb(activeLbIdx - 1);
    else if (e.key === 'ArrowRight') renderLb(activeLbIdx + 1);
  };

  if (lightboxEl) lightboxEl.addEventListener('click', onBackdrop);
  if (lbClose) lbClose.addEventListener('click', closeLb);
  if (lbPrev) lbPrev.addEventListener('click', onLbPrev);
  if (lbNext) lbNext.addEventListener('click', onLbNext);
  window.addEventListener('keydown', onKey);
  window.addEventListener('resize', updateSlider, { passive: true });

  // Initial layout
  requestAnimationFrame(updateSlider);

  return {
    destroy() {
      if (prevBtn) prevBtn.removeEventListener('click', onPrev);
      if (nextBtn) nextBtn.removeEventListener('click', onNext);
      itemClicks.forEach(([el, fn]) => el.removeEventListener('click', fn));
      if (lightboxEl) lightboxEl.removeEventListener('click', onBackdrop);
      if (lbClose) lbClose.removeEventListener('click', closeLb);
      if (lbPrev) lbPrev.removeEventListener('click', onLbPrev);
      if (lbNext) lbNext.removeEventListener('click', onLbNext);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', updateSlider);
      document.body.style.overflow = '';
    },
  };
}

// ---------- 7. Curved Fan-Out Show Arc (Lando q8()) ----------
const FAN_PRESETS = {
  '-2': { scale: 0.78, rot: -15, xPct: -112, yPct: 9.0, z: 1, op: 0.68 },
  '-1': { scale: 0.90, rot: -7.5, xPct: -58, yPct: 2.6, z: 3, op: 0.90 },
  '0': { scale: 1.0, rot: 0, xPct: 0, yPct: 0.0, z: 10, op: 1.0 },
  '1': { scale: 0.90, rot: 7.5, xPct: 58, yPct: 2.6, z: 3, op: 0.90 },
  '2': { scale: 0.78, rot: 15, xPct: 112, yPct: 9.0, z: 1, op: 0.68 },
};

const FAN_PRESETS_MOBILE = {
  '-2': { scale: 0.72, rot: -12, xPct: -72, yPct: 7.5, z: 1, op: 0.38 },
  '-1': { scale: 0.85, rot: -6, xPct: -42, yPct: 2.4, z: 3, op: 0.80 },
  '0': { scale: 1.0, rot: 0, xPct: 0, yPct: 0.0, z: 10, op: 1.0 },
  '1': { scale: 0.85, rot: 6, xPct: 42, yPct: 2.4, z: 3, op: 0.80 },
  '2': { scale: 0.72, rot: 12, xPct: 72, yPct: 7.5, z: 1, op: 0.38 },
};

export function initFanOutShowcase({ sectionEl, wrapEl, annotationEl, dotsEl, prevBtn, nextBtn, items }) {
  if (!wrapEl || !items || !items.length) return { destroy() {} };

  const count = items.length;
  wrapEl.innerHTML = '';

  const cardEls = items.map((item, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ln-fan-card';
    btn.style.setProperty('--item-accent', item.accent || '#FF3C64');
    btn.setAttribute('aria-label', `${item.index} ${item.name}`);
    btn.innerHTML = `
      <div class="ln-fan-media">
        <img src="${item.still}" alt="${item.name}" loading="lazy" decoding="async" />
        <div class="ln-fan-scrim"></div>
      </div>
      <div class="ln-fan-top">
        <span class="ln-fan-num">${item.index}</span>
        <span class="ln-fan-status ${item.statusType}">${item.statusLabel}</span>
      </div>
      <div class="ln-fan-bottom">
        <span class="ln-fan-cat">${item.category}</span>
        <strong class="ln-fan-title">${item.name}</strong>
      </div>
    `;
    btn.addEventListener('click', () => {
      stopAuto();
      setActive(idx);
    });
    wrapEl.appendChild(btn);
    return btn;
  });

  let dotEls = [];
  if (dotsEl) {
    dotsEl.innerHTML = items
      .map(
        (item, idx) =>
          `<button type="button" class="orbit-dot ${idx === 0 ? 'active' : ''}" data-idx="${idx}" aria-label="Xem ${item.name}">${item.index}</button>`
      )
      .join('');
    dotEls = [...dotsEl.querySelectorAll('.orbit-dot')];
    dotEls.forEach((d) =>
      d.addEventListener('click', () => {
        stopAuto();
        setActive(Number(d.dataset.idx));
      })
    );
  }

  let activeIdx = 0;
  let fanProgress = prefersReducedMotion() ? 1 : 0;
  let swapTimer = 0;
  let autoStopped = false;
  let autoTimer = 0;
  let lastTs = performance.now();
  let rafId = 0;

  const stopAuto = () => {
    autoStopped = true;
    if (autoTimer) {
      clearInterval(autoTimer);
      autoTimer = 0;
    }
  };

  // Cyclic signed offset in [-2, +2] for 5 items
  const getSignedOffset = (i) => {
    let diff = (i - activeIdx + count) % count;
    if (diff > Math.floor(count / 2)) diff -= count;
    return Math.max(-2, Math.min(2, diff));
  };

  function renderAnnotation() {
    const item = items[activeIdx];
    cardEls.forEach((el, i) => el.classList.toggle('is-active', i === activeIdx));
    dotEls.forEach((el, i) => el.classList.toggle('active', i === activeIdx));
    if (!annotationEl) return;

    clearTimeout(swapTimer);
    annotationEl.classList.add('is-swapping');
    swapTimer = setTimeout(() => {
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
    }, 65);
  }

  function applyFanLayout(prog) {
    const isNarrow = window.innerWidth <= 680;
    const table = isNarrow ? FAN_PRESETS_MOBILE : FAN_PRESETS;
    cardEls.forEach((el, i) => {
      const off = getSignedOffset(i);
      const p = table[String(off)] || table['0'];
      const x = p.xPct * prog;
      const y = p.yPct * prog;
      const rot = p.rot * prog;
      const sc = 0.88 + (p.scale - 0.88) * prog;
      const op = off === 0 ? 1 : 0.45 + (p.op - 0.45) * prog;

      el.style.transform = `translate3d(-50%, -50%, 0) translate3d(${x.toFixed(1)}%, ${y.toFixed(1)}%, 0) rotate(${rot.toFixed(2)}deg) scale(${sc.toFixed(3)})`;
      el.style.opacity = op.toFixed(3);
      el.style.zIndex = String(p.z);
    });
  }

  function setActive(idx) {
    activeIdx = ((idx % count) + count) % count;
    renderAnnotation();
    applyFanLayout(fanProgress);
  }

  if (prevBtn) {
    prevBtn.addEventListener('click', () => {
      stopAuto();
      setActive(activeIdx - 1);
    });
  }
  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      stopAuto();
      setActive(activeIdx + 1);
    });
  }

  // Auto-advance every 3s until user manually clicks Next / Prev / card / dot
  if (!prefersReducedMotion() && count > 1) {
    autoTimer = setInterval(() => {
      if (autoStopped || document.hidden) return;
      setActive(activeIdx + 1);
    }, 3000);
  }

  const tick = (now) => {
    const dt = (now - lastTs) * 0.001;
    lastTs = now;

    if (prefersReducedMotion()) {
      fanProgress = 1;
    } else if (sectionEl) {
      const vh = Math.max(1, window.innerHeight);
      const rect = sectionEl.getBoundingClientRect();
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - vh);
      const atBottom = window.scrollY >= maxScroll - 100;
      const target = atBottom ? 1 : clamp01((vh * 0.96 - rect.top) / (vh * 0.48));
      fanProgress = damp(fanProgress, target, 7.5, dt);
    }

    applyFanLayout(fanProgress);
    if (!document.hidden) rafId = requestAnimationFrame(tick);
  };

  const onVis = () => {
    if (!document.hidden) {
      lastTs = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  };
  document.addEventListener('visibilitychange', onVis);

  renderAnnotation();
  applyFanLayout(fanProgress);
  rafId = requestAnimationFrame(tick);

  return {
    destroy() {
      cancelAnimationFrame(rafId);
      clearTimeout(swapTimer);
      stopAuto();
      document.removeEventListener('visibilitychange', onVis);
    },
  };
}

// ---------- 8. Smooth Eased Anchor Navigation ----------
function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function initSmoothAnchors(rootEl) {
  if (!rootEl) return { destroy() {} };
  const links = [...rootEl.querySelectorAll('a[href^="#"]')];
  if (!links.length) return { destroy() {} };

  let rafId = 0;
  const cancel = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const scrollToTarget = (targetEl, hash) => {
    const navH = rootEl.querySelector('.landing-nav')?.offsetHeight || 62;
    const rawY = targetEl.getBoundingClientRect().top + window.scrollY - navH;
    const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const destY = Math.max(0, Math.min(maxY, rawY));

    window.history.replaceState({}, '', hash);

    if (prefersReducedMotion()) {
      window.scrollTo(0, destY);
      return;
    }

    cancel();
    const startY = window.scrollY;
    const dist = destY - startY;
    const dur = Math.max(520, Math.min(950, 480 + Math.abs(dist) * 0.14));
    const t0 = performance.now();

    const step = (now) => {
      const p = clamp01((now - t0) / dur);
      window.scrollTo({ top: startY + dist * easeInOutCubic(p), behavior: 'instant' });
      if (p < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        rafId = 0;
      }
    };
    rafId = requestAnimationFrame(step);
  };

  const listeners = links.map((a) => {
    const fn = (e) => {
      const hash = a.getAttribute('href');
      if (!hash || hash === '#') return;
      const target = rootEl.querySelector(hash) || document.querySelector(hash);
      if (!target) return;
      e.preventDefault();
      scrollToTarget(target, hash);
    };
    a.addEventListener('click', fn);
    return [a, fn];
  });

  window.addEventListener('wheel', cancel, { passive: true });
  window.addEventListener('touchstart', cancel, { passive: true });

  return {
    destroy() {
      cancel();
      listeners.forEach(([a, fn]) => a.removeEventListener('click', fn));
      window.removeEventListener('wheel', cancel);
      window.removeEventListener('touchstart', cancel);
    },
  };
}
