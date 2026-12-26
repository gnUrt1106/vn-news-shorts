// sets.js — 6 distinct animated procedural 3D news sets + moving directional/trade arrows.
// All back backdrops stay at z <= -2.82 so MC (0.14, 0, 0.05), guest (-0.84, 0, -0.25),
// and the shared 3D news board (0, 2.48, -1.78) never collide with walls.
import * as THREE from 'three';
import { buildTraDa } from './props/dieu_cay.js';

const FONT_UI = '"VNDisplay", "Be Vietnam Pro", system-ui, sans-serif';

const box = (parent, w, h, d, mat, x, y, z, cast = false) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = true;
  parent.add(m);
  return m;
};
const std = (color, rough = 0.78, metal = 0.0) =>
  new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });

function makeGridFloorTex(bg, lineCol, rep = 8) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = lineCol;
  g.lineWidth = 3;
  for (let i = 0; i <= 256; i += 64) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep, rep);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function make3DArrow(color = '#2ee58d', scale = 1.0) {
  const grp = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 0.65,
    roughness: 0.25,
    metalness: 0.15,
  });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.065 * scale, 0.065 * scale, 0.48 * scale, 10), mat);
  shaft.position.y = -0.14 * scale;
  grp.add(shaft);
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.16 * scale, 0.30 * scale, 10), mat);
  head.position.y = 0.22 * scale;
  grp.add(head);
  grp.userData.mat = mat;
  return grp;
}

// ---------- 1. Hanoi Sidewalk Iced-Tea Cafe ----------
function buildCafeSet() {
  const G = new THREE.Group();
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

  box(G, 14, 0.1, 14, new THREE.MeshStandardMaterial({ map: fTex, roughness: 0.55 }), 0, -0.05, 0);
  box(G, 14, 3.3, 0.2, std('#e3b85e', 0.85), 0, 2.55, -3.2);
  box(G, 14, 1.0, 0.24, std('#3f6c64', 0.8), 0, 0.5, -3.18);
  box(G, 0.2, 4.4, 14, std('#d8aa54', 0.85), -6.5, 2.2, 0);
  box(G, 0.2, 4.4, 14, std('#d8aa54', 0.85), 6.5, 2.2, 0);
  box(G, 14, 0.1, 14, std('#f7f0e2', 0.9), 0, 4.35, 0);

  // Wooden window with warm sky glow
  const sky = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 2.0),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.05, 0.86, 0.62) })
  );
  sky.position.set(-2.85, 2.2, -3.05);
  G.add(sky);
  box(G, 2.75, 0.12, 0.16, std('#5c3d24'), -2.85, 3.22, -3.04);
  box(G, 2.75, 0.12, 0.16, std('#5c3d24'), -2.85, 1.18, -3.04);
  box(G, 0.12, 2.1, 0.16, std('#5c3d24'), -4.18, 2.2, -3.04);
  box(G, 0.12, 2.1, 0.16, std('#5c3d24'), -1.52, 2.2, -3.04);
  box(G, 0.08, 2.0, 0.12, std('#5c3d24'), -2.85, 2.2, -3.03);

  // Low wooden iced-tea table ("bàn trà đá")
  box(G, 0.62, 0.05, 0.48, std('#7a5330', 0.65), -0.58, 0.56, -0.05, true);
  for (const [lx, lz] of [[-0.25, -0.18], [0.25, -0.18], [-0.25, 0.18], [0.25, 0.18]]) {
    box(G, 0.05, 0.56, 0.05, std('#5a3b20', 0.72), -0.58 + lx, 0.28, -0.05 + lz, true);
  }
  const tea = buildTraDa();
  tea.position.set(-0.54, 0.585, -0.02);
  G.add(tea);

  // Standing lamp
  box(G, 0.04, 1.8, 0.04, std('#3a2a1e', 0.6), -1.75, 0.9, -1.8, true);
  const shade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.28, 0.26, 20),
    new THREE.MeshStandardMaterial({ color: '#f2c86b', emissive: '#e09d38', emissiveIntensity: 0.45 })
  );
  shade.position.set(-1.75, 1.85, -1.8);
  G.add(shade);

  return { group: G, update: () => {} };
}

