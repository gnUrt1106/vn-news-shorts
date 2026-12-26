// vn_mc.js — Vietnamese "nam lất cất" 3D MC stage + multi-set cinematic episode renderer.
// Features:
//   - 6 animated procedural 3D sets (cafe, trading_floor, bank_vault, seaport_trade, world_map, outlook_city)
//   - Prominent animated directional arrows (curved trade-map arrows, 3D trend/lane arrows, HUD flow arrows, bouncing callout arrows)
//   - Dynamic 512x512 CanvasTexture viseme lip-sync (closed M/B/P, AA, OO, EE) + natural blinks + head nod
//   - Supporting 3D reacting cast (neighbor, trader, captain) + MC IK gestures (point_board, open_hands, lean_secret)
//   - 6 cinematic camera presets + ease-out burst + Dutch tilt + impact shake & comic speed lines
//   - Unobstructed split-card 3D news board + animated Intro (2.2s) & Outro (2.8s) bumpers
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { makeStickRig } from './stickrig.js';
import { makePost } from './post.js';
import { buildDieuCay } from './props/dieu_cay.js';
import { buildAllSets } from './sets.js';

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
const SHOTS = ['medium', 'closeup', 'board_hero', 'low_angle', 'side_3q', 'wide_set'];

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

const smoothstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / Math.max(1e-5, b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;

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
      if (blink) blinkEyes(g, -48); else lidEyes(g);
      brows(g, -0.22, -118);
      break;
    case 'talk':
      if (blink) blinkEyes(g, -48); else lidEyes(g);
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
      if (blink) blinkEyes(g, -36); else ringEyes(g, 16);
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
      if (blink) blinkEyes(g, -42); else lidEyes(g, 6);
      g.strokeStyle = IK;
      g.lineWidth = 16;
      g.beginPath(); g.moveTo(-EX - 44, -108); g.lineTo(-EX + 44, -128); g.stroke();
      g.beginPath(); g.moveTo(EX - 44, -145); g.lineTo(EX + 44, -120); g.stroke();
      break;
    case 'deadpan':
    default:
      if (blink) blinkEyes(g, -48); else lidEyes(g);
      break;
  }
}

function drawRestingMouth(g, mood) {
  g.strokeStyle = IK;
  switch (mood) {
    case 'smug':
      g.lineWidth = LW;
      g.beginPath(); g.moveTo(-55, 195); g.quadraticCurveTo(18, 228, 78, 162); g.stroke();
      break;
    case 'talk':
      g.lineWidth = LW;
      g.beginPath(); g.moveTo(-46, 186); g.quadraticCurveTo(0, 204, 46, 186); g.stroke();
      break;
    case 'grin':
      g.lineWidth = 18;
      g.beginPath(); g.moveTo(-78, 152); g.quadraticCurveTo(0, 240, 78, 152); g.stroke();
      break;
    case 'shock':
      g.fillStyle = '#5a1e22';
      g.lineWidth = 14;
      g.beginPath(); g.ellipse(0, 194, 18, 20, 0, 0, 7); g.fill(); g.stroke();
      break;
    case 'sigh':
      g.lineWidth = LW;
      g.beginPath(); g.moveTo(-58, 198); g.quadraticCurveTo(-22, 174, 0, 198); g.quadraticCurveTo(22, 220, 58, 192); g.stroke();
      break;
    case 'suspicious':
      g.lineWidth = 16;
      g.beginPath(); g.moveTo(-40, 192); g.lineTo(44, 184); g.stroke();
      break;
    case 'deadpan':
    default:
      g.lineWidth = LW;
      g.beginPath(); g.moveTo(-42, 185); g.quadraticCurveTo(0, 165, 42, 190); g.stroke();
      break;
  }
}

function drawSpeakingMouth(g, amp, viseme) {
  const y = 188;
  if (viseme === 0) {
    g.strokeStyle = IK;
    g.lineWidth = 16;
    g.beginPath(); g.moveTo(-38, y); g.lineTo(38, y); g.stroke();
    return;
  }
  let rw = 34 + 34 * amp;
  let rh = 22 + 50 * amp;
  if (viseme === 2) { rw = 20 + 24 * amp; rh = 24 + 42 * amp; }
  else if (viseme === 3) { rw = 42 + 36 * amp; rh = 12 + 24 * amp; }

  g.save();
  g.beginPath();
  g.ellipse(0, y, rw, rh, 0, 0, 7);
  g.fillStyle = '#5a1e22';
  g.fill();
  g.clip();
  if (viseme === 1) {
    if (amp > 0.28) {
      g.fillStyle = '#fffaf0';
      roundRect(g, -rw * 0.72, y - rh - 4, rw * 1.44, Math.max(12, rh * 0.42), 8);
      g.fill();
    }
    if (amp > 0.35) {
      g.fillStyle = '#d9626b';
      g.beginPath(); g.ellipse(0, y + rh * 0.76, rw * 0.72, rh * 0.56, 0, 0, 7); g.fill();
    }
  } else if (viseme === 3) {
    g.fillStyle = '#fffaf0';
    g.fillRect(-rw, y - rh, rw * 2, rh * 0.92);
  }
  g.restore();

  g.strokeStyle = IK;
  g.lineWidth = 14;
  g.beginPath(); g.ellipse(0, y, rw, rh, 0, 0, 7); g.stroke();
}

