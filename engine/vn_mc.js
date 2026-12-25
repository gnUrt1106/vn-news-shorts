// vn_mc.js — Vietnamese "nam lất cất" 3D MC stage + episode renderer.
// Features:
//   - Dynamic 512x512 CanvasTexture viseme lip-sync (closed M/B/P, AA, OO, EE) + natural blinks + head nod
//   - Unobstructed split-card 3D news board (bright top 2:1 illustration, solid bottom Vietnamese ticker)
//   - Animated screen-space Intro (2.2s) & Outro (2.8s) bumpers + subtle top progress/brand badge
// Supports:
//   mc.html?mode=viewer                         -> interactive orbit view + topic outfit switcher + mood tester
//   mc.html?episode=2026-12-26&w=1080&h=1920    -> deterministic headless episode render for render.cjs / Colab
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { makeStickRig } from './stickrig.js';
import { makePost } from './post.js';
import { buildDieuCay, buildTraDa } from './props/dieu_cay.js';

const Q = new URLSearchParams(location.search);
const W = +(Q.get('w') || 1080);
const H = +(Q.get('h') || 1920);
const MODE = Q.get('mode') || (Q.has('episode') ? 'episode' : 'viewer');
const V = (x, y, z) => new THREE.Vector3(x, y, z);

const IK = '#2a1612';
const LW = 16;
const EX = 128;
const FONT_UI = '"VNDisplay", "Be Vietnam Pro", system-ui, sans-serif';
const MOODS = ['deadpan', 'smug', 'talk', 'grin', 'shock', 'sigh', 'suspicious'];

// ---------- Helpers ----------
function roundRect(g, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + rr, y);
  g.arcTo(x + w, y, x + w, y + h, rr);
  g.arcTo(x + w, y + h, x, y + h, rr);
  g.arcTo(x, y + h, x, y, rr);
  g.arcTo(x, y, x + w, y, rr);
  g.closePath();
}

function wrapText(g, text, maxW, maxLines = 2) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (g.measureText(test).width > maxW && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, maxLines);
}

function fitFontText(g, text, maxW, startPx, minPx, weight = 800) {
  let px = startPx;
  g.font = `${weight} ${px}px ${FONT_UI}`;
  while (g.measureText(text).width > maxW && px > minPx) {
    px -= 2;
    g.font = `${weight} ${px}px ${FONT_UI}`;
  }
  return px;
}

// ---------- Expressive "nam lất cất" upper face + viseme mouths ----------
const lidEyes = (g, yOff = 0) => {
  for (const sd of [-1, 1]) {
    g.save();
    g.beginPath();
    g.rect(sd * EX - 62, -80 + yOff, 124, 124);
    g.clip();
    g.fillStyle = IK;
    g.beginPath();
    g.ellipse(sd * EX + 4, -68 + yOff, 26, 31, 0, 0, 7);
    g.fill();
    g.restore();
    g.strokeStyle = IK;
    g.lineWidth = 14;
    g.beginPath();
    g.moveTo(sd * EX - 40, -76 + yOff);
    g.quadraticCurveTo(sd * EX, -85 + yOff, sd * EX + 42, -74 + yOff);
    g.stroke();
  }
};

const blinkEyes = (g, yOff = -44) => {
  g.strokeStyle = IK;
  g.lineWidth = 18;
  for (const sd of [-1, 1]) {
    g.beginPath();
    g.moveTo(sd * EX - 44, yOff);
    g.quadraticCurveTo(sd * EX, yOff + 18, sd * EX + 44, yOff);
    g.stroke();
  }
};

const ringEyes = (g, pr = 19) => {
  for (const sd of [-1, 1]) {
    g.fillStyle = '#ffffff';
    g.strokeStyle = IK;
    g.lineWidth = 16;
    g.beginPath();
    g.ellipse(sd * EX, -36, 56, 68, 0, 0, 7);
    g.fill();
    g.stroke();
    g.fillStyle = IK;
    g.beginPath();
    g.arc(sd * EX, -30, pr, 0, 7);
    g.fill();
  }
};

const brows = (g, slope = 0, y = -132, w = 44) => {
  g.strokeStyle = IK;
  g.lineWidth = 16;
  for (const sd of [-1, 1]) {
    g.beginPath();
    g.moveTo(sd * EX - w, y - sd * slope * 28);
    g.lineTo(sd * EX + w, y + sd * slope * 28);
    g.stroke();
  }
};

const sweat = (g) => {
  g.fillStyle = '#6cc3ff';
  g.strokeStyle = IK;
  g.lineWidth = 10;
  g.beginPath();
  g.moveTo(318, -210);
  g.quadraticCurveTo(364, -110, 318, -90);
  g.quadraticCurveTo(272, -110, 318, -210);
  g.fill();
  g.stroke();
};