// ---------- 2. Dark Neon Trading Floor + Animated 3D Trend Arrows ----------
function buildTradingFloorSet() {
  const G = new THREE.Group();
  const floorTex = makeGridFloorTex('#141923', 'rgba(77,195,255,0.22)', 10);
  box(G, 16, 0.1, 16, new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.35, metalness: 0.35 }), 0, -0.05, 0);
  box(G, 16, 5.2, 0.2, std('#0e131c', 0.7), 0, 2.5, -3.25);
  box(G, 0.2, 5.2, 16, std('#101622', 0.75), -6.2, 2.5, 0);
  box(G, 0.2, 5.2, 16, std('#101622', 0.75), 6.2, 2.5, 0);

  // Animated LED ticker canvas strips
  const tickerCanvas = document.createElement('canvas');
  tickerCanvas.width = 1024;
  tickerCanvas.height = 128;
  const tg = tickerCanvas.getContext('2d');
  const tickerTex = new THREE.CanvasTexture(tickerCanvas);
  tickerTex.colorSpace = THREE.SRGBColorSpace;
  const stripTop = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 0.65),
    new THREE.MeshBasicMaterial({ map: tickerTex })
  );
  stripTop.position.set(0, 3.38, -3.05);
  G.add(stripTop);
  const stripBot = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 0.48),
    new THREE.MeshBasicMaterial({ map: tickerTex })
  );
  stripBot.position.set(0, 0.72, -3.05);
  G.add(stripBot);

  // 10 glowing 3D vertical candlestick/bar pillars arranged in a semicircle
  const bars = [];
  for (let i = 0; i < 10; i++) {
    const x = -2.75 + i * 0.61;
    const z = -2.55 - Math.abs(i - 4.5) * 0.08;
    const isUp = i % 2 === 0;
    const col = isUp ? '#2ee58d' : '#ff4d5a';
    const mat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.55, roughness: 0.25 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.0, 0.24), mat);
    mesh.position.set(x, 0.5, z);
    G.add(mesh);
    bars.push({ mesh, phase: i * 0.75, base: 0.7 + (i % 3) * 0.45 });
  }

  // 4 bold animated 3D trend arrows flanking left & right
  const arrows = [];
  const slots = [
    [-1.78, -2.15, 0.0, 1.0],
    [-2.42, -2.45, 0.5, 0.8],
    [1.78, -2.15, 0.25, 1.0],
    [2.42, -2.45, 0.75, 0.8],
  ];
  for (const [ax, az, off, sc] of slots) {
    const a = make3DArrow('#2ee58d', sc);
    a.position.set(ax, 1.5, az);
    G.add(a);
    arrows.push({ obj: a, baseX: ax, baseZ: az, off });
  }

  const tickers = ['VN-INDEX', '1.573', 'HOSE 9.126 TỶ', 'BANK', 'BĐS', 'CK', 'XNK', 'USD 25.7K', 'VÀNG 3.580'];
  const update = (t, sc) => {
    const isDown = sc?.callout?.trend === 'down';
    const dir = isDown ? -1 : 1;
    const arrowHex = isDown ? '#ff4d5a' : '#2ee58d';

    // Update scrolling LED ticker texture
    tg.fillStyle = '#090e18';
    tg.fillRect(0, 0, 1024, 128);
    tg.strokeStyle = isDown ? 'rgba(255,77,90,0.55)' : 'rgba(46,229,141,0.55)';
    tg.lineWidth = 4;
    tg.beginPath();
    for (let x = 0; x <= 1024; x += 24) {
      const y = 64 + Math.sin(x * 0.03 + t * 2.4) * 26 * dir + Math.cos(x * 0.07 - t * 1.3) * 10;
      if (x === 0) tg.moveTo(x, y);
      else tg.lineTo(x, y);
    }
    tg.stroke();
    tg.font = `800 34px ${FONT_UI}`;
    const offset = -((t * 95) % 1024);
    for (let rep = 0; rep < 2; rep++) {
      let cx = offset + rep * 1024;
      tickers.forEach((lbl, idx) => {
        const up = isDown ? idx % 3 === 0 : idx % 3 !== 2;
        tg.fillStyle = up ? '#2ee58d' : '#ff5b4d';
        tg.fillText(`${up ? '▲' : '▼'} ${lbl}`, cx, 78);
        cx += 195;
      });
    }
    tickerTex.needsUpdate = true;

    // Pulse 3D pillars
    for (const b of bars) {
      const h = Math.max(0.35, b.base + Math.sin(t * 1.9 + b.phase) * 0.42);
      b.mesh.scale.y = h;
      b.mesh.position.y = h * 0.5;
    }

    // Glide 3D trend arrows continuously
    for (const ar of arrows) {
      const prog = ((t * 0.55 + ar.off) % 1.0);
      ar.obj.position.y = dir > 0 ? (0.85 + prog * 1.95) : (2.80 - prog * 1.95);
      ar.obj.rotation.z = dir > 0 ? 0 : Math.PI;
      ar.obj.rotation.y = Math.sin(t * 1.2 + ar.off * 6) * 0.25;
      ar.obj.userData.mat.color.set(arrowHex);
      ar.obj.userData.mat.emissive.set(arrowHex);
    }
  };
  return { group: G, update };
}