// ---------- Split-card unobstructed 3D news board ----------
function makeNewsBoardTexture(headline, bullets = [], badge = 'BẢN TIN SÁNG', accent = '#ffd400', artImg = null, artCredit = '') {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 640;
  const g = c.getContext('2d');
  g.fillStyle = '#121620';
  g.fillRect(0, 0, c.width, c.height);

  if (artImg) {
    const wx = 24, wy = 24, ww = 976, wh = 374;
    g.save();
    g.beginPath(); g.rect(wx, wy, ww, wh); g.clip();
    const scale = Math.max(ww / artImg.width, wh / artImg.height);
    const dw = artImg.width * scale;
    const dh = artImg.height * scale;
    g.drawImage(artImg, wx + (ww - dw) / 2, wy + (wh - dh) / 2, dw, dh);
    g.restore();

    g.fillStyle = accent;
    g.fillRect(24, 398, 976, 5);

    g.save();
    g.font = `800 28px ${FONT_UI}`;
    const bW = Math.min(720, Math.max(220, g.measureText(badge).width + 44));
    g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = 12; g.shadowOffsetY = 4;
    g.fillStyle = accent;
    roundRect(g, 40, 38, bW, 48, 24);
    g.fill();
    g.restore();
    g.fillStyle = '#14151a';
    g.font = `800 28px ${FONT_UI}`;
    g.fillText(badge, 62, 72);

    if (artCredit) {
      g.save();
      g.font = `700 20px ${FONT_UI}`;
      const creditW = Math.min(420, g.measureText(artCredit).width + 28);
      const cx = 1000 - creditW - 14;
      const cy = 354;
      g.fillStyle = 'rgba(14, 17, 24, 0.74)';
      roundRect(g, cx, cy, creditW, 34, 17);
      g.fill();
      g.fillStyle = '#ffffff';
      g.textAlign = 'left';
      g.fillText(artCredit, cx + 14, cy + 24);
      g.restore();
    }

    g.fillStyle = '#121620';
    g.fillRect(24, 403, 976, 213);
    g.fillStyle = '#ffffff';
    fitFontText(g, headline, 930, 44, 32, 800);
    g.fillText(headline, 48, 462);

    bullets.slice(0, 2).forEach((b, i) => {
      const txt = `• ${b}`;
      g.fillStyle = i === 0 ? accent : '#f0f4fc';
      fitFontText(g, txt, 920, 32, 24, 800);
      g.fillText(txt, 52, 524 + i * 50);
    });
  } else {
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
    for (const ln of lines) { g.fillText(ln, 56, y); y += 66; }

    y += 28;
    bullets.slice(0, 3).forEach((b, i) => {
      const txt = `• ${b}`;
      g.fillStyle = i === 0 ? accent : '#eef2fa';
      fitFontText(g, txt, 900, 38, 26, 800);
      g.fillText(txt, 60, y + i * 58);
    });
  }

  g.strokeStyle = accent;
  g.lineWidth = 12;
  g.strokeRect(14, 14, c.width - 28, c.height - 28);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// ---------- Lighting moods per news story ----------
function applyLightingMood(moodName, hemi, sun, scene, post, SR) {
  const m = moodName || 'morning';
  if (m === 'alert_red') {
    hemi.color.set('#ffd4c8'); hemi.groundColor.set('#3c2a3a'); hemi.intensity = 0.95;
    sun.color.set('#ff8a6b'); sun.intensity = 2.55;
    scene.fog.color.set('#2a181c');
    post.grade.uniforms.uWarm.value = 0.14;
    SR.RIM.col.value.set('#ff6b57');
  } else if (m === 'studio_blue') {
    hemi.color.set('#d6ecff'); hemi.groundColor.set('#283d5c'); hemi.intensity = 1.05;
    sun.color.set('#9fd0ff'); sun.intensity = 2.45;
    scene.fog.color.set('#142238');
    post.grade.uniforms.uWarm.value = -0.05;
    SR.RIM.col.value.set('#66c8ff');
  } else if (m === 'gold_warm') {
    hemi.color.set('#fff0cc'); hemi.groundColor.set('#5a4a35'); hemi.intensity = 1.15;
    sun.color.set('#ffd675'); sun.intensity = 2.9;
    scene.fog.color.set('#382b18');
    post.grade.uniforms.uWarm.value = 0.12;
    SR.RIM.col.value.set('#ffd45a');
  } else if (m === 'sunrise_2027') {
    hemi.color.set('#ffe0b8'); hemi.groundColor.set('#42527a'); hemi.intensity = 1.15;
    sun.color.set('#ffb86b'); sun.intensity = 2.9;
    scene.fog.color.set('#c98863');
    post.grade.uniforms.uWarm.value = 0.11;
    SR.RIM.col.value.set('#ffd27a');
  } else {
    hemi.color.set('#ffe9cc'); hemi.groundColor.set('#6a8299'); hemi.intensity = 1.15;
    sun.color.set('#ffd29a'); sun.intensity = 2.8;
    scene.fog.color.set('#e6c89a');
    post.grade.uniforms.uWarm.value = 0.08;
    SR.RIM.col.value.set('#ffc27e');
  }
}

// ---------- MC IK gestures ----------
function applyGesture(SR, mc, gestureName, t, amp) {
  if (!gestureName || !mc) return;
  try {
    if (gestureName === 'point_board') {
      const target = V(0.32 + Math.sin(t * 3.5) * 0.04, 1.56 + amp * 0.07, -0.08);
      SR.limb(mc, 'RightArm', 'RightForeArm', 'RightHand', target, V(0.7, -0.4, 0.2));
    } else if (gestureName === 'open_hands') {
      const dy = amp * 0.06 + Math.sin(t * 2.6) * 0.03;
      SR.limb(mc, 'LeftArm', 'LeftForeArm', 'LeftHand', V(-0.30, 1.02 + dy, 0.34), V(-0.7, -0.5, -0.1));
      SR.limb(mc, 'RightArm', 'RightForeArm', 'RightHand', V(0.56, 1.04 - dy, 0.34), V(0.7, -0.5, -0.1));
    } else if (gestureName === 'lean_secret') {
      const spine = mc.bone('Spine1');
      if (spine) spine.rotation.x += 0.08;
    }
  } catch {}
}

// ---------- Screen-space animated Intro / Outro / Callouts / Moving Flow Arrows ----------
function drawComicSpeedLines(ctx, W, H, strength, color = '#ffd400') {
  ctx.save();
  ctx.globalAlpha = strength * 0.45;
  ctx.strokeStyle = color;
  ctx.lineWidth = 5;
  const cx = W / 2, cy = H / 2;
  const count = 24;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const r0 = 390 + (i % 3) * 55;
    const r1 = 1150;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }
  ctx.restore();
}

