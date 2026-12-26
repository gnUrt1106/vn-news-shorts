// nzn-motion.js — Reconstructed motion primitives from https://nzn.co.jp/en/
// Faithful mathematical port of:
//   1. scrollFollow.EhtRaAyI.js   (frame-rate-independent damped scroll follower)
//   2. textBlockMotion.DMoJ_kLF.js (grapheme-aware Mulberry32 fill/outline redaction sweep)
//   3. config.BueEbtHV.js + loadingIntroMotion.BchmqbF8.js (120-band vortex ribbon & easeInOutQuint)
//   4. WorkOutline.BS83E7x1.css   (modular card reveal choreography)

const BASE_FRAME_MS = 1000 / 60;
const prefersReducedMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeInOutQuint = (t) => (t < 0.5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2);

// ---------- 1. ScrollFollow (exact analytical recovery on dropped frames) ----------
export function dampedStep(cur, prevTgt, tgt, stiffness, dt, frameMs = BASE_FRAME_MS) {
  if (dt <= 0 || stiffness <= 0) return cur;
  const s = Math.min((stiffness * frameMs) / 10, 1);
  if (s === 1) return tgt;
  const decay = (1 - s) ** (dt / frameMs);
  const lag = (frameMs * (1 - s)) / s;
  const vel = tgt - prevTgt;
  const next = tgt + (cur - prevTgt) * decay - (vel * lag * (1 - decay)) / dt;
  return Math.max(Math.min(cur, tgt), Math.min(Math.max(cur, tgt), next));
}

export class ScrollFollow {
  constructor() {
    this.previousTarget = null;
    this.frameMs = BASE_FRAME_MS;
    this.intervals = [];
    this.recovering = false;
  }

  reset(val = null) {
    this.previousTarget = val;
    this.recovering = false;
  }

  update(cur, tgt, stiffness, dt) {
    const prevTgt = this.previousTarget ?? tgt;
    this.previousTarget = tgt;
    if (dt <= 0) return cur;
    const spiked = dt > this.frameMs * 1.5;
    const useAnalytical = spiked || this.recovering;
    const fm = this.frameMs;
    this.recovering = spiked;

    if (dt >= 4 && dt <= 24) {
      this.intervals.push(dt);
      if (this.intervals.length > 12) this.intervals.shift();
      if (this.intervals.length >= 4) {
        const sorted = [...this.intervals].sort((a, b) => a - b);
        this.frameMs = sorted[Math.floor(sorted.length / 2)];
      }
    }

    return useAnalytical
      ? dampedStep(cur, prevTgt, tgt, stiffness, dt, fm)
      : cur + (tgt - cur) * Math.max(0, Math.min((stiffness * dt) / 10, 1));
  }
}