// ---------- 3. Grand Bank & Gold Vault + Orbiting Capital Flow Arrows ----------
function buildBankVaultSet() {
  const G = new THREE.Group();
  const marbleTex = makeGridFloorTex('#ddd3be', 'rgba(120,96,64,0.22)', 8);
  box(G, 16, 0.1, 16, new THREE.MeshStandardMaterial({ map: marbleTex, roughness: 0.3, metalness: 0.1 }), 0, -0.05, 0);
  box(G, 16, 5.2, 0.2, std('#1d4447', 0.72), 0, 2.5, -3.25);
  box(G, 16, 0.9, 0.26, std('#4a3423', 0.65), 0, 0.45, -3.22);
  box(G, 0.2, 5.2, 16, std('#193b3e', 0.75), -6.2, 2.5, 0);
  box(G, 0.2, 5.2, 16, std('#193b3e', 0.75), 6.2, 2.5, 0);

  // Neoclassical columns
  const colMat = std('#e8dfc9', 0.55);
  for (const cx of [-2.2, 2.45]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.22, 4.4, 20), colMat);
    col.position.set(cx, 2.2, -2.85);
    G.add(col);
    box(G, 0.55, 0.22, 0.55, colMat, cx, 0.11, -2.85);
    box(G, 0.55, 0.22, 0.55, colMat, cx, 4.25, -2.85);
  }

  // Giant rotating brushed-gold bank vault wheel door
  const vault = new THREE.Group();
  vault.position.set(1.58, 1.42, -2.96);
  const goldMat = std('#e6b84c', 0.28, 0.78);
  const steelMat = std('#7c8796', 0.35, 0.8);
  const disk = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 0.16, 32), steelMat);
  disk.rotation.x = Math.PI / 2;
  vault.add(disk);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.08, 12, 36), goldMat);
  vault.add(rim);
  const wheel = new THREE.Group();
  wheel.position.z = 0.14;
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.045, 10, 28), goldMat));
  for (let i = 0; i < 6; i++) {
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.92, 8), goldMat);
    sp.rotation.z = (i * Math.PI) / 3;
    wheel.add(sp);
  }
  vault.add(wheel);
  G.add(vault);

  // Gleaming stacked 3D gold bullion bars on left pedestal
  box(G, 0.92, 0.76, 0.62, std('#242b38', 0.45, 0.3), -1.48, 0.38, -1.65, true);
  const barMat = new THREE.MeshStandardMaterial({ color: '#ffd44d', emissive: '#996c0a', emissiveIntensity: 0.25, roughness: 0.2, metalness: 0.88 });
  const barPos = [
    [-1.70, 0.82, -1.65], [-1.48, 0.82, -1.65], [-1.26, 0.82, -1.65],
    [-1.59, 0.94, -1.65], [-1.37, 0.94, -1.65],
    [-1.48, 1.06, -1.65],
  ];
  for (const [bx, by, bz] of barPos) {
    box(G, 0.19, 0.10, 0.36, barMat, bx, by, bz, true);
  }

  // 3 orbiting golden capital-flow arrows
  const flowArrows = [];
  for (let i = 0; i < 3; i++) {
    const a = make3DArrow('#ffd400', 0.75);
    a.rotation.z = -Math.PI / 2;
    G.add(a);
    flowArrows.push({ obj: a, phase: (i * Math.PI * 2) / 3 });
  }

  const update = (t) => {
    wheel.rotation.z = t * 0.38;
    for (const fa of flowArrows) {
      const ang = t * 0.85 + fa.phase;
      fa.obj.position.set(Math.cos(ang) * 1.95, 1.55 + Math.sin(ang * 2) * 0.28, -2.35 + Math.sin(ang) * 0.35);
      fa.obj.rotation.z = Math.sin(ang) > 0 ? -Math.PI / 2 : Math.PI / 2;
    }
  };
  return { group: G, update };
}