function drawFlowArrowsBar(ctx, W, nodes, t, accent, alpha = 1) {
  if (!Array.isArray(nodes) || nodes.length < 2 || alpha <= 0.02) return;
  const items = nodes.slice(0, 3);
  const bx = 34, by = 152, bw = W - 68, bh = 58;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(14, 18, 28, 0.84)';
  roundRect(ctx, bx, by, bw, bh, 29);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.5;
  roundRect(ctx, bx, by, bw, bh, 29);
  ctx.stroke();

  const slotW = (bw - 24) / items.length;
  const gapArrow = 46;
  const pillW = slotW - gapArrow * 0.72;
  const cy = by + bh / 2;

  items.forEach((lbl, i) => {
    const cleanLbl = String(lbl || '').replace(/⇄/g, ' – ').replace(/↔/g, ' – ');
    const xCenter = bx + 12 + slotW * (i + 0.5);
    const px = xCenter - pillW / 2;
    ctx.fillStyle = i === items.length - 1 ? accent : '#222b3e';
    roundRect(ctx, px, by + 9, pillW, bh - 18, 20);
    ctx.fill();
    ctx.fillStyle = i === items.length - 1 ? '#14151a' : '#f4f7fc';
    ctx.textAlign = 'center';
    fitFontText(ctx, cleanLbl, pillW - 14, 23, 14, 800);
    ctx.fillText(cleanLbl, xCenter, cy + 8);

    // Animated traveling arrow connector between pills
    if (i < items.length - 1) {
      const x0 = px + pillW + 4;
      const x1 = bx + 12 + slotW * (i + 1.5) - pillW / 2 - 4;
      const midY = cy;
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 4;
      ctx.setLineDash([8, 6]);
      ctx.lineDashOffset = -t * 48;
      ctx.beginPath(); ctx.moveTo(x0, midY); ctx.lineTo(x1 - 8, midY); ctx.stroke();
      ctx.restore();

      const prog = (t * 1.9 + i * 0.4) % 1.0;
      const ax = lerp(x0 + 2, x1 - 4, prog);
      ctx.save();
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = accent;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(ax + 10, midY);
      ctx.lineTo(ax - 7, midY - 9);
      ctx.lineTo(ax - 3, midY);
      ctx.lineTo(ax - 7, midY + 9);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  });
  ctx.restore();
}

function drawOverlayHUD(ctx, W, H, t, totalDur, sc, u, dtScene, epData, mcCfg) {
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
    ctx.fillStyle = 'rgba(10, 12, 18, 0.34)';
    ctx.fillRect(0, 0, W, H);
    const cx = 70, cy = 540 + yOff, cw = 940, ch = 640;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)'; ctx.shadowBlur = 32; ctx.shadowOffsetY = 12;
    ctx.fillStyle = 'rgba(18, 20, 28, 0.88)';
    roundRect(ctx, cx, cy, cw, ch, 36); ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = accent; ctx.lineWidth = 6;
    roundRect(ctx, cx, cy, cw, ch, 36); ctx.stroke();

    const badgeTxt = sc.badge || 'BẢN TIN VIỆT NAM';
    ctx.font = `800 34px ${FONT_UI}`;
    const bw = Math.min(cw - 80, Math.max(360, ctx.measureText(badgeTxt).width + 64));
    ctx.fillStyle = accent;
    roundRect(ctx, (W - bw) / 2, cy + 56, bw, 66, 33); ctx.fill();
    ctx.fillStyle = '#14151a'; ctx.textAlign = 'center';
    ctx.fillText(badgeTxt, W / 2, cy + 101);

    ctx.save();
    ctx.shadowColor = 'rgba(255, 212, 0, 0.38)'; ctx.shadowBlur = 22;
    ctx.fillStyle = '#ffffff';
    fitFontText(ctx, showTitle, cw - 80, 84, 52, 800);
    ctx.fillText(showTitle, W / 2, cy + 235);
    ctx.restore();

    const barW = 560 * Math.min(1, u / 0.45);
    ctx.fillStyle = accent;
    roundRect(ctx, (W - barW) / 2, cy + 266, barW, 10, 5); ctx.fill();

    ctx.fillStyle = accent; ctx.font = `800 42px ${FONT_UI}`;
    wrapText(ctx, sc.headline || '', cw - 96, 2).forEach((ln, idx) => {
      ctx.fillText(ln, W / 2, cy + 350 + idx * 54);
    });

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
          roundRect(ctx, px, py, widths[idx], 60, 30); ctx.fill();
          ctx.strokeStyle = 'rgba(255, 212, 0, 0.45)'; ctx.lineWidth = 2;
          roundRect(ctx, px, py, widths[idx], 60, 30); ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.fillText(p, px + widths[idx] / 2, py + 41);
          px += widths[idx] + gap;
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
    ctx.shadowColor = 'rgba(0, 0, 0, 0.58)'; ctx.shadowBlur = 32; ctx.shadowOffsetY = 12;
    ctx.fillStyle = 'rgba(18, 20, 28, 0.90)';
    roundRect(ctx, cx, cy, cw, ch, 36); ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = accent; ctx.lineWidth = 6;
    roundRect(ctx, cx, cy, cw, ch, 36); ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = accent; ctx.font = `800 44px ${FONT_UI}`;
    ctx.fillText(showTitle, W / 2, cy + 96);
    ctx.fillStyle = 'rgba(255, 212, 0, 0.65)';
    ctx.fillRect(W / 2 - 140, cy + 124, 280, 4);

    ctx.fillStyle = '#ffffff'; ctx.font = `800 56px ${FONT_UI}`;
    wrapText(ctx, sc.headline || 'BẠN NGHĨ SAO?', cw - 96, 2).forEach((ln, idx) => {
      ctx.fillText(ln, W / 2, cy + 230 + idx * 72);
    });

    const ctas = (sc.bullets && sc.bullets.length ? sc.bullets : [
      'Bình luận ý kiến bên dưới',
      'Follow nghe tin VN mỗi sáng',
    ]).slice(0, 2);
    ctas.forEach((txt, idx) => {
      const py = cy + 410 + idx * 108;
      const pw = cw - 110;
      ctx.fillStyle = idx === 0 ? accent : '#252a38';
      roundRect(ctx, (W - pw) / 2, py, pw, 84, 42); ctx.fill();
      if (idx !== 0) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)'; ctx.lineWidth = 3;
        roundRect(ctx, (W - pw) / 2, py, pw, 84, 42); ctx.stroke();
      }
      ctx.fillStyle = idx === 0 ? '#14151a' : '#ffffff';
      fitFontText(ctx, txt, pw - 54, 34, 26, 800);
      ctx.fillText(txt, W / 2, py + 54);
    });

    ctx.fillStyle = '#b8c0d4';
    fitFontText(ctx, disclaimer, cw - 80, 24, 18, 700);
    ctx.fillText(disclaimer, W / 2, cy + ch - 44);
    ctx.restore();
    return;
  }

  // Impact comic radial speed lines on dramatic beats
  if (sc.impact && dtScene < 0.36) {
    drawComicSpeedLines(ctx, W, H, 1 - dtScene / 0.36, accent);
  }

  // Top progress bar + compact brand pill
  ctx.save();
  const prog = totalDur > 0 ? Math.min(1, Math.max(0, t / totalDur)) : 0;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fillRect(0, 0, W, 8);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, W * prog, 8);

  ctx.font = `800 24px ${FONT_UI}`;
  const tagW = Math.min(440, ctx.measureText(showTitle).width + 58);
  ctx.fillStyle = 'rgba(18, 20, 28, 0.72)';
  roundRect(ctx, 34, 30, tagW, 46, 23); ctx.fill();
  ctx.fillStyle = accent;
  ctx.beginPath(); ctx.arc(58, 53, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.textAlign = 'left';
  ctx.fillText(showTitle, 76, 62);
  ctx.restore();

  // Kinetic Stat Callout pill (upper-right safe zone, bouncing directional arrow!)
  if (sc.callout && u >= 0.08 && u <= 0.88) {
    const enter = Math.min(1, (u - 0.08) / 0.08);
    const exit = u > 0.80 ? (u - 0.80) / 0.08 : 0;
    const pop = (1 - Math.pow(1 - enter, 3)) * (1 - exit * exit);
    const trend = sc.callout.trend || 'neutral';
    const tCol = trend === 'up' ? '#2ee58d' : trend === 'down' ? '#ff5b4d' : '#ffd400';
    const arrowGlyph = trend === 'up' ? '▲' : trend === 'down' ? '▼' : '●';
    const bounceY = trend === 'neutral' ? 0 : Math.sin(t * 7.5) * 6 * (trend === 'up' ? -1 : 1);

    ctx.save();
    ctx.globalAlpha = Math.max(0, pop);
    const cw = 360, ch = 108;
    const cx = W - cw - 34 + (1 - enter) * 60;
    const cy = 26;
    ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
    ctx.fillStyle = 'rgba(14, 18, 28, 0.88)';
    roundRect(ctx, cx, cy, cw, ch, 24); ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = tCol; ctx.lineWidth = 4;
    roundRect(ctx, cx, cy, cw, ch, 24); ctx.stroke();

    // Animated bouncing trend arrow on left inside pill
    ctx.fillStyle = tCol;
    ctx.font = `800 44px ${FONT_UI}`;
    ctx.textAlign = 'center';
    ctx.fillText(arrowGlyph, cx + 44, cy + 68 + bounceY);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    fitFontText(ctx, String(sc.callout.value || ''), cw - 92, 42, 26, 800);
    ctx.fillText(String(sc.callout.value || ''), cx + 78, cy + 56);

    ctx.fillStyle = tCol;
    fitFontText(ctx, String(sc.callout.label || '').toUpperCase(), cw - 92, 20, 14, 800);
    ctx.fillText(String(sc.callout.label || '').toUpperCase(), cx + 78, cy + 88);
    ctx.restore();
  }

  // Animated cause-effect flow arrows bar (cleanly above 3D board; fades during board_hero zoom)
  if (sc.flow_arrows) {
    let flowAlpha = 1.0;
    if (sc.shot === 'board_hero') {
      flowAlpha = u < 0.14 ? 1 - u / 0.14 : u > 0.78 ? (u - 0.78) / 0.22 : 0.18;
    }
    drawFlowArrowsBar(ctx, W, sc.flow_arrows, t, accent, flowAlpha);
  }
}

