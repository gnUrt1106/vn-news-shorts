// vn_mc.js — Vietnamese "nam lất cất" 3D MC stage + episode renderer.
// Supports:
//   mc.html?mode=viewer                         -> interactive orbit view + topic outfit switcher + mood tester
//   mc.html?episode=2026-12-25&w=1080&h=1920    -> deterministic headless episode render for render.cjs / Colab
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

// ---------- Expressive "nam lất cất" faces ----------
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
const mOpen = (g, rw = 54, rh = 58, y = 175) => {
  g.fillStyle = '#5a1e22';
  g.strokeStyle = IK;
  g.lineWidth = 15;
  g.beginPath();
  g.ellipse(0, y, rw, rh, 0, 0, 7);
  g.fill();
  g.stroke();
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

const FACES_FN = {
  deadpan: (g) => {
    lidEyes(g);
    g.strokeStyle = IK; g.lineWidth = LW;
    g.beginPath(); g.moveTo(-42, 185); g.quadraticCurveTo(0, 165, 42, 190); g.stroke();
  },
  deadpan_talk: (g) => {
    lidEyes(g);
    mOpen(g, 42, 46, 188);
  },
  smug: (g) => {
    lidEyes(g);
    brows(g, -0.22, -118);
    g.strokeStyle = IK; g.lineWidth = LW;
    g.beginPath(); g.moveTo(-55, 195); g.quadraticCurveTo(18, 228, 78, 162); g.stroke();
  },
  smug_talk: (g) => {
    lidEyes(g);
    brows(g, -0.22, -118);
    mOpen(g, 52, 54, 190);
  },
  talk: (g) => {
    lidEyes(g);
    brows(g, 0.08, -124);
    mOpen(g, 48, 52, 188);
  },
  talk_talk: (g) => {
    lidEyes(g);
    brows(g, 0.08, -124);
    mOpen(g, 58, 66, 184);
  },
  grin: (g) => {
    g.strokeStyle = IK; g.lineWidth = 22;
    for (const sd of [-1, 1]) {
      g.beginPath(); g.moveTo(sd * EX - 44, -22); g.quadraticCurveTo(sd * EX, -78, sd * EX + 44, -22); g.stroke();
    }
    brows(g, -0.15, -126);
    g.strokeStyle = IK; g.lineWidth = 18;
    g.beginPath(); g.moveTo(-78, 152); g.quadraticCurveTo(0, 240, 78, 152); g.stroke();
  },
  grin_talk: (g) => {
    g.strokeStyle = IK; g.lineWidth = 22;
    for (const sd of [-1, 1]) {
      g.beginPath(); g.moveTo(sd * EX - 44, -22); g.quadraticCurveTo(sd * EX, -78, sd * EX + 44, -22); g.stroke();
    }
    brows(g, -0.15, -126);
    mOpen(g, 62, 60, 182);
  },
  shock: (g) => {
    ringEyes(g, 16);
    brows(g, -0.55, -148, 38);
    mOpen(g, 36, 56, 195);
    sweat(g);
  },
  shock_talk: (g) => {
    ringEyes(g, 16);
    brows(g, -0.55, -148, 38);
    mOpen(g, 54, 72, 192);
    sweat(g);
  },
  sigh: (g) => {
    g.strokeStyle = IK; g.lineWidth = 20;
    for (const sd of [-1, 1]) {
      g.beginPath(); g.moveTo(sd * EX - 46, -42); g.lineTo(sd * EX + 46, -34); g.stroke();
    }
    brows(g, -0.35, -110);
    g.strokeStyle = IK; g.lineWidth = LW;
    g.beginPath(); g.moveTo(-58, 198); g.quadraticCurveTo(-22, 174, 0, 198); g.quadraticCurveTo(22, 220, 58, 192); g.stroke();
    sweat(g);
  },
  sigh_talk: (g) => {
    g.strokeStyle = IK; g.lineWidth = 20;
    for (const sd of [-1, 1]) {
      g.beginPath(); g.moveTo(sd * EX - 46, -42); g.lineTo(sd * EX + 46, -34); g.stroke();
    }
    brows(g, -0.35, -110);
    mOpen(g, 44, 48, 196);
    sweat(g);
  },
  suspicious: (g) => {
    lidEyes(g, 6);
    g.strokeStyle = IK; g.lineWidth = 16;
    g.beginPath(); g.moveTo(-EX - 44, -108); g.lineTo(-EX + 44, -128); g.stroke();
    g.beginPath(); g.moveTo(EX - 44, -145); g.lineTo(EX + 44, -120); g.stroke();
    g.beginPath(); g.moveTo(-40, 192); g.lineTo(44, 184); g.stroke();
  },
  suspicious_talk: (g) => {
    lidEyes(g, 6);
    g.strokeStyle = IK; g.lineWidth = 16;
    g.beginPath(); g.moveTo(-EX - 44, -108); g.lineTo(-EX + 44, -128); g.stroke();
    g.beginPath(); g.moveTo(EX - 44, -145); g.lineTo(EX + 44, -120); g.stroke();
    mOpen(g, 42, 46, 192);
  },
};

function makeNewsBoardTexture(headline, bullets = [], badge = 'BẢN TIN SÁNG', accent = '#ffd400', artImg = null) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 640;
  const g = c.getContext('2d');

  // Backdrop: rich editorial illustration if provided, else dark slate
  g.fillStyle = '#181c24';
  g.fillRect(0, 0, c.width, c.height);
  if (artImg) {
    // Cover-fit image into inner board frame
    const scale = Math.max(c.width / artImg.width, c.height / artImg.height);
    const dw = artImg.width * scale;
    const dh = artImg.height * scale;
    g.drawImage(artImg, (c.width - dw) / 2, (c.height - dh) / 2, dw, dh);
    // Smooth dark lower scrim so headline + bullets stay ultra-legible
    const scrim = g.createLinearGradient(0, 140, 0, c.height);
    scrim.addColorStop(0.0, 'rgba(14,17,24,0.12)');
    scrim.addColorStop(0.42, 'rgba(14,17,24,0.72)');
    scrim.addColorStop(1.0, 'rgba(14,17,24,0.95)');
    g.fillStyle = scrim;
    g.fillRect(0, 0, c.width, c.height);
  }

  g.strokeStyle = accent;
  g.lineWidth = 14;
  g.strokeRect(20, 20, c.width - 40, c.height - 40);

  // Badge pill
  g.fillStyle = accent;
  g.font = 'bold 34px system-ui, sans-serif';
  const badgeW = Math.max(300, g.measureText(badge).width + 52);
  g.fillRect(54, 48, Math.min(badgeW, 880), 62);
  g.fillStyle = '#14151a';
  g.fillText(badge, 78, 91);

  // Headline (positioned lower when art illustration is visible so top art shines!)
  g.fillStyle = '#ffffff';
  g.font = 'bold 52px system-ui, sans-serif';
  const words = headline.split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (g.measureText(test).width > 900) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);

  let y = artImg ? 355 : 210;
  for (const ln of lines.slice(0, 2)) {
    g.fillText(ln, 58, y);
    y += 62;
  }

  // Stats / bullets
  y += 22;
  bullets.slice(0, 3).forEach((b, i) => {
    g.fillStyle = i === 0 ? accent : '#eef2fa';
    g.font = 'bold 38px system-ui, sans-serif';
    g.fillText(`• ${b}`, 62, y + i * 56);
  });

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function buildVNSet(scene) {
  const G = new THREE.Group();
  scene.add(G);

  // Tiled warm Vietnamese cafe / balcony floor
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

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1d1917');
  scene.fog = new THREE.Fog('#e6c89a', 9, 24);

  const camera = new THREE.PerspectiveCamera(44, W / H, 0.08, 60);
  camera.position.set(0.0, 1.56, 3.85);

  // Cinematic warm key + cool fill matching approved RicksClips luma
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
  const faceTexMap = {};
  for (const k in FACES_FN) {
    faceTexMap[k] = SR.faceTex((g) => {
      g.translate(0, -24);
      g.scale(1.4, 1.2);
      FACES_FN[k](g);
    }, false, true);
  }

  const stage = buildVNSet(scene);

  // Build MC with dynamic topic outfit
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
    setMood(currentMood);

    // Signature điếu cày prop resting casually in hand (pointer style) OR prominently beside iced-tea table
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

  function setMood(m) {
    currentMood = m;
    if (mc?.faceMesh) mc.faceMesh.material.map = faceTexMap[m] || faceTexMap.deadpan;
  }

  spawnMC(currentTopic);

  const scenes = epData?.scenes || [
    {
      start: 0, end: 4, mood: 'smug', clip: 'agree',
      headline: 'BẢN TIN ĐẦU NGÀY • DEMO',
      bullets: ['MC Nam Lất Cất 3D', 'Điếu cày signature', 'Đổi áo theo chủ đề'],
      badge: 'VN NEWS SHORTS',
      cam: [[0.22, 1.38, 3.1], [0.1, 1.05, -0.4], 38],
    },
    {
      start: 4, end: 8, mood: 'shock', clip: 'headShake',
      headline: 'VÍ TIỀN CÓ BIẾN ĐỘNG!',
      bullets: ['BTC / Vàng / USD', 'Chạm nhẹ là quay 360°', 'Render GPU Colab Pro'],
      badge: 'HOT TAKE',
      cam: [[-0.55, 1.24, 2.55], [0.22, 1.15, -0.4], 34],
    },
  ];
  const TOTAL_DUR = epData?.duration || scenes[scenes.length - 1].end;
  const LIP = Array.isArray(epData?.lip) ? epData.lip : null;
  const LIP_HZ = Number(epData?.lip_hz || 30);

  // Preload all scene editorial illustrations (if generated by gen_board_art.py or supplied in content/images/)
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
    // Contiguous scene lookup so tiny inter-line gaps never flash the Outro scene
    let sc = scenes[0];
    for (const s of scenes) {
      if (t >= s.start) sc = s;
    }
    const u = Math.min(1, Math.max(0, (t - sc.start) / Math.max(0.01, sc.end - sc.start)));

    // Audio-driven lip-sync: alternates between base mood and <mood>_talk when voice energy is active
    const baseMood = sc.mood || 'deadpan';
    let targetFace = baseMood;
    if (LIP && LIP.length) {
      const idx = Math.min(LIP.length - 1, Math.max(0, Math.floor(t * LIP_HZ)));
      const energy = LIP[idx];
      const syllablePulse = Math.sin(t * 24.0) > -0.25;
      if (energy > 0.14 && syllablePulse && faceTexMap[`${baseMood}_talk`]) {
        targetFace = `${baseMood}_talk`;
      }
    }
    if (targetFace !== currentMood) setMood(targetFace);

    const boardKey = `${sc.headline}|${sc.art || ''}`;
    if (stage.boardMesh.userData.lastTitle !== boardKey) {
      stage.boardMesh.userData.lastTitle = boardKey;
      stage.boardMesh.material.map?.dispose();
      stage.boardMesh.material.map = makeNewsBoardTexture(
        sc.headline,
        sc.bullets || [],
        sc.badge || 'BẢN TIN SÁNG',
        sc.accent || '#ffd400',
        sc.art ? artCache[sc.art] || null : null
      );
      stage.boardMesh.material.needsUpdate = true;
    }

    // Drive Mixamo clip deterministically (independent of 30fps vs 60fps!)
    const clipName = SR.CLIPS[sc.clip] ? sc.clip : 'idle';
    SR.clipAt(mc, clipName, t * 0.9);
    // Subtle alive body sway so MC never looks frozen
    mc.root.rotation.y = -0.06 + Math.sin(t * 1.4) * 0.08;
    SR.updateLimbs(mc);

    // Camera NEVER sits still (>1s rule from Version Six + mromi), kept safely inside 9:16 bounds
    const [p0, tgt, fov] = sc.cam || [[0.0, 1.56, 3.85], [0.0, 1.50, -0.45], 44];
    camera.fov = fov - u * 1.4;
    camera.updateProjectionMatrix();
    camera.position.set(
      p0[0] + Math.sin(t * 0.7) * 0.07,
      p0[1] + Math.sin(t * 0.45) * 0.03,
      p0[2] - u * 0.18
    );
    camera.lookAt(tgt[0], tgt[1], tgt[2]);

    post.grade.uniforms.uTime.value = t;
    post.render();
    return renderer.domElement.toDataURL('image/jpeg', 0.96);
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

    Object.keys(FACES_FN).filter((m) => !m.endsWith('_talk')).forEach((m) => {
      const b = document.createElement('button');
      b.textContent = m;
      b.onclick = () => setMood(m);
      hud.appendChild(b);
    });

    stage.boardMesh.material.map = makeNewsBoardTexture(
      'XEM THỬ MC 3D • NAM LẤT CẤT',
      ['Kéo chuột xoay 360°', 'Đổi áo theo chủ đề góc trái', 'Điếu cày cạnh bàn trà đá'],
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