export function initScrollRail(railEl) {
  if (!railEl) return { destroy() {} };
  if (prefersReducedMotion()) {
    const updateStatic = () => {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const p = clamp01(window.scrollY / maxScroll);
      railEl.style.transform = `scaleX(${p.toFixed(4)})`;
    };
    window.addEventListener('scroll', updateStatic, { passive: true });
    updateStatic();
    return { destroy: () => window.removeEventListener('scroll', updateStatic) };
  }

  const follower = new ScrollFollow();
  let cur = 0;
  let lastTs = performance.now();
  let rafId = 0;

  const tick = (now) => {
    const dt = Math.min(80, Math.max(1, now - lastTs));
    lastTs = now;
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const tgt = clamp01(window.scrollY / maxScroll);
    cur = follower.update(cur, tgt, 1.35, dt);
    railEl.style.transform = `scaleX(${cur.toFixed(4)})`;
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

// ---------- 2. TextBlockMotion (Vietnamese-safe grapheme redaction reveal) ----------
const NZN_ENTER = { enterMsPerChar: 710 / 11, hold: 160, clearMsPerChar: 60 };
const NZN_REPLACE = { coverMsPerChar: 620 / 13, replaceMsPerChar: 440 / 13, uncoverMsPerChar: 660 / 13 };
const NZN_BLOCK_CFG = {
  groupSize: 4,
  groupVariation: 0.65,
  blockSpeed: 1.35,
  speedVariation: 0.55,
  blockInterval: 140,
  fillRatio: 0.32,
  mode: 'mixed',
  rhythm: 0.35,
  easing: 'smooth',
  connected: true,
  headSize: 1,
  sameColorChance: 12,
  sameColorPercent: 80,
};

const graphemeSegmenter = typeof Intl !== 'undefined' && Intl.Segmenter
  ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  : null;

function splitGraphemes(text) {
  const s = String(text ?? '');
  if (!s) return [];
  return graphemeSegmenter ? [...graphemeSegmenter.segment(s)].map((x) => x.segment) : [...s];
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 1831565813) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildBlockRuns(len, seed, phase = 'enter', passMs = 460) {
  const rng = mulberry32(seed + (phase === 'enter' ? 401 : 809));
  const blocks = [];
  let born = 0;
  while (born < passMs * 0.72) {
    const id = blocks.length;
    const width = Math.min(len, Math.max(1, Math.round(NZN_BLOCK_CFG.groupSize * (1 + (rng() * 2 - 1) * NZN_BLOCK_CFG.groupVariation))));
    const speed = NZN_BLOCK_CFG.blockSpeed * (1 + (rng() * 2 - 1) * NZN_BLOCK_CFG.speedVariation);
    const kind = rng() < NZN_BLOCK_CFG.fillRatio ? 'fill' : 'outline';
    const dur = Math.max(120, (passMs * (len + width)) / Math.max(1, len) / speed);
    blocks.push({ id, born, width, kind, dur });
    born += NZN_BLOCK_CFG.blockInterval * 0.65 * (1 + (rng() * 2 - 1) * NZN_BLOCK_CFG.rhythm);
  }
  return blocks;
}

function wrapElementChars(el) {
  const raw = el.dataset.nznOrigText ?? el.textContent;
  el.dataset.nznOrigText = raw;
  el.setAttribute('aria-label', raw);
  const chars = splitGraphemes(raw);
  const frag = document.createDocumentFragment();
  const spans = chars.map((ch) => {
    const sp = document.createElement('span');
    sp.className = 'nzn-tb-char';
    sp.setAttribute('aria-hidden', 'true');
    if (ch === ' ') {
      sp.textContent = '\u00A0';
      sp.style.minWidth = '0.26em';
    } else {
      sp.textContent = ch;
    }
    frag.appendChild(sp);
    return sp;
  });
  el.textContent = '';
  el.appendChild(frag);
  return { raw, spans };
}

function restoreElementText(el, raw) {
  el.textContent = raw;
  el.removeAttribute('aria-label');
}

const activeTextAnims = new WeakMap();
const activeTextTimers = new WeakMap();

export function playTextBlockEnter(el, opts = {}) {
  if (!el) return;
  const text = opts.text ?? el.dataset.nznOrigText ?? el.textContent ?? '';
  if (prefersReducedMotion()) {
    el.dataset.nznOrigText = text;
    el.textContent = text;
    return;
  }

  const prev = activeTextAnims.get(el);
  if (prev) {
    cancelAnimationFrame(prev);
    activeTextAnims.delete(el);
  }
  const prevTimer = activeTextTimers.get(el);
  if (prevTimer) {
    clearTimeout(prevTimer);
    activeTextTimers.delete(el);
  }

  el.dataset.nznOrigText = text;
  const { raw, spans } = wrapElementChars(el);
  const len = spans.length;
  if (!len) return;

  const seed = opts.seed ?? (1 + Math.floor(Math.random() * 99999));
  const enterMs = Math.min(opts.maxEnterMs ?? 480, Math.max(180, len * (NZN_ENTER.enterMsPerChar * 0.42)));
  const holdMs = opts.holdMs ?? NZN_ENTER.hold * 0.45;
  const clearMs = Math.min(340, Math.max(160, len * (NZN_ENTER.clearMsPerChar * 0.35)));
  const totalMs = enterMs + holdMs + clearMs;
  const blocks = buildBlockRuns(len, seed, 'enter', enterMs + clearMs * 0.5);
  const t0 = performance.now();

  const finish = () => {
    const raf = activeTextAnims.get(el);
    if (raf) cancelAnimationFrame(raf);
    activeTextAnims.delete(el);
    const tm = activeTextTimers.get(el);
    if (tm) clearTimeout(tm);
    activeTextTimers.delete(el);
    restoreElementText(el, raw);
  };
  activeTextTimers.set(el, setTimeout(finish, totalMs + 120));

  const step = (now) => {
    const elapsed = now - t0;
    if (elapsed >= totalMs) {
      finish();
      return;
    }

    const enterP = clamp01(elapsed / enterMs);
    const smoothEnter = enterP * enterP * (3 - 2 * enterP);
    const headCount = Math.ceil(smoothEnter * len);
    const clearP = elapsed > enterMs + holdMs ? clamp01((elapsed - enterMs - holdMs) / clearMs) : 0;
    const clearCount = Math.floor((1 - (1 - clearP) ** 3) * len);

    for (let i = 0; i < len; i++) {
      let state = 'hidden';
      if (i < clearCount) {
        state = 'on';
      } else if (i < headCount) {
        state = 'outline';
      }
      spans[i].dataset.tb = state;
    }

    for (const blk of blocks) {
      if (elapsed < blk.born || elapsed >= blk.born + blk.dur) continue;
      const p = clamp01((elapsed - blk.born) / blk.dur);
      const sp = p * p * (3 - 2 * p);
      const head = Math.floor(sp * (len + blk.width));
      const start = Math.max(0, head - blk.width);
      const end = Math.min(len, head);
      for (let i = start; i < end; i++) {
        if (i >= clearCount || p < 0.72) {
          spans[i].dataset.tb = blk.kind;
        }
      }
    }

    activeTextAnims.set(el, requestAnimationFrame(step));
  };

  activeTextAnims.set(el, requestAnimationFrame(step));
}

export function attachHoverTextBlock(triggerEl) {
  if (!triggerEl) return;
  const target = triggerEl.querySelector('[data-nzn-label]');
  if (!target) return;
  let running = false;

  triggerEl.addEventListener('pointerenter', () => {
    if (running || prefersReducedMotion()) return;
    running = true;
    const { raw, spans } = wrapElementChars(target);
    const len = spans.length;
    if (!len) { running = false; return; }

    const passMs = Math.max(240, Math.min(400, len * (NZN_REPLACE.coverMsPerChar + NZN_REPLACE.uncoverMsPerChar) * 0.35));
    const seed = 1 + Math.floor(Math.random() * 99999);
    const rng = mulberry32(seed);
    const t0 = performance.now();

    const frame = (now) => {
      const elapsed = now - t0;
      const p = clamp01(elapsed / passMs);
      if (p >= 1) {
        restoreElementText(target, raw);
        running = false;
        return;
      }
      const wave = Math.floor(p * (len + 4));
      for (let i = 0; i < len; i++) {
        if (i >= wave - 3 && i < wave) {
          spans[i].dataset.tb = ((i + Math.floor(rng() * 10)) % 3 === 0) ? 'fill' : 'outline';
        } else {
          spans[i].dataset.tb = 'on';
        }
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}

// ---------- 3. 120-Band Vortex Ribbon Engine (exact config.BueEbtHV.js params) ----------
export const VORTEX_CFG = {
  width: 1.15,
  bandLength: 0.54,
  lengthRandom: 1.0,
  bandCount: 120,
  flowSpeed: 0.02,
  inflowAccel: 3.0,
  precessSpeed: 1.0,
  lineWidth: 0.5,
  enter: 1.8,
  swapDelay: 0.25,
  exitOffset: -0.3,
  exit: 1.5,
};

function createBandSeeds(count, seed = 2026) {
  const rng = mulberry32(seed);
  const bands = [];
  for (let i = 0; i < count; i++) {
    bands.push({
      angle: (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.08,
      radiusBias: 0.22 + rng() * 0.92,
      lenScale: 0.45 + rng() * VORTEX_CFG.lengthRandom * 0.65,
      phase: rng(),
      speedMul: 0.65 + rng() * 0.85,
      thickness: VORTEX_CFG.lineWidth + (i % 7 === 0 ? 0.65 : 0.0),
      isAccent: i % 29 === 0,
    });
  }
  return bands;
}

function resizeCanvas(canvas) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

function drawVortexBands(ctx, w, h, bands, timeSec, theme, opts = {}) {
  ctx.clearRect(0, 0, w, h);
  const cx = w * (opts.cx ?? 0.72);
  const cy = h * (opts.cy ?? 0.42);
  const maxR = Math.hypot(w, h) * 0.76 * (opts.scale ?? 1.0);
  const isLight = theme === 'light';
  const strokeBase = isLight ? 'rgba(0, 0, 0, 0.14)' : 'rgba(209, 209, 209, 0.13)';
  const accentStroke = isLight ? 'rgba(255, 60, 100, 0.28)' : 'rgba(255, 60, 100, 0.26)';
  const alphaMul = opts.alpha ?? 1.0;

  ctx.save();
  ctx.globalAlpha = alphaMul;
  const twist = (opts.twist ?? 1.15);

  for (let i = 0; i < bands.length; i++) {
    const b = bands[i];
    const progress = (b.phase + timeSec * VORTEX_CFG.flowSpeed * b.speedMul * (opts.flowMul ?? 1)) % 1;
    const eased = progress ** 1.2;
    const r0 = Math.max(18, maxR * b.radiusBias * (0.14 + eased * 0.85));
    const arcSpan = Math.PI * VORTEX_CFG.bandLength * b.lenScale * (opts.arcMul ?? 1);
    const rot = b.angle + timeSec * 0.04 * VORTEX_CFG.precessSpeed + eased * twist * (opts.dir ?? -1);

    const aStart = rot;
    const aEnd = rot + arcSpan * 0.55;
    const aMid = (aStart + aEnd) / 2;
    const rEnd = r0 * (1.06 + VORTEX_CFG.width * 0.04);

    ctx.beginPath();
    ctx.strokeStyle = b.isAccent ? accentStroke : strokeBase;
    ctx.lineWidth = b.thickness * (opts.lineMul ?? 1);
    ctx.moveTo(cx + Math.cos(aStart) * r0, cy + Math.sin(aStart) * r0);
    ctx.quadraticCurveTo(
      cx + Math.cos(aMid) * ((r0 + rEnd) * 0.56),
      cy + Math.sin(aMid) * ((r0 + rEnd) * 0.56),
      cx + Math.cos(aEnd) * rEnd,
      cy + Math.sin(aEnd) * rEnd
    );
    ctx.stroke();
  }
  ctx.restore();
}

export function createVortexBackground(canvasEl) {
  if (!canvasEl) return { setTheme() {}, destroy() {} };
  const bands = createBandSeeds(VORTEX_CFG.bandCount, 1226);
  let theme = document.documentElement.dataset.theme || 'dark';
  let { ctx, w, h } = resizeCanvas(canvasEl);
  let rafId = 0;

  const renderOnce = (tSec) => {
    drawVortexBands(ctx, w, h, bands, tSec, theme, { alpha: 1.0, cx: 0.78, cy: 0.36 });
  };

  const onResize = () => {
    ({ ctx, w, h } = resizeCanvas(canvasEl));
    if (prefersReducedMotion()) renderOnce(2.5);
  };
  window.addEventListener('resize', onResize, { passive: true });

  if (prefersReducedMotion()) {
    renderOnce(2.5);
    return {
      setTheme(next) { theme = next; renderOnce(2.5); },
      destroy() { window.removeEventListener('resize', onResize); },
    };
  }

  const start = performance.now();
  const loop = (now) => {
    if (!document.hidden) {
      renderOnce((now - start) * 0.001);
      rafId = requestAnimationFrame(loop);
    }
  };
  const onVis = () => {
    if (!document.hidden) rafId = requestAnimationFrame(loop);
  };
  document.addEventListener('visibilitychange', onVis);
  rafId = requestAnimationFrame(loop);

  return {
    setTheme(next) { theme = next; },
    destroy() {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
    },
  };
}

export function createVortexTransition(canvasEl) {
  if (!canvasEl) return { trigger() {} };
  const bands = createBandSeeds(VORTEX_CFG.bandCount, 9091);
  let rafId = 0;

  return {
    trigger(durationMs = 460) {
      if (prefersReducedMotion()) return;
      cancelAnimationFrame(rafId);
      const { ctx, w, h } = resizeCanvas(canvasEl);
      canvasEl.style.display = 'block';
      const theme = document.documentElement.dataset.theme || 'dark';
      const t0 = performance.now();

      const step = (now) => {
        const p = clamp01((now - t0) / durationMs);
        if (p >= 1) {
          ctx.clearRect(0, 0, w, h);
          canvasEl.style.display = 'none';
          return;
        }
        const e = easeInOutQuint(p);
        const env = Math.sin(p * Math.PI);
        drawVortexBands(ctx, w, h, bands, e * 4.2, theme, {
          alpha: env * 0.85,
          cx: 0.5,
          cy: 0.5,
          scale: 0.88 + e * 0.42,
          flowMul: VORTEX_CFG.inflowAccel,
          arcMul: 0.9 + env * 0.5,
          lineMul: 1.45,
          twist: 1.5,
        });
        rafId = requestAnimationFrame(step);
      };
      rafId = requestAnimationFrame(step);
    },
  };
}

// ---------- 4. Staggered Modular Card Reveals ----------
export function observeCardReveals(containerEl, selector = '.news-card') {
  if (!containerEl) return;
  const items = [...containerEl.querySelectorAll(selector)];
  if (!items.length) return;
  if (prefersReducedMotion() || !('IntersectionObserver' in window)) {
    items.forEach((el) => el.classList.add('is-revealed'));
    return;
  }

  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-revealed');
        io.unobserve(entry.target);
      }
    });
  }, { rootMargin: '0px 0px 40px 0px', threshold: 0.04 });

  items.forEach((el, idx) => {
    el.style.setProperty('--nzn-delay', `${Math.min(220, (idx % 6) * 35)}ms`);
    io.observe(el);
  });
}