// ---------- 4. Sunlit Container Seaport + Animated Cargo Ship + Maritime Arrows ----------
function buildSeaportTradeSet() {
  const G = new THREE.Group();
  // Concrete pier deck (z = -1.4..+4.5)
  box(G, 16, 0.16, 6.0, std('#8d939e', 0.85), 0, -0.08, 1.6);
  // Yellow-black hazard safety strip along quay edge
  const hazC = document.createElement('canvas');
  hazC.width = 256; hazC.height = 32;
  const hg = hazC.getContext('2d');
  hg.fillStyle = '#ffd400'; hg.fillRect(0, 0, 256, 32);
  hg.fillStyle = '#1b1d22';
  for (let x = -32; x < 288; x += 32) {
    hg.beginPath(); hg.moveTo(x, 32); hg.lineTo(x + 14, 32); hg.lineTo(x + 26, 0); hg.lineTo(x + 12, 0); hg.fill();
  }
  const hazTex = new THREE.CanvasTexture(hazC);
  hazTex.wrapS = THREE.RepeatWrapping; hazTex.repeat.set(8, 1);
  hazTex.colorSpace = THREE.SRGBColorSpace;
  box(G, 16, 0.02, 0.22, new THREE.MeshBasicMaterial({ map: hazTex }), 0, 0.01, -1.32);

  // Mooring bollards
  for (const bx of [-1.8, 0.4, 2.1]) {
    const bol = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.34, 12), std('#30353e', 0.5, 0.6));
    bol.position.set(bx, 0.17, -1.25);
    G.add(bol);
  }

  // Animated blue ocean plane (z = -1.4..-16)
  const seaTex = makeGridFloorTex('#13588f', 'rgba(135,215,255,0.20)', 12);
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 16),
    new THREE.MeshStandardMaterial({ map: seaTex, roughness: 0.22, metalness: 0.15 })
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, -0.35, -9.2);
  G.add(sea);

  // Coastal sky gradient backdrop
  const skyC = document.createElement('canvas');
  skyC.width = 64; skyC.height = 256;
  const sg = skyC.getContext('2d');
  const grad = sg.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#2a6ea8');
  grad.addColorStop(0.55, '#8ac6e8');
  grad.addColorStop(1.0, '#ffe0a8');
  sg.fillStyle = grad; sg.fillRect(0, 0, 64, 256);
  const skyTex = new THREE.CanvasTexture(skyC);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(34, 14), new THREE.MeshBasicMaterial({ map: skyTex }));
  sky.position.set(0, 5.2, -13.5);
  G.add(sky);

  // Stacked pier containers on side wings
  const cCols = ['#d63b30', '#ffd400', '#2b7de9', '#2ea86b', '#f07c2e'];
  for (let i = 0; i < 3; i++) {
    box(G, 1.35, 0.56, 0.65, std(cCols[i], 0.55), -2.65, 0.28 + i * 0.58, -0.75, true);
    box(G, 1.35, 0.56, 0.65, std(cCols[(i + 2) % cCols.length], 0.55), 2.65, 0.28 + i * 0.58, -0.85, true);
  }

  // Two tall yellow gantry cranes
  const craneMat = std('#f0b624', 0.45, 0.35);
  for (const [cx, cz, flip] of [[-2.35, -2.1, 1], [2.45, -2.55, -1]]) {
    box(G, 0.16, 4.2, 0.16, craneMat, cx - 0.35, 2.1, cz);
    box(G, 0.16, 4.2, 0.16, craneMat, cx + 0.35, 2.1, cz);
    box(G, 2.6, 0.18, 0.24, craneMat, cx + flip * 0.85, 3.65, cz);
    box(G, 0.9, 0.12, 0.14, craneMat, cx, 2.2, cz);
  }

  // Animated 3D Container Cargo Ship gliding across harbor
  const ship = new THREE.Group();
  ship.position.set(0, -0.15, -4.3);
  box(ship, 4.2, 0.55, 1.1, std('#9c2c26', 0.6), 0, 0.12, 0);
  box(ship, 4.24, 0.18, 1.12, std('#1f2630', 0.7), 0, -0.18, 0);
  box(ship, 0.75, 0.95, 0.88, std('#f4f6fa', 0.5), -1.35, 0.82, 0);
  box(ship, 0.52, 0.18, 0.90, std('#20334a', 0.35), -1.22, 1.02, 0);
  box(ship, 0.22, 0.55, 0.22, std('#d63b30', 0.55), -1.48, 1.48, 0);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 6; col++) {
      const cc = cCols[(row * 6 + col) % cCols.length];
      box(ship, 0.44, 0.24, 0.42, std(cc, 0.5), -0.65 + col * 0.48, 0.52 + row * 0.26, row % 2 === 0 ? -0.22 : 0.22);
    }
  }
  G.add(ship);

  // Glowing maritime route arrow chevrons gliding across water in front of ship
  const laneArrows = [];
  for (let i = 0; i < 5; i++) {
    const a = make3DArrow('#4dc3ff', 0.72);
    a.rotation.z = -Math.PI / 2;
    a.position.set(-3.2 + i * 1.6, 0.05, -2.55);
    G.add(a);
    laneArrows.push({ obj: a, off: i * 0.2 });
  }

  const update = (t) => {
    seaTex.offset.x = (t * 0.06) % 1;
    seaTex.offset.y = Math.sin(t * 0.6) * 0.03;
    const xPos = -3.4 + ((t * 0.38) % 6.8);
    ship.position.x = xPos;
    ship.position.y = -0.14 + Math.sin(t * 1.7) * 0.05;
    ship.rotation.z = Math.sin(t * 1.35) * 0.025;
    for (const la of laneArrows) {
      const p = (t * 0.35 + la.off) % 1.0;
      la.obj.position.x = -3.4 + p * 6.8;
      la.obj.position.y = 0.08 + Math.sin(t * 2.5 + la.off * 8) * 0.04;
    }
  };
  return { group: G, update };
}