// ---------- Main boot ----------
(async () => {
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

  const outCanvas = document.createElement('canvas');
  outCanvas.width = W; outCanvas.height = H;
  const outCtx = outCanvas.getContext('2d');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1d1917');
  scene.fog = new THREE.Fog('#e6c89a', 9, 26);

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

  // Build all 6 animated 3D sets
  const stageSets = buildAllSets(scene);

  // Shared 3D news board centered above MC head
  const boardMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.12, 1.32),
    new THREE.MeshBasicMaterial({ map: makeNewsBoardTexture('Đang tải bản tin...') })
  );
  boardMesh.position.set(0.0, 2.48, -1.78);
  scene.add(boardMesh);
  const boardFrame = new THREE.Mesh(
    new THREE.BoxGeometry(2.24, 1.44, 0.06),
    new THREE.MeshStandardMaterial({ color: '#2a1612', roughness: 0.6 })
  );
  boardFrame.position.set(0.0, 2.48, -1.82);
  boardFrame.castShadow = true;
  scene.add(boardFrame);

  // Dynamic 512x512 face texture for MC viseme lip-sync & blinks
  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = 512; faceCanvas.height = 512;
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
    if (ampBin === 0) drawRestingMouth(faceCtx, safeMood);
    else drawSpeakingMouth(faceCtx, ampBin / 8, viseme);
    faceCtx.restore();
    dynamicFaceTex.needsUpdate = true;
  }

  // Static guest face texture helper
  function makeGuestFaceTex(mood) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const g = c.getContext('2d');
    g.save();
    g.translate(256, 248);
    g.scale(0.7, 0.6);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    drawUpperFace(g, mood, false);
    drawRestingMouth(g, mood);
    g.restore();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  const baseRig = {
    headCol: '#ffffff', headR: 0.30, bodyW: 0.82, headInk: 0.004, headInkClean: true,
    inkPx: 4.5, headLift: 0.78, headFwd: 0.55, flatHead: true, headShape: 'rround',
    roundBottom: true, limbK: 0.6, head: 'ball', face: () => {}, rick: true,
    shoe: '#111', sole: '#111', armCol: '#3a2418', legCol: '#2b2230', shoeCol: '#3a2b26',
    flatCloth: true, noodle: true, mitten: true, capBack: true,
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
      jacket: outfit.jacket, jacket2: outfit.jacket2,
      pattern: outfit.pattern || null, details: outfit.details || ['polo'],
      collarCol: outfit.collarCol || '#ffffff', tieCol: outfit.tieCol || '#c8352f',
      hankyCol: outfit.hankyCol || '#f2cf2c', logoCol: outfit.logoCol || '#ffd400',
      hat: outfit.hat ?? mcCfg.defaultHat, hatCol: outfit.hatCol || '#d93a2b',
      capBack: outfit.capBack ?? true,
    }, V(0.14, 0.0, 0.05), -0.06);

    mc.root.scale.setScalar(0.84);
    mc.root.rotation.order = 'YXZ';
    if (mc?.faceMesh) {
      mc.faceMesh.material.map = dynamicFaceTex;
      mc.faceMesh.material.needsUpdate = true;
    }
    setMood(currentMood);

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

  // Supporting 3D cast (hidden by default, activated per scene via sc.guest)
  const guestFaces = Object.fromEntries(MOODS.map((m) => [m, makeGuestFaceTex(m)]));
  const guestPresets = {
    neighbor: { jacket: '#e07a2e', jacket2: '#b85c1b', pattern: ['plaid', '#c46822'], details: ['polo'], hat: 'nonla', hatCol: '#e3cf98', capBack: false },
    trader: { jacket: '#23324d', jacket2: '#182338', pattern: ['pinstripe', '#354b70'], details: ['tie', 'vestBtn'], tieCol: '#ff4d5a', glasses: true, hat: 'cap', hatCol: '#1f293b', capBack: true },
    captain: { jacket: '#e8b620', jacket2: '#b58a0e', details: ['hoodie'], hat: 'cap', hatCol: '#1f2430', capBack: false },
  };
  const guests = {};
  const setGuestVisible = (g, visible) => {
    if (!g) return;
    g.root.visible = visible;
    g.dyn?.forEach((d) => { if (d.mesh?.parent) d.mesh.parent.visible = visible; });
    if (g._nd) Object.values(g._nd).forEach((n) => { n.m.visible = visible; });
  };
  Object.entries(guestPresets).forEach(([k, cfg]) => {
    const g = SR.build({ ...baseRig, ...cfg }, V(-0.84, 0.0, -0.25), 0.42);
    g.root.scale.setScalar(0.80);
    g.root.rotation.order = 'YXZ';
    if (g.faceMesh) {
      g.faceMesh.material.map = guestFaces.suspicious;
      g.faceMesh.material.needsUpdate = true;
    }
    setGuestVisible(g, false);
    guests[k] = g;
  });

  spawnMC(currentTopic);

  const scenes = epData?.scenes || [
    {
      start: 0, end: 4, mood: 'smug', clip: 'agree', set: 'cafe', shot: 'medium',
      headline: 'BẢN TIN ĐẦU NGÀY • DEMO', bullets: ['MC Nam Lất Cất 3D', '6 bối cảnh + mũi tên động'],
      badge: 'TRÀ ĐÁ KINH TẾ', cam: [[0.0, 1.58, 3.95], [0.0, 1.52, -0.45], 44],
    },
  ];
  const TOTAL_DUR = epData?.duration || scenes[scenes.length - 1].end;
  const LIP = Array.isArray(epData?.lip) ? epData.lip : null;
  const VIS = Array.isArray(epData?.vis) ? epData.vis : null;
  const LIP_HZ = Number(epData?.lip_hz || 30);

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

  let activeSetName = '';
  let activeLightName = '';

  function renderAt(t) {
    let sc = scenes[0];
    for (const s of scenes) { if (t >= s.start) sc = s; }
    const dtScene = Math.max(0, t - sc.start);
    const u = Math.min(1, dtScene / Math.max(0.01, sc.end - sc.start));
    const isBumper = sc.type === 'intro' || sc.type === 'outro_card';

    // 1. Switch 3D set + lighting mood + điếu cày placement
    const wantedSet = sc.set || 'cafe';
    if (wantedSet !== activeSetName) {
      activeSetName = stageSets.setActive(wantedSet);
    }
    stageSets.update(activeSetName, t, sc);
    if (dieuCayProp && mcCfg.dieuCayPlacement !== 'hand') {
      dieuCayProp.visible = activeSetName === 'cafe' || activeSetName === 'outlook_city';
    }
    const wantedLight = sc.light || 'morning';
    if (wantedLight !== activeLightName) {
      activeLightName = wantedLight;
      applyLightingMood(wantedLight, hemi, sun, scene, post, SR);
    }

    // 2. Supporting guest toggle & pose
    const activeGuestKey = sc.guest && guests[sc.guest] ? sc.guest : null;
    Object.entries(guests).forEach(([k, g]) => {
      const vis = k === activeGuestKey;
      if (g.root.visible !== vis) setGuestVisible(g, vis);
      if (vis) {
        const gm = sc.guest_mood || 'suspicious';
        if (g.faceMesh && g.faceMesh.material.map !== guestFaces[gm]) {
          g.faceMesh.material.map = guestFaces[gm] || guestFaces.suspicious;
          g.faceMesh.material.needsUpdate = true;
        }
        const gClip = SR.CLIPS[sc.guest_clip] ? sc.guest_clip : 'idle';
        SR.clipAt(g, gClip, t * 0.85);
        g.root.rotation.y = 0.42 + Math.sin(t * 1.1) * 0.06;
        SR.updateLimbs(g);
      }
    });

    // 3. Real voice-driven viseme lip-sync + natural blink
    const baseMood = sc.mood || 'deadpan';
    let amp = 0, vis = 0;
    if (!isBumper && LIP && LIP.length) {
      const idx = Math.min(LIP.length - 1, Math.max(0, Math.floor(t * LIP_HZ)));
      amp = Number(LIP[idx]) || 0;
      vis = VIS && VIS.length ? Number(VIS[Math.min(VIS.length - 1, idx)]) || 1 : 1;
    }
    const blinkCycle = t % 3.7;
    const isBlink = baseMood !== 'grin' && baseMood !== 'sigh' && blinkCycle > 3.55 && blinkCycle < 3.67;
    updateFaceTexture(baseMood, amp, vis, isBlink);

    // 4. Update 3D news board (scale & raise on world_map so continents/arrows shine through)
    if (activeSetName === 'world_map') {
      boardMesh.scale.setScalar(0.78);
      boardFrame.scale.setScalar(0.78);
      boardMesh.position.y = 2.74;
      boardFrame.position.y = 2.74;
    } else {
      boardMesh.scale.setScalar(1.0);
      boardFrame.scale.setScalar(1.0);
      boardMesh.position.y = 2.48;
      boardFrame.position.y = 2.48;
    }
    const boardKey = `${sc.headline}|${sc.art || ''}|${sc.badge || ''}|${sc.art_credit || ''}`;
    if (boardMesh.userData.lastTitle !== boardKey) {
      boardMesh.userData.lastTitle = boardKey;
      boardMesh.material.map?.dispose();
      boardMesh.material.map = makeNewsBoardTexture(
        sc.headline || '', sc.bullets || [], sc.badge || 'BẢN TIN SÁNG',
        sc.accent || '#ffd400', sc.art ? artCache[sc.art] || null : null, sc.art_credit || ''
      );
      boardMesh.material.needsUpdate = true;
    }

    // 5. MC Mixamo clip + subtle sway + IK gesture + speech head nod
    const clipName = SR.CLIPS[sc.clip] ? sc.clip : 'idle';
    SR.clipAt(mc, clipName, t * 0.9);
    mc.root.rotation.y = -0.06 + Math.sin(t * 1.4) * 0.08;
    if (mc?.head) mc.head.rotation.x = amp * 0.045 * Math.sin(t * 14.0);
    if (!isBumper && sc.gesture) applyGesture(SR, mc, sc.gesture, t, amp);
    SR.updateLimbs(mc);

    // 6. Dynamic camera presets + RicksClips ease-out burst + Dutch tilt + impact shake
    const burst = Math.pow(1 - Math.min(1, dtScene / 0.35), 3);
    const shot = sc.shot || 'medium';
    const baseCam = sc.cam || [[0.0, 1.56, 3.85], [0.0, 1.50, -0.45], 44];
    let p = [...baseCam[0]];
    let tgt = [...baseCam[1]];
    let fov = baseCam[2];
    let tilt = 0;

    if (sc.type === 'intro') {
      p = [0.0, 1.62, 4.35 + (1 - u) * 0.85];
      tgt = [0.0, 1.52, -0.45];
      fov = 46 + (1 - u) * 6;
    } else if (sc.type === 'outro_card') {
      p = [0.0, 1.60, 4.05 + u * 0.65];
      tgt = [0.0, 1.52, -0.45];
      fov = 45 + u * 4;
    } else if (shot === 'closeup') {
      p = [0.12 + burst * 0.14, 1.40, 2.62 + burst * 0.50 - u * 0.16];
      tgt = [0.12, 1.32, 0.02];
      fov = 38 - u * 1.2;
      tilt = sc.tilt ?? 0.055;
    } else if (shot === 'board_hero') {
      const kIn = smoothstep(0.08, 0.22, u);
      const kOut = smoothstep(0.76, 0.90, u);
      const k = kIn * (1 - kOut);
      const targetBoardY = activeSetName === 'world_map' ? 2.74 : 2.52;
      p = [
        lerp(baseCam[0][0], Math.sin(u * Math.PI * 2) * 0.06, k),
        lerp(baseCam[0][1], targetBoardY + 0.04, k),
        lerp(baseCam[0][2], 1.98, k),
      ];
      tgt = [0.0, lerp(baseCam[1][1], targetBoardY, k), lerp(baseCam[1][2], -1.78, k)];
      fov = lerp(baseCam[2], 44, k);
    } else if (shot === 'low_angle') {
      p = [-0.24, 0.88 + burst * 0.12, 3.40 - u * 0.20];
      tgt = [0.02, 1.62, -0.55];
      fov = 46;
      tilt = sc.tilt ?? -0.025;
    } else if (shot === 'side_3q') {
      const sx = activeGuestKey ? -0.95 : 1.08;
      p = [sx + Math.sin(t * 0.5) * 0.08, 1.50, 3.55 + burst * 0.35 - u * 0.18];
      tgt = [activeGuestKey ? -0.18 : 0.0, 1.48, -0.45];
      fov = 44;
    } else if (shot === 'wide_set') {
      const baseZ = activeSetName === 'world_map' ? 4.95 : 4.60;
      p = [Math.sin(t * 0.45) * 0.22, 1.68, baseZ + burst * 0.35 - u * 0.22];
      tgt = [0.0, 1.60, -0.75];
      fov = activeSetName === 'world_map' ? 50 : 48;
    } else {
      p[0] += Math.sin(t * 0.7) * 0.07;
      p[1] += Math.sin(t * 0.45) * 0.03;
      p[2] += burst * 0.28 - u * 0.18;
      fov = fov - u * 1.4;
    }

    if (sc.impact && dtScene < 0.28) {
      const s = 1 - dtScene / 0.28;
      p[0] += Math.sin(dtScene * 95) * 0.04 * s;
      p[1] += Math.cos(dtScene * 110) * 0.03 * s;
    }

    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.position.set(p[0], p[1], p[2]);
    camera.lookAt(tgt[0], tgt[1], tgt[2]);
    if (tilt) camera.rotateZ(tilt);

    post.grade.uniforms.uTime.value = t;
    post.render();

    outCtx.drawImage(renderer.domElement, 0, 0, W, H);
    drawOverlayHUD(outCtx, W, H, t, TOTAL_DUR, sc, u, dtScene, epData, mcCfg);
    return outCanvas.toDataURL('image/jpeg', 0.96);
  }

  window.DUR = TOTAL_DUR;
  window.frame = renderAt;
  window.ready = true;

  if (MODE === 'viewer') {
    const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');
    const ctrl = new OrbitControls(camera, renderer.domElement);
    ctrl.target.set(0.0, 1.2, -0.4);
    ctrl.update();

    const hud = document.getElementById('hud');
    const topicSel = document.createElement('select');
    Object.keys(mcCfg.outfits).forEach((k) => {
      const opt = document.createElement('option');
      opt.value = k; opt.textContent = `Áo: ${mcCfg.outfits[k].label}`;
      if (k === currentTopic) opt.selected = true;
      topicSel.appendChild(opt);
    });
    topicSel.onchange = () => spawnMC(topicSel.value);
    hud.appendChild(topicSel);

    const setSel = document.createElement('select');
    stageSets.names.forEach((n) => {
      const opt = document.createElement('option');
      opt.value = n; opt.textContent = `Set: ${n}`;
      setSel.appendChild(opt);
    });
    setSel.onchange = () => { activeSetName = stageSets.setActive(setSel.value); };
    hud.appendChild(setSel);

    const shotSel = document.createElement('select');
    SHOTS.forEach((s) => {
      const opt = document.createElement('option');
      opt.value = s; opt.textContent = `Shot: ${s}`;
      shotSel.appendChild(opt);
    });
    hud.appendChild(shotSel);

    MOODS.forEach((m) => {
      const b = document.createElement('button');
      b.textContent = m;
      b.onclick = () => setMood(m);
      hud.appendChild(b);
    });

    boardMesh.material.map = makeNewsBoardTexture(
      'XEM THỬ MC 3D • 6 BỐI CẢNH',
      ['Đổi Set góc trên', 'Mũi tên chuyển động sẵn'],
      'VIEWER 3D'
    );

    const tick = (ms) => {
      const t = ms * 0.001;
      stageSets.update(activeSetName || 'cafe', t, scenes[0]);
      SR.clipAt(mc, 'idle', t);
      SR.updateLimbs(mc);
      ctrl.update();
      post.grade.uniforms.uTime.value = t;
      post.render();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  } else {
    const initT = Q.has('t') ? (parseFloat(Q.get('t')) || 0) : 0;
    renderAt(initT);
    window.addEventListener('message', (ev) => {
      if (ev.data?.type === 'seek' && typeof ev.data.t === 'number') {
        renderAt(ev.data.t);
      }
    });
  }
})().catch((e) => {
  console.error('vn_mc boot error:', e);
  window.ready = false;
});
