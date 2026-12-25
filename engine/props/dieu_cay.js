// props/dieu_cay.js — Stylized 3D Vietnamese bamboo "điếu cày" prop (comedy/identity prop only).
// TikTok safety rule: NO smoke plumes, NO lighting/inhaling animations. Hold like a pointer stick
// or rest upright beside the iced-tea table.
import * as THREE from 'three';

const INK = '#2a1612';

function withInk(geo, mat, thickness = 0.008) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  const o = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide })
  );
  o.scale.set(1 + thickness * 18, 1 + thickness * 1.4, 1 + thickness * 18);
  m.add(o);
  return m;
}

function bambooTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const g = c.getContext('2d');
  // Warm aged golden-brown bamboo gradient
  const gr = g.createLinearGradient(0, 0, 256, 0);
  gr.addColorStop(0, '#a87d3d');
  gr.addColorStop(0.35, '#d8b46a');
  gr.addColorStop(0.7, '#c2964c');
  gr.addColorStop(1, '#8c6430');
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 512);
  // Subtle vertical fibers
  for (let i = 0; i < 180; i++) {
    const x = (i * 37) % 256;
    g.fillStyle = i % 2 === 0 ? 'rgba(85,55,20,0.12)' : 'rgba(255,235,180,0.10)';
    g.fillRect(x, 0, 2, 512);
  }
  // Darker patina near the bottom
  const pat = g.createLinearGradient(0, 320, 0, 512);
  pat.addColorStop(0, 'rgba(70,40,15,0)');
  pat.addColorStop(1, 'rgba(55,30,10,0.45)');
  g.fillStyle = pat;
  g.fillRect(0, 320, 256, 192);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * Builds a stylized bamboo điếu cày (~0.68 m tall, origin at the bottom base).
 * @param {object} opts
 * @param {number} [opts.height=0.68] - Total tube length in meters.
 * @param {number} [opts.radius=0.032] - Outer bamboo radius in meters.
 * @param {boolean} [opts.withStand=false] - Adds a subtle wooden rest block at base.
 */
export function buildDieuCay(opts = {}) {
  const height = opts.height ?? 0.68;
  const radius = opts.radius ?? 0.032;
  const group = new THREE.Group();
  group.name = 'dieu_cay';

  const bambooMat = new THREE.MeshStandardMaterial({
    map: bambooTexture(),
    roughness: 0.55,
    metalness: 0.04,
  });
  const nodeMat = new THREE.MeshStandardMaterial({
    color: '#6e4c23',
    roughness: 0.72,
    metalness: 0.0,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: '#d4a348',
    roughness: 0.35,
    metalness: 0.65,
  });
  const rimDarkMat = new THREE.MeshStandardMaterial({
    color: '#2d1c10',
    roughness: 0.8,
  });

  // Main bamboo tube (origin at y = 0)
  const tubeGeo = new THREE.CylinderGeometry(radius * 0.96, radius * 1.04, height, 20);
  const tube = withInk(tubeGeo, bambooMat, 0.008);
  tube.position.y = height / 2;
  group.add(tube);

  // Dark mouth opening at top
  const mouth = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.72, radius * 0.72, 0.02, 16),
    rimDarkMat
  );
  mouth.position.y = height - 0.006;
  group.add(mouth);

  // Decorative bamboo nodes along the shaft
  for (const frac of [0.14, 0.44, 0.76]) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 1.05, 0.007, 8, 24),
      nodeMat
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = height * frac;
    ring.castShadow = true;
    group.add(ring);
  }

  // Bottom wooden plug / collar
  const foot = withInk(
    new THREE.CylinderGeometry(radius * 1.08, radius * 1.12, 0.055, 20),
    nodeMat,
    0.007
  );
  foot.position.y = 0.0275;
  group.add(foot);

  // Side bowl stem ("nõ điếu") mounted low on the tube (decorative, no smoke)
  const stem = new THREE.Group();
  stem.position.set(radius * 0.9, height * 0.23, 0);
  stem.rotation.z = -0.78;
  const stemTube = withInk(
    new THREE.CylinderGeometry(0.011, 0.013, 0.13, 12),
    nodeMat,
    0.012
  );
  stemTube.position.y = 0.065;
  stem.add(stemTube);
  const bowl = withInk(
    new THREE.CylinderGeometry(0.024, 0.015, 0.036, 16),
    brassMat,
    0.012
  );
  bowl.position.y = 0.14;
  stem.add(bowl);
  group.add(stem);

  // Optional simple wooden floor stand (when parked beside the table)
  if (opts.withStand) {
    const stand = withInk(
      new THREE.BoxGeometry(radius * 4.2, 0.035, radius * 3.4),
      nodeMat,
      0.005
    );
    stand.position.y = 0.0175;
    group.add(stand);
  }

  return group;
}

/**
 * Builds a casual Vietnamese iced tea glass ("trà đá") for tabletop authenticity.
 */
export function buildTraDa() {
  const g = new THREE.Group();
  g.name = 'tra_da';
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.033, 0.11, 16),
    new THREE.MeshStandardMaterial({
      color: '#e8f4f0',
      transparent: true,
      opacity: 0.48,
      roughness: 0.15,
    })
  );
  glass.position.y = 0.055;
  g.add(glass);

  const tea = new THREE.Mesh(
    new THREE.CylinderGeometry(0.037, 0.030, 0.082, 16),
    new THREE.MeshStandardMaterial({ color: '#c4832b', roughness: 0.25 })
  );
  tea.position.y = 0.046;
  g.add(tea);

  const straw = new THREE.Mesh(
    new THREE.CylinderGeometry(0.004, 0.004, 0.15, 8),
    new THREE.MeshStandardMaterial({ color: '#e5483a', roughness: 0.5 })
  );
  straw.position.set(0.012, 0.095, 0);
  straw.rotation.z = -0.18;
  g.add(straw);
  return g;
}