// ---------- 5. World Trade Map Room + Animated Curved Glowing Trade Arrows ----------
const MAP_HUBS = {
  US: { x: 185, y: 205, label: 'MỸ (US)' },
  EU: { x: 500, y: 155, label: 'EU' },
  ME: { x: 585, y: 255, label: 'TRUNG ĐÔNG' },
  CN: { x: 755, y: 215, label: 'TRUNG QUỐC' },
  VN: { x: 785, y: 315, label: 'VIỆT NAM' },
  JP: { x: 865, y: 200, label: 'NHẬT BẢN' },
  SG: { x: 765, y: 385, label: 'SINGAPORE' },
};

function drawContinents(g) {
  g.fillStyle = '#1b3556';
  g.strokeStyle = '#3a78a8';
  g.lineWidth = 2.5;
  const poly = (pts) => {
    g.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
    g.closePath();
    g.fill();
    g.stroke();
  };
  // North America
  poly([[80, 95], [275, 90], [315, 165], [260, 260], [210, 295], [160, 260], [105, 195]]);
  // South America
  poly([[225, 315], [310, 345], [320, 445], [260, 520], [220, 465]]);
  // Europe
  poly([[440, 100], [565, 95], [575, 185], [450, 195], [420, 150]]);
  // Africa & Middle East
  poly([[445, 220], [575, 220], [615, 295], [565, 465], [495, 470], [455, 330]]);
  // Asia / China
  poly([[570, 95], [910, 105], [925, 240], [835, 320], [725, 330], [635, 275], [575, 200]]);
  // Australia
  poly([[805, 405], [935, 410], [945, 495], [820, 490]]);

  // Highlighted glowing Vietnam silhouette badge
  g.save();
  g.shadowColor = '#ffd400';
  g.shadowBlur = 18;
  g.fillStyle = '#d63b30';
  g.strokeStyle = '#ffd400';
  g.lineWidth = 3;
  poly([[772, 278], [798, 285], [802, 320], [790, 355], [774, 340], [778, 305]]);
  g.restore();
}