function drawUpperFace(g, mood, blink = false) {
  switch (mood) {
    case 'smug':
      if (blink) blinkEyes(g, -48);
      else lidEyes(g);
      brows(g, -0.22, -118);
      break;
    case 'talk':
      if (blink) blinkEyes(g, -48);
      else lidEyes(g);
      brows(g, 0.08, -124);
      break;
    case 'grin':
      g.strokeStyle = IK;
      g.lineWidth = 22;
      for (const sd of [-1, 1]) {
        g.beginPath();
        g.moveTo(sd * EX - 44, -22);
        g.quadraticCurveTo(sd * EX, -78, sd * EX + 44, -22);
        g.stroke();
      }
      brows(g, -0.15, -126);
      break;
    case 'shock':
      if (blink) blinkEyes(g, -36);
      else ringEyes(g, 16);
      brows(g, -0.55, -148, 38);
      sweat(g);
      break;
    case 'sigh':
      g.strokeStyle = IK;
      g.lineWidth = 20;
      for (const sd of [-1, 1]) {
        g.beginPath();
        g.moveTo(sd * EX - 46, -42);
        g.lineTo(sd * EX + 46, -34);
        g.stroke();
      }
      brows(g, -0.35, -110);
      sweat(g);
      break;
    case 'suspicious':
      if (blink) blinkEyes(g, -42);
      else lidEyes(g, 6);
      g.strokeStyle = IK;
      g.lineWidth = 16;
      g.beginPath();
      g.moveTo(-EX - 44, -108);
      g.lineTo(-EX + 44, -128);
      g.stroke();
      g.beginPath();
      g.moveTo(EX - 44, -145);
      g.lineTo(EX + 44, -120);
      g.stroke();
      break;
    case 'deadpan':
    default:
      if (blink) blinkEyes(g, -48);
      else lidEyes(g);
      break;
  }
}

function drawRestingMouth(g, mood) {
  g.strokeStyle = IK;
  switch (mood) {
    case 'smug':
      g.lineWidth = LW;
      g.beginPath();
      g.moveTo(-55, 195);
      g.quadraticCurveTo(18, 228, 78, 162);
      g.stroke();
      break;
    case 'talk':
      g.lineWidth = LW;
      g.beginPath();
      g.moveTo(-46, 186);
      g.quadraticCurveTo(0, 204, 46, 186);
      g.stroke();
      break;
    case 'grin':
      g.lineWidth = 18;
      g.beginPath();
      g.moveTo(-78, 152);
      g.quadraticCurveTo(0, 240, 78, 152);
      g.stroke();
      break;
    case 'shock':
      g.fillStyle = '#5a1e22';
      g.lineWidth = 14;
      g.beginPath();
      g.ellipse(0, 194, 18, 20, 0, 0, 7);
      g.fill();
      g.stroke();
      break;
    case 'sigh':
      g.lineWidth = LW;
      g.beginPath();
      g.moveTo(-58, 198);
      g.quadraticCurveTo(-22, 174, 0, 198);
      g.quadraticCurveTo(22, 220, 58, 192);
      g.stroke();
      break;
    case 'suspicious':
      g.lineWidth = 16;
      g.beginPath();
      g.moveTo(-40, 192);
      g.lineTo(44, 184);
      g.stroke();
      break;
    case 'deadpan':
    default:
      g.lineWidth = LW;
      g.beginPath();
      g.moveTo(-42, 185);
      g.quadraticCurveTo(0, 165, 42, 190);
      g.stroke();
      break;
  }
}

function drawSpeakingMouth(g, amp, viseme) {
  const y = 188;
  // 0: bilabial closure (M / B / P)
  if (viseme === 0) {
    g.strokeStyle = IK;
    g.lineWidth = 16;
    g.beginPath();
    g.moveTo(-38, y);
    g.lineTo(38, y);
    g.stroke();
    return;
  }

  let rw = 34 + 34 * amp;
  let rh = 22 + 50 * amp;
  if (viseme === 2) {
    // OO / U round mouth
    rw = 20 + 24 * amp;
    rh = 24 + 42 * amp;
  } else if (viseme === 3) {
    // EE / I wide flat mouth
    rw = 42 + 36 * amp;
    rh = 12 + 24 * amp;
  }

  g.save();
  g.beginPath();
  g.ellipse(0, y, rw, rh, 0, 0, 7);
  g.fillStyle = '#5a1e22';
  g.fill();
  g.clip();

  if (viseme === 1) {
    // AA: upper teeth strip + warm pink tongue arc
    if (amp > 0.28) {
      g.fillStyle = '#fffaf0';
      roundRect(g, -rw * 0.72, y - rh - 4, rw * 1.44, Math.max(12, rh * 0.42), 8);
      g.fill();
    }
    if (amp > 0.35) {
      g.fillStyle = '#d9626b';
      g.beginPath();
      g.ellipse(0, y + rh * 0.76, rw * 0.72, rh * 0.56, 0, 0, 7);
      g.fill();
    }
  } else if (viseme === 3) {
    // EE: crisp upper teeth bar across wide smile opening
    g.fillStyle = '#fffaf0';
    g.fillRect(-rw, y - rh, rw * 2, rh * 0.92);
  }
  g.restore();

  g.strokeStyle = IK;
  g.lineWidth = 14;
  g.beginPath();
  g.ellipse(0, y, rw, rh, 0, 0, 7);
  g.stroke();
}