function quadPoint(p0, pc, p1, s) {
  const u = 1 - s;
  return {
    x: u * u * p0.x + 2 * u * s * pc.x + s * s * p1.x,
    y: u * u * p0.y + 2 * u * s * pc.y + s * s * p1.y,
    dx: 2 * u * (pc.x - p0.x) + 2 * s * (p1.x - pc.x),
    dy: 2 * u * (pc.y - p0.y) + 2 * s * (p1.y - pc.y),
  };
}

function buildWorldMapSet() {
  const G = new THREE.Group();
  const floorTex = makeGridFloorTex('#0c1424', 'rgba(77,195,255,0.20)', 10);
  box(G, 16, 0.1, 16, new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.4, metalness: 0.25 }), 0, -0.05, 0);
  box(G, 16, 5.2, 0.2, std('#080f1c', 0.8), 0, 2.5, -3.25);

  const mapCanvas = document.createElement('canvas');
  mapCanvas.width = 1024;
  mapCanvas.height = 576;
  const mg = mapCanvas.getContext('2d');
  const mapTex = new THREE.CanvasTexture(mapCanvas);
  mapTex.colorSpace = THREE.SRGBColorSpace;
  mapTex.anisotropy = 8;

  const mapScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(7.6, 4.3),
    new THREE.MeshBasicMaterial({ map: mapTex })
  );
  mapScreen.position.set(0, 1.92, -2.84);
  G.add(mapScreen);

  const defaultRoutes = [
    ['US', 'CN', '#ffd400', 'Đình chiến 6T'],
    ['CN', 'VN', '#7cf29c', 'Chuỗi cung ứng'],
    ['VN', 'US', '#4dc3ff', 'XNK Việt Nam'],
  ];

  const update = (t, sc) => {
    const routes = Array.isArray(sc?.map_routes) && sc.map_routes.length ? sc.map_routes : defaultRoutes;
    // Ocean backdrop + grid
    mg.fillStyle = '#09172b';
    mg.fillRect(0, 0, 1024, 576);
    mg.strokeStyle = 'rgba(77,195,255,0.14)';
    mg.lineWidth = 1.5;
    for (let x = 0; x <= 1024; x += 64) { mg.beginPath(); mg.moveTo(x, 0); mg.lineTo(x, 576); mg.stroke(); }
    for (let y = 0; y <= 576; y += 64) { mg.beginPath(); mg.moveTo(0, y); mg.lineTo(1024, y); mg.stroke(); }

    drawContinents(mg);

    const activeHubs = new Set(['VN', 'CN', 'US']);
    routes.forEach((r, idx) => {
      const from = MAP_HUBS[r[0]];
      const to = MAP_HUBS[r[1]];
      if (!from || !to) return;
      activeHubs.add(r[0]);
      activeHubs.add(r[1]);
      const color = r[2] || '#ffd400';
      const label = r[3] || '';

      // Graceful curved arc bending upward
      const midX = (from.x + to.x) * 0.5;
      const dist = Math.hypot(to.x - from.x, to.y - from.y);
      const lift = Math.min(185, dist * 0.34) * (idx % 2 === 0 ? -1 : -0.65);
      const pc = { x: midX, y: (from.y + to.y) * 0.5 + lift };

      // Soft outer glow arc
      mg.save();
      mg.strokeStyle = color;
      mg.globalAlpha = 0.28;
      mg.lineWidth = 14;
      mg.beginPath(); mg.moveTo(from.x, from.y); mg.quadraticCurveTo(pc.x, pc.y, to.x, to.y); mg.stroke();
      mg.restore();

      // Animated dashed flow line
      mg.save();
      mg.strokeStyle = color;
      mg.lineWidth = 6.5;
      mg.setLineDash([22, 16]);
      mg.lineDashOffset = -t * 82;
      mg.beginPath(); mg.moveTo(from.x, from.y); mg.quadraticCurveTo(pc.x, pc.y, to.x, to.y); mg.stroke();
      mg.restore();

      // Traveling glowing arrowhead & comet along Bezier curve
      for (const phaseOff of [0, 0.5]) {
        const p = (t * 0.48 + idx * 0.31 + phaseOff) % 1.0;
        const pt = quadPoint(from, pc, to, p);
        const ang = Math.atan2(pt.dy, pt.dx);
        mg.save();
        mg.translate(pt.x, pt.y);
        mg.rotate(ang);
        mg.shadowColor = color;
        mg.shadowBlur = 16;
        mg.fillStyle = '#ffffff';
        mg.beginPath();
        mg.moveTo(20, 0);
        mg.lineTo(-14, -12);
        mg.lineTo(-8, 0);
        mg.lineTo(-14, 12);
        mg.closePath();
        mg.fill();
        mg.strokeStyle = color;
        mg.lineWidth = 2.5;
        mg.stroke();
        mg.restore();
      }

      // Route label pill near arc apex
      if (label) {
        const mid = quadPoint(from, pc, to, 0.5);
        mg.font = `800 20px ${FONT_UI}`;
        const lw = mg.measureText(label).width + 24;
        mg.fillStyle = 'rgba(9,23,43,0.88)';
        mg.fillRect(mid.x - lw / 2, mid.y - 34, lw, 30);
        mg.strokeStyle = color;
        mg.lineWidth = 2;
        mg.strokeRect(mid.x - lw / 2, mid.y - 34, lw, 30);
        mg.fillStyle = color;
        mg.textAlign = 'center';
        mg.fillText(label, mid.x, mid.y - 12);
      }
    });

    // Pulsing radar hubs + crisp country labels
    activeHubs.forEach((code) => {
      const h = MAP_HUBS[code];
      if (!h) return;
      const pulse = (t * 1.1) % 1.0;
      const col = code === 'VN' ? '#ffd400' : '#4dc3ff';
      mg.save();
      mg.strokeStyle = col;
      mg.globalAlpha = Math.max(0, 1 - pulse);
      mg.lineWidth = 3;
      mg.beginPath();
      mg.arc(h.x, h.y, 12 + pulse * 34, 0, Math.PI * 2);
      mg.stroke();
      mg.restore();

      mg.fillStyle = col;
      mg.beginPath(); mg.arc(h.x, h.y, code === 'VN' ? 10 : 8, 0, Math.PI * 2); mg.fill();
      mg.fillStyle = '#ffffff';
      mg.font = `800 22px ${FONT_UI}`;
      mg.textAlign = 'center';
      mg.fillText(h.label, h.x, h.y + (code === 'CN' ? -18 : 32));
    });

    mapTex.needsUpdate = true;
  };
  return { group: G, update };
}