// ---------- Split-card unobstructed 3D news board ----------
function makeNewsBoardTexture(headline, bullets = [], badge = 'BẢN TIN SÁNG', accent = '#ffd400', artImg = null, artCredit = '') {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 640;
  const g = c.getContext('2d');

  // Solid dark slate background
  g.fillStyle = '#121620';
  g.fillRect(0, 0, c.width, c.height);

  if (artImg) {
    // Top unobstructed panoramic art window (100% bright, zero dark scrim!)
    const wx = 24, wy = 24, ww = 976, wh = 374;
    g.save();
    g.beginPath();
    g.rect(wx, wy, ww, wh);
    g.clip();
    const scale = Math.max(ww / artImg.width, wh / artImg.height);
    const dw = artImg.width * scale;
    const dh = artImg.height * scale;
    g.drawImage(artImg, wx + (ww - dw) / 2, wy + (wh - dh) / 2, dw, dh);
    g.restore();

    // Crisp accent divider line between image and text bar
    g.fillStyle = accent;
    g.fillRect(24, 398, 976, 5);

    // Compact floating top-left badge pill with soft shadow
    g.save();
    g.font = `800 28px ${FONT_UI}`;
    const bW = Math.min(720, Math.max(220, g.measureText(badge).width + 44));
    g.shadowColor = 'rgba(0,0,0,0.45)';
    g.shadowBlur = 12;
    g.shadowOffsetY = 4;
    g.fillStyle = accent;
    roundRect(g, 40, 38, bW, 48, 24);
    g.fill();
    g.restore();
    g.fillStyle = '#14151a';
    g.font = `800 28px ${FONT_UI}`;
    g.fillText(badge, 62, 72);

    // Discreet bottom-right photo credit pill (e.g. "Ảnh: VnExpress" / "Ảnh minh họa")
    if (artCredit) {
      g.save();
      g.font = `700 20px ${FONT_UI}`;
      const creditW = Math.min(420, g.measureText(artCredit).width + 28);
      const cx = 1000 - creditW - 14;
      const cy = 354;
      g.fillStyle = 'rgba(14, 17, 24, 0.72)';
      roundRect(g, cx, cy, creditW, 34, 17);
      g.fill();
      g.fillStyle = '#ffffff';
      g.textAlign = 'left';
      g.fillText(artCredit, cx + 14, cy + 24);
      g.restore();
    }

    // Bottom clean solid dark info panel
    g.fillStyle = '#121620';
    g.fillRect(24, 403, 976, 213);

    // 1-line bold headline (auto-shrinks down to 32px so it never clips)
    g.fillStyle = '#ffffff';
    fitFontText(g, headline, 930, 44, 32, 800);
    g.fillText(headline, 48, 462);

    // Up to 2 crisp bullets
    bullets.slice(0, 2).forEach((b, i) => {
      const txt = `• ${b}`;
      g.fillStyle = i === 0 ? accent : '#f0f4fc';
      fitFontText(g, txt, 920, 32, 24, 800);
      g.fillText(txt, 52, 524 + i * 50);
    });
  } else {
    // Clean typographic fallback card (no art image)
    g.fillStyle = accent;
    g.font = `800 34px ${FONT_UI}`;
    const badgeW = Math.max(280, g.measureText(badge).width + 54);
    roundRect(g, 52, 48, Math.min(badgeW, 880), 62, 31);
    g.fill();
    g.fillStyle = '#14151a';
    g.fillText(badge, 78, 91);

    g.fillStyle = '#ffffff';
    g.font = `800 54px ${FONT_UI}`;
    const lines = wrapText(g, headline, 900, 2);
    let y = 220;
    for (const ln of lines) {
      g.fillText(ln, 56, y);
      y += 66;
    }

    y += 28;
    bullets.slice(0, 3).forEach((b, i) => {
      const txt = `• ${b}`;
      g.fillStyle = i === 0 ? accent : '#eef2fa';
      fitFontText(g, txt, 900, 38, 26, 800);
      g.fillText(txt, 60, y + i * 58);
    });
  }

  // Outer accent border frame
  g.strokeStyle = accent;
  g.lineWidth = 12;
  g.strokeRect(14, 14, c.width - 28, c.height - 28);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// ---------- Screen-space animated Intro / Outro bumper overlay ----------
function drawOverlayHUD(ctx, W, H, t, totalDur, sc, u, epData, mcCfg) {
  const showTitle = epData?.show_title || mcCfg.showTitle || 'TRÀ ĐÁ KINH TẾ';
  const disclaimer = epData?.disclaimer || mcCfg.disclaimer || 'Thông tin tham khảo • Không phải lời khuyên đầu tư';
  const accent = sc.accent || '#ffd400';

  if (sc.type === 'intro') {
    const enter = Math.min(1, u / 0.22);
    const exit = u > 0.78 ? (u - 0.78) / 0.22 : 0;
    const easeOut = 1 - Math.pow(1 - enter, 3);
    const alpha = Math.max(0, easeOut * (1 - exit * exit));
    const yOff = (1 - easeOut) * 60 - exit * exit * 140;

    ctx.save();
    ctx.globalAlpha = alpha;
    // Slight warm dark vignette behind card
    ctx.fillStyle = 'rgba(10, 12, 18, 0.34)';
    ctx.fillRect(0, 0, W, H);

    const cx = 70, cy = 540 + yOff, cw = 940, ch = 640;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 12;
    ctx.fillStyle = 'rgba(18, 20, 28, 0.88)';
    roundRect(ctx, cx, cy, cw, ch, 36);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    roundRect(ctx, cx, cy, cw, ch, 36);
    ctx.stroke();

    // Top yellow pill badge
    const badgeTxt = sc.badge || 'BẢN TIN VIỆT NAM';
    ctx.font = `800 34px ${FONT_UI}`;
    const bw = Math.min(cw - 80, Math.max(360, ctx.measureText(badgeTxt).width + 64));
    ctx.fillStyle = accent;
    roundRect(ctx, (W - bw) / 2, cy + 56, bw, 66, 33);
    ctx.fill();
    ctx.fillStyle = '#14151a';
    ctx.textAlign = 'center';
    ctx.fillText(badgeTxt, W / 2, cy + 101);

    // Big channel brand title
    ctx.save();
    ctx.shadowColor = 'rgba(255, 212, 0, 0.38)';
    ctx.shadowBlur = 22;
    ctx.fillStyle = '#ffffff';
    fitFontText(ctx, showTitle, cw - 80, 84, 52, 800);
    ctx.fillText(showTitle, W / 2, cy + 235);
    ctx.restore();

    // Animated expanding gold underline bar
    const barW = 560 * Math.min(1, u / 0.45);
    ctx.fillStyle = accent;
    roundRect(ctx, (W - barW) / 2, cy + 266, barW, 10, 5);
    ctx.fill();

    // Subtitle headline (wrapped max 2 lines)
    ctx.fillStyle = accent;
    ctx.font = `800 42px ${FONT_UI}`;
    const subLines = wrapText(ctx, sc.headline || '', cw - 96, 2);
    subLines.forEach((ln, idx) => {
      ctx.fillText(ln, W / 2, cy + 350 + idx * 54);
    });

    // Topic pills row
    const pills = (sc.bullets || []).slice(0, 3);
    if (pills.length) {
      ctx.font = `800 30px ${FONT_UI}`;
      const gap = 18;
      const widths = pills.map((p) => ctx.measureText(p).width + 44);
      const totalRowW = widths.reduce((a, b) => a + b, 0) + gap * (pills.length - 1);
      const py = cy + 510;
      if (totalRowW <= cw - 60) {
        let px = (W - totalRowW) / 2;
        pills.forEach((p, idx) => {
          ctx.fillStyle = '#252a38';
          roundRect(ctx, px, py, widths[idx], 60, 30);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255, 212, 0, 0.45)';
          ctx.lineWidth = 2;
          roundRect(ctx, px, py, widths[idx], 60, 30);
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.fillText(p, px + widths[idx] / 2, py + 41);
          px += widths[idx] + gap;
        });
      } else {
        pills.forEach((p, idx) => {
          const pw = Math.min(cw - 120, widths[idx]);
          ctx.fillStyle = '#252a38';
          roundRect(ctx, (W - pw) / 2, py - 50 + idx * 62, pw, 52, 26);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.fillText(p, W / 2, py - 14 + idx * 62);
        });
      }
    }

    ctx.restore();
    return;
  }

  if (sc.type === 'outro_card') {
    const enter = Math.min(1, u / 0.25);
    const easeOut = 1 - Math.pow(1 - enter, 3);
    const yOff = (1 - easeOut) * 90;

    ctx.save();
    ctx.globalAlpha = easeOut;
    ctx.fillStyle = 'rgba(10, 12, 18, 0.42)';
    ctx.fillRect(0, 0, W, H);

    const cx = 70, cy = 500 + yOff, cw = 940, ch = 760;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.58)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 12;
    ctx.fillStyle = 'rgba(18, 20, 28, 0.90)';
    roundRect(ctx, cx, cy, cw, ch, 36);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    roundRect(ctx, cx, cy, cw, ch, 36);
    ctx.stroke();

    ctx.textAlign = 'center';
    // Brand header
    ctx.fillStyle = accent;
    ctx.font = `800 44px ${FONT_UI}`;
    ctx.fillText(showTitle, W / 2, cy + 96);

    ctx.fillStyle = 'rgba(255, 212, 0, 0.65)';
    ctx.fillRect(W / 2 - 140, cy + 124, 280, 4);

    // Big question CTA
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 56px ${FONT_UI}`;
    const qLines = wrapText(ctx, sc.headline || 'BẠN NGHĨ SAO?', cw - 96, 2);
    qLines.forEach((ln, idx) => {
      ctx.fillText(ln, W / 2, cy + 230 + idx * 72);
    });

    // Two bright CTA pills
    const ctas = (sc.bullets && sc.bullets.length ? sc.bullets : [
      'Bình luận ý kiến bên dưới',
      'Follow nghe tin VN mỗi sáng',
    ]).slice(0, 2);
    ctas.forEach((txt, idx) => {
      const py = cy + 410 + idx * 108;
      const pw = cw - 110;
      ctx.fillStyle = idx === 0 ? accent : '#252a38';
      roundRect(ctx, (W - pw) / 2, py, pw, 84, 42);
      ctx.fill();
      if (idx !== 0) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.lineWidth = 3;
        roundRect(ctx, (W - pw) / 2, py, pw, 84, 42);
        ctx.stroke();
      }
      ctx.fillStyle = idx === 0 ? '#14151a' : '#ffffff';
      fitFontText(ctx, txt, pw - 54, 34, 26, 800);
      ctx.fillText(txt, W / 2, py + 54);
    });

    // Bottom legal disclaimer
    ctx.fillStyle = '#b8c0d4';
    fitFontText(ctx, disclaimer, cw - 80, 24, 18, 700);
    ctx.fillText(disclaimer, W / 2, cy + ch - 44);

    ctx.restore();
    return;
  }

  // Normal news scenes: thin golden top progress bar + compact top-left channel tag
  ctx.save();
  const prog = totalDur > 0 ? Math.min(1, Math.max(0, t / totalDur)) : 0;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fillRect(0, 0, W, 8);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, W * prog, 8);

  ctx.font = `800 24px ${FONT_UI}`;
  const tagW = Math.min(480, ctx.measureText(showTitle).width + 62);
  ctx.fillStyle = 'rgba(18, 20, 28, 0.68)';
  roundRect(ctx, 34, 34, tagW, 48, 24);
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(60, 58, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.fillText(showTitle, 78, 67);
  ctx.restore();
}

// ---------- 3D Set ----------
function buildVNSet(scene) {
  const G = new THREE.Group();
  scene.add(G);

  const fc = document.createElement('canvas');
  fc.width = fc.height = 256;
  const fg = fc.getContext('2d');
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      fg.fillStyle = (x + y) % 2 === 0 ? '#c8a982' : '#b8946d';
      fg.fillRect(x * 64, y * 64, 64, 64);
      fg.strokeStyle = 'rgba(75,50,25,0.22)';
      fg.lineWidth = 2;
      fg.strokeRect(x * 64, y * 64, 64, 64);
    }
  }
  const fTex = new THREE.CanvasTexture(fc);
  fTex.wrapS = fTex.wrapT = THREE.RepeatWrapping;
  fTex.repeat.set(6, 5);
  fTex.colorSpace = THREE.SRGBColorSpace;

  const box = (w, h, d, mat, x, y, z, cast = false) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = true;
    G.add(m);
    return m;
  };
  const std = (color, rough = 0.78) => new THREE.MeshStandardMaterial({ color, roughness: rough });

  // Room shell
  box(14, 0.1, 14, new THREE.MeshStandardMaterial({ map: fTex, roughness: 0.55 }), 0, -0.05, 0);
  // Warm Hanoi-yellow back wall + muted teal wainscot
  box(14, 3.3, 0.2, std('#e3b85e', 0.85), 0, 2.55, -3.2);
  box(14, 1.0, 0.24, std('#3f6c64', 0.8), 0, 0.5, -3.18);
  box(0.2, 4.4, 14, std('#d8aa54', 0.85), -6.5, 2.2, 0);
  box(0.2, 4.4, 14, std('#d8aa54', 0.85), 6.5, 2.2, 0);
  box(14, 0.1, 14, std('#f7f0e2', 0.9), 0, 4.35, 0);

  // Wooden window frame on left wall showing warm sky glow
  const sky = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 2.0),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.05, 0.86, 0.62) })
  );
  sky.position.set(-2.85, 2.2, -3.05);
  G.add(sky);
  box(2.75, 0.12, 0.16, std('#5c3d24'), -2.85, 3.22, -3.04);
  box(2.75, 0.12, 0.16, std('#5c3d24'), -2.85, 1.18, -3.04);
  box(0.12, 2.1, 0.16, std('#5c3d24'), -4.18, 2.2, -3.04);
  box(0.12, 2.1, 0.16, std('#5c3d24'), -1.52, 2.2, -3.04);
  box(0.08, 2.0, 0.12, std('#5c3d24'), -2.85, 2.2, -3.03);

  // Side sidewalk low stool / table ("bàn trà đá") with iced tea
  const tableTop = box(0.62, 0.05, 0.48, std('#7a5330', 0.65), -0.58, 0.56, -0.05, true);
  for (const [lx, lz] of [[-0.25, -0.18], [0.25, -0.18], [-0.25, 0.18], [0.25, 0.18]]) {
    box(0.05, 0.56, 0.05, std('#5a3b20', 0.72), -0.58 + lx, 0.28, -0.05 + lz, true);
  }
  const tea = buildTraDa();
  tea.position.set(-0.54, 0.585, -0.02);
  G.add(tea);

  // In-world news board centered ABOVE the MC's head for clean 9:16 framing
  const boardMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.12, 1.32),
    new THREE.MeshBasicMaterial({ map: makeNewsBoardTexture('Đang tải bản tin...') })
  );
  boardMesh.position.set(0.0, 2.48, -1.78);
  boardMesh.rotation.y = 0;
  G.add(boardMesh);
  const frame = box(2.24, 1.44, 0.06, std('#2a1612', 0.6), 0.0, 2.48, -1.82, true);
  frame.rotation.y = 0;

  // Standing lamp prop behind left for warm depth
  const pole = box(0.04, 1.8, 0.04, std('#3a2a1e', 0.6), -1.75, 0.9, -1.8, true);
  const shade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.28, 0.26, 20),
    new THREE.MeshStandardMaterial({ color: '#f2c86b', emissive: '#e09d38', emissiveIntensity: 0.45 })
  );
  shade.position.set(-1.75, 1.85, -1.8);
  G.add(shade);
  void tableTop; void pole;

  return { group: G, boardMesh };
}

(async () => {
  // Ensure Vietnamese display font is loaded before rendering any CanvasTexture / HUD
  try {
    await document.fonts.load(`800 48px "VNDisplay"`);
    await document.fonts.ready;
  } catch {}

  const mcCfg = await (await fetch('../config/mc.json')).json();
  let epData = null;
  if (Q.has('episode')) {
    epData = await (await fetch(`../content/${Q.get('episode')}.json`)).json();
  }

  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H);
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMappingExposure = 0.56;
  document.body.appendChild(renderer.domElement);

  // Offscreen 2D composite canvas (Three.js frame + animated Intro/Outro & brand HUD)
  const outCanvas = document.createElement('canvas');
  outCanvas.width = W;
  outCanvas.height = H;
  const outCtx = outCanvas.getContext('2d');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1d1917');
  scene.fog = new THREE.Fog('#e6c89a', 9, 24);

  const camera = new THREE.PerspectiveCamera(44, W / H, 0.08, 60);
  camera.position.set(0.0, 1.56, 3.85);

  const hemi = new THREE.HemisphereLight('#ffe9cc', '#6a8299', 1.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#ffd29a', 2.8);
  sun.position.set(-4.2, 5.2, 3.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;

  const post = makePost({ renderer, scene, camera, W, H, RAYS_GLSL: '' });
  post.grade.uniforms.uSat.value = 1.18;
  post.grade.uniforms.uCon.value = 1.16;
  post.grade.uniforms.uWarm.value = 0.08;
  post.grade.uniforms.uVig.value = 0.68;
  if (Q.get('ao') !== '0') {
    try { await post.addAO({ intensity: 1.5, halfRes: true }); } catch (e) { console.warn('n8ao skipped:', e?.message); }
  }

  const SR = await makeStickRig(scene, './assets/rigs/Xbot.glb');
  SR.setInkRes(W, H);

  // Reusable dynamic 512x512 face texture for crisp syllable/viseme lip-sync & blinks
  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = 512;
  faceCanvas.height = 512;
  const faceCtx = faceCanvas.getContext('2d');
  const dynamicFaceTex = new THREE.CanvasTexture(faceCanvas);
  dynamicFaceTex.colorSpace = THREE.SRGBColorSpace;
  dynamicFaceTex.anisotropy = 8;
  let lastFaceKey = '';

  function updateFaceTexture(mood, amp = 0, viseme = 0, blink = false) {
    const safeMood = MOODS.includes(mood) ? mood : 'deadpan';
    const ampBin = amp < 0.08 ? 0 : Math.min(8, Math.ceil(amp * 8));
    const key = `${safeMood}|${blink ? 1 : 0}|${viseme}|${ampBin}`;
    if (key === lastFaceKey) return;
    lastFaceKey = key;

    faceCtx.clearRect(0, 0, 512, 512);
    faceCtx.save();
    faceCtx.translate(256, 248);
    faceCtx.scale(0.7, 0.6);
    faceCtx.lineCap = 'round';
    faceCtx.lineJoin = 'round';
    drawUpperFace(faceCtx, safeMood, blink);
    if (ampBin === 0) {
      drawRestingMouth(faceCtx, safeMood);
    } else {
      drawSpeakingMouth(faceCtx, ampBin / 8, viseme);
    }
    faceCtx.restore();
    dynamicFaceTex.needsUpdate = true;
  }

  const stage = buildVNSet(scene);

  const baseRig = {
    headCol: '#ffffff',
    headR: 0.30,
    bodyW: 0.82,
    headInk: 0.004,
    headInkClean: true,
    inkPx: 4.5,
    headLift: 0.78,
    headFwd: 0.55,
    flatHead: true,
    headShape: 'rround',
    roundBottom: true,
    limbK: 0.6,
    head: 'ball',
    face: () => {},
    rick: true,
    shoe: '#111',
    sole: '#111',
    armCol: '#3a2418',
    legCol: '#2b2230',
    shoeCol: '#3a2b26',
    flatCloth: true,
    noodle: true,
    mitten: true,
    capBack: true,
  };

  let currentTopic = epData?.topic || Q.get('topic') || mcCfg.defaultTopic;
  let currentMood = 'deadpan';
  let mc = null;
  let dieuCayProp = null;

  function setMood(m) {
    currentMood = MOODS.includes(m) ? m : 'deadpan';
    lastFaceKey = '';
    updateFaceTexture(currentMood, 0, 0, false);
  }

  function spawnMC(topicKey) {
    if (mc) {
      scene.remove(mc.root);
      mc.dyn?.forEach((d) => d.mesh?.parent && scene.remove(d.mesh.parent));
      if (mc._nd) Object.values(mc._nd).forEach((n) => scene.remove(n.m));
    }
    if (dieuCayProp && dieuCayProp.parent) dieuCayProp.parent.remove(dieuCayProp);

    const outfit = mcCfg.outfits[topicKey] || mcCfg.outfits[mcCfg.defaultTopic];
    mc = SR.build({
      ...baseRig,
      jacket: outfit.jacket,
      jacket2: outfit.jacket2,
      pattern: outfit.pattern || null,
      details: outfit.details || ['polo'],
      collarCol: outfit.collarCol || '#ffffff',
      tieCol: outfit.tieCol || '#c8352f',
      hankyCol: outfit.hankyCol || '#f2cf2c',
      logoCol: outfit.logoCol || '#ffd400',
      hat: outfit.hat ?? mcCfg.defaultHat,
      hatCol: outfit.hatCol || '#d93a2b',
      capBack: outfit.capBack ?? true,
    }, V(0.14, 0.0, 0.05), -0.06);

    mc.root.scale.setScalar(0.84);
    mc.root.rotation.order = 'YXZ';
    if (mc?.faceMesh) {
      mc.faceMesh.material.map = dynamicFaceTex;
      mc.faceMesh.material.needsUpdate = true;
    }
    setMood(currentMood);

    // Signature điếu cày prop resting prominently beside iced-tea table or in hand
    dieuCayProp = buildDieuCay({ height: 0.78, radius: 0.032, withStand: true });
    if (mcCfg.dieuCayPlacement === 'hand') {
      const rightHand = mc.bone('RightHand');
      dieuCayProp.position.set(0.02, -0.1, 0.06);
      dieuCayProp.rotation.set(0.28, 0.1, 0.18);
      rightHand.add(dieuCayProp);
    } else {
      dieuCayProp.position.set(-0.34, 0.0, 0.24);
      dieuCayProp.rotation.set(0.05, 0.55, -0.08);
      scene.add(dieuCayProp);
    }
  }

  spawnMC(currentTopic);

  const scenes = epData?.scenes || [
    {
      start: 0, end: 4, mood: 'smug', clip: 'agree',
      headline: 'BẢN TIN ĐẦU NGÀY • DEMO',
      bullets: ['MC Nam Lất Cất 3D', 'Điếu cày signature'],
      badge: 'TRÀ ĐÁ KINH TẾ',
      cam: [[0.0, 1.58, 3.95], [0.0, 1.52, -0.45], 44],
    },
    {
      start: 4, end: 8, mood: 'shock', clip: 'headShake',
      headline: 'VÍ TIỀN CÓ BIẾN ĐỘNG!',
      bullets: ['VN-Index / Bank / Tỷ giá', 'Render GPU Colab Pro'],
      badge: 'HOT TAKE',
      cam: [[-0.25, 1.48, 3.72], [0.02, 1.50, -0.45], 43],
    },
  ];
  const TOTAL_DUR = epData?.duration || scenes[scenes.length - 1].end;
  const LIP = Array.isArray(epData?.lip) ? epData.lip : null;
  const VIS = Array.isArray(epData?.vis) ? epData.vis : null;
  const LIP_HZ = Number(epData?.lip_hz || 30);

  // Preload all scene editorial illustrations
  const artCache = {};
  await Promise.all(
    scenes.filter((s) => s.art).map((s) => new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => { artCache[s.art] = img; resolve(); };
      img.onerror = () => { console.warn('Could not load board art:', s.art); resolve(); };
      img.src = s.art;
    }))
  );

  function renderAt(t) {
    let sc = scenes[0];
    for (const s of scenes) {
      if (t >= s.start) sc = s;
    }
    const u = Math.min(1, Math.max(0, (t - sc.start) / Math.max(0.01, sc.end - sc.start)));
    const isBumper = sc.type === 'intro' || sc.type === 'outro_card';

    // Real voice-driven syllable amp + Vietnamese vowel viseme + natural blink
    const baseMood = sc.mood || 'deadpan';
    let amp = 0;
    let vis = 0;
    if (!isBumper && LIP && LIP.length) {
      const idx = Math.min(LIP.length - 1, Math.max(0, Math.floor(t * LIP_HZ)));
      amp = Number(LIP[idx]) || 0;
      vis = VIS && VIS.length ? Number(VIS[Math.min(VIS.length - 1, idx)]) || 1 : 1;
    }
    const blinkCycle = t % 3.7;
    const isBlink = baseMood !== 'grin' && baseMood !== 'sigh' && blinkCycle > 3.55 && blinkCycle < 3.67;
    updateFaceTexture(baseMood, amp, vis, isBlink);

    // Update 3D news board (keep previous headline on outro_card if board art missing)
    const boardKey = `${sc.headline}|${sc.art || ''}|${sc.badge || ''}|${sc.art_credit || ''}`;
    if (stage.boardMesh.userData.lastTitle !== boardKey) {
      stage.boardMesh.userData.lastTitle = boardKey;
      stage.boardMesh.material.map?.dispose();
      stage.boardMesh.material.map = makeNewsBoardTexture(
        sc.headline || '',
        sc.bullets || [],
        sc.badge || 'BẢN TIN SÁNG',
        sc.accent || '#ffd400',
        sc.art ? artCache[sc.art] || null : null,
        sc.art_credit || ''
      );
      stage.boardMesh.material.needsUpdate = true;
    }

    // Drive Mixamo clip deterministically (independent of 30fps vs 60fps!)
    const clipName = SR.CLIPS[sc.clip] ? sc.clip : 'idle';
    SR.clipAt(mc, clipName, t * 0.9);
    mc.root.rotation.y = -0.06 + Math.sin(t * 1.4) * 0.08;
    if (mc?.head) mc.head.rotation.x = amp * 0.045 * Math.sin(t * 14.0);
    SR.updateLimbs(mc);

    // Dynamic camera moves (push-in on Intro, pull-out on Outro, gentle drift during body)
    const [p0, tgt, fov] = sc.cam || [[0.0, 1.56, 3.85], [0.0, 1.50, -0.45], 44];
    let camZ = p0[2] - u * 0.18;
    let camFov = fov - u * 1.4;
    if (sc.type === 'intro') {
      camZ = p0[2] + (1 - u) * 0.95;
      camFov = fov + (1 - u) * 7;
    } else if (sc.type === 'outro_card') {
      camZ = p0[2] + u * 0.65;
      camFov = fov + u * 4;
    }
    camera.fov = camFov;
    camera.updateProjectionMatrix();
    camera.position.set(
      p0[0] + Math.sin(t * 0.7) * 0.07,
      p0[1] + Math.sin(t * 0.45) * 0.03,
      camZ
    );
    camera.lookAt(tgt[0], tgt[1], tgt[2]);

    post.grade.uniforms.uTime.value = t;
    post.render();

    outCtx.drawImage(renderer.domElement, 0, 0, W, H);
    drawOverlayHUD(outCtx, W, H, t, TOTAL_DUR, sc, u, epData, mcCfg);
    return outCanvas.toDataURL('image/jpeg', 0.96);
  }

  window.DUR = TOTAL_DUR;
  window.frame = renderAt;
  window.ready = true;

  if (MODE === 'viewer') {
    const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');
    const ctrl = new OrbitControls(camera, renderer.domElement);
    ctrl.target.set(0.1, 1.02, -0.2);
    ctrl.update();

    const hud = document.getElementById('hud');
    const topicSel = document.createElement('select');
    Object.keys(mcCfg.outfits).forEach((k) => {
      const opt = document.createElement('option');
      opt.value = k;
      opt.textContent = `Áo: ${mcCfg.outfits[k].label}`;
      if (k === currentTopic) opt.selected = true;
      topicSel.appendChild(opt);
    });
    topicSel.onchange = () => spawnMC(topicSel.value);
    hud.appendChild(topicSel);

    MOODS.forEach((m) => {
      const b = document.createElement('button');
      b.textContent = m;
      b.onclick = () => setMood(m);
      hud.appendChild(b);
    });

    stage.boardMesh.material.map = makeNewsBoardTexture(
      'XEM THỬ MC 3D • NAM LẤT CẤT',
      ['Kéo chuột xoay 360°', 'Đổi áo theo chủ đề góc trái'],
      'VIEWER 3D'
    );

    const tick = (ms) => {
      const t = ms * 0.001;
      SR.clipAt(mc, 'idle', t);
      SR.updateLimbs(mc);
      ctrl.update();
      post.grade.uniforms.uTime.value = t;
      post.render();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  } else {
    renderAt(0);
  }
})().catch((e) => {
  console.error('vn_mc boot error:', e);
  window.ready = false;
});