// ---------- 6. Golden Sunrise Saigon Skyline Rooftop (2027 Outlook) ----------
function buildOutlookCitySet() {
  const G = new THREE.Group();
  box(G, 14, 0.12, 6.2, std('#535966', 0.72), 0, -0.06, 1.5);
  // Glass balustrade railing
  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(14, 0.9, 0.05),
    new THREE.MeshStandardMaterial({ color: '#9ad5ff', transparent: true, opacity: 0.25, roughness: 0.1 })
  );
  glass.position.set(0, 0.45, -1.55);
  G.add(glass);
  box(G, 14, 0.06, 0.1, std('#d8dfe8', 0.3, 0.7), 0, 0.92, -1.55);

  // Sunrise sky gradient backdrop
  const skyC = document.createElement('canvas');
  skyC.width = 64; skyC.height = 256;
  const sg = skyC.getContext('2d');
  const grad = sg.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#1d2948');
  grad.addColorStop(0.45, '#8a4a5e');
  grad.addColorStop(0.75, '#e87a4a');
  grad.addColorStop(1.0, '#ffd47a');
  sg.fillStyle = grad; sg.fillRect(0, 0, 64, 256);
  const skyTex = new THREE.CanvasTexture(skyC);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(34, 15), new THREE.MeshBasicMaterial({ map: skyTex }));
  sky.position.set(0, 5.2, -10.5);
  G.add(sky);

  // Rising sun disc
  const sunDisc = new THREE.Mesh(
    new THREE.CircleGeometry(1.5, 32),
    new THREE.MeshBasicMaterial({ color: '#ffe58f' })
  );
  sunDisc.position.set(0.6, 2.35, -9.8);
  G.add(sunDisc);

  // Glowing window canvas texture for towers
  const winC = document.createElement('canvas');
  winC.width = 64; winC.height = 128;
  const wg = winC.getContext('2d');
  wg.fillStyle = '#1b2236'; wg.fillRect(0, 0, 64, 128);
  for (let y = 8; y < 122; y += 14) {
    for (let x = 8; x < 56; x += 14) {
      if ((x + y) % 28 !== 0) {
        wg.fillStyle = (x * y) % 5 === 0 ? '#ffd87a' : '#8ac6ff';
        wg.fillRect(x, y, 7, 8);
      }
    }
  }
  const winTex = new THREE.CanvasTexture(winC);
  winTex.wrapS = winTex.wrapT = THREE.RepeatWrapping;
  winTex.colorSpace = THREE.SRGBColorSpace;
  const towerMat = new THREE.MeshStandardMaterial({ map: winTex, emissive: '#ffbe66', emissiveIntensity: 0.25, roughness: 0.4 });

  // Stylized Saigon skyline (15 towers + tall Landmark-81-style spire)
  const layout = [
    [-4.6, 3.0, 0.75, -5.8], [-3.8, 4.1, 0.68, -6.2], [-3.0, 2.6, 0.72, -5.4],
    [-2.2, 4.4, 0.78, -6.4], [-1.4, 3.1, 0.65, -5.5], [-0.7, 2.8, 0.7, -5.8],
    [0.2, 3.4, 0.65, -6.2], [1.0, 2.9, 0.72, -5.6], [1.9, 4.2, 0.75, -6.4],
    [2.7, 3.0, 0.68, -5.5], [3.5, 3.9, 0.78, -6.0], [4.4, 2.8, 0.75, -5.7],
  ];
  for (const [tx, th, tw, tz] of layout) {
    box(G, tw, th, tw, towerMat, tx, th * 0.5 - 0.5, tz);
  }
  // Tall Landmark-81-inspired spire
  box(G, 0.86, 4.8, 0.86, towerMat, 1.45, 1.9, -7.2);
  box(G, 0.56, 6.2, 0.56, towerMat, 1.45, 2.6, -7.2);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.5, 8), std('#ffe194', 0.2, 0.8));
  spire.position.set(1.45, 6.45, -7.2);
  G.add(spire);

  // 16 floating golden bokeh motes + 4 rising upward chevron arrows
  const motes = [];
  for (let i = 0; i < 16; i++) {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 8, 6),
      new THREE.MeshBasicMaterial({ color: '#ffe58f', transparent: true, opacity: 0.78 })
    );
    m.position.set(-2.6 + (i * 0.35), 0.5 + (i % 4) * 0.8, -1.9 - (i % 3) * 0.4);
    G.add(m);
    motes.push({ obj: m, x0: m.position.x, yOff: i * 0.25 });
  }
  const riseArrows = [];
  for (let i = 0; i < 4; i++) {
    const a = make3DArrow('#ffd400', 0.62);
    a.position.set(-2.1 + i * 1.4, 1.2, -2.25);
    G.add(a);
    riseArrows.push({ obj: a, off: i * 0.25 });
  }

  const update = (t) => {
    sunDisc.position.y = 2.25 + Math.sin(t * 0.25) * 0.12;
    for (const m of motes) {
      const p = (t * 0.18 + m.yOff) % 1.0;
      m.obj.position.y = 0.25 + p * 3.6;
      m.obj.position.x = m.x0 + Math.sin(t * 0.9 + m.yOff * 6) * 0.14;
    }
    for (const ra of riseArrows) {
      const p = (t * 0.32 + ra.off) % 1.0;
      ra.obj.position.y = 0.7 + p * 2.4;
    }
  };
  return { group: G, update };
}

export function buildAllSets(scene) {
  const registry = {
    cafe: buildCafeSet(),
    trading_floor: buildTradingFloorSet(),
    bank_vault: buildBankVaultSet(),
    seaport_trade: buildSeaportTradeSet(),
    world_map: buildWorldMapSet(),
    outlook_city: buildOutlookCitySet(),
  };

  Object.entries(registry).forEach(([k, v]) => {
    v.group.visible = k === 'cafe';
    scene.add(v.group);
  });

  const setActive = (name) => {
    const target = registry[name] ? name : 'cafe';
    Object.entries(registry).forEach(([k, v]) => {
      v.group.visible = k === target;
    });
    return target;
  };

  const update = (name, t, sc) => {
    const key = registry[name] ? name : 'cafe';
    registry[key].update(t, sc);
  };

  return {
    names: Object.keys(registry),
    sets: registry,
    setActive,
    update,
  };
}
