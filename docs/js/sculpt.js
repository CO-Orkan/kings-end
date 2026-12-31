// Toutes les sculptures, modelées par le code : douze figures, le décor, les motifs de cartes.
import * as THREE from '../vendor/three.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;
const bump = (x, y, cx, cy, sx, sy) => Math.exp(-(((x - cx) / sx) ** 2) - ((y - cy) / sy) ** 2);

/** Assemble des morceaux en une seule géométrie ; `ink` = [ton, aplat, finesse]. */
class Kit {
  parts = [];
  add(geo, { at = [0, 0, 0], rot = [0, 0, 0], scale = 1, tone = 0, spot = 0, fine = 13 } = {}) {
    if (Array.isArray(geo)) { for (const g of geo) this.add(g, arguments[1]); return this; }
    const s = typeof scale === 'number' ? [scale, scale, scale] : scale;
    const m = new THREE.Matrix4().compose(V(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), V(...s));
    this.parts.push({ geo: geo.clone().applyMatrix4(m), ink: [tone, spot, fine] });
    return this;
  }
  build() {
    let nv = 0, ni = 0;
    for (const { geo } of this.parts) { nv += geo.attributes.position.count; ni += (geo.index ?? geo.attributes.position).count; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), ink = new Float32Array(nv * 3), idx = new Uint32Array(ni);
    let v = 0, i = 0;
    for (const { geo, ink: k } of this.parts) {
      const n = geo.attributes.position.count;
      pos.set(geo.attributes.position.array, v * 3);
      nor.set(geo.attributes.normal.array, v * 3);
      for (let j = 0; j < n; j++) ink.set(k, (v + j) * 3);
      const c = (geo.index ?? geo.attributes.position).count;
      for (let j = 0; j < c; j++) idx[i++] = v + (geo.index ? geo.index.getX(j) : j);
      v += n;
      geo.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('aInk', new THREE.BufferAttribute(ink, 3));
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    return out;
  }
}

// --- Primitives --------------------------------------------------------------

function deform(geo, fn) {
  const p = geo.attributes.position, v = V(0, 0, 0);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); fn(v); p.setXYZ(i, v.x, v.y, v.z); }
  geo.computeVertexNormals();
  return geo;
}
const ball = (r, w = 28, h = 20) => new THREE.SphereGeometry(r, w, h, -Math.PI / 2);
const ring = (R, r, seg = 64) => new THREE.TorusGeometry(R, r, 12, seg).rotateX(Math.PI / 2);
const cone = (r, h, seg = 20) => new THREE.ConeGeometry(r, h, seg);
const rod = (r1, r2, h, seg = 18) => new THREE.CylinderGeometry(r1, r2, h, seg);
const gem = (r) => new THREE.OctahedronGeometry(r, 0);

/** Pièce tournée, profil [rayon, hauteur] lissé, avec plis de tissu en option. */
function turned(profile, { folds = 0, count = 11, flat = 1, seg = 132, smooth = true, base = -9, span = 1, half = false } = {}) {
  let pts = profile.map(([x, y]) => new THREE.Vector2(x, y));
  if (smooth) pts = new THREE.SplineCurve(pts).getPoints(profile.length * 9).map((p) => (p.x = Math.max(p.x, 0.001), p));
  const g = half ? new THREE.LatheGeometry(pts, seg, Math.PI / 2, Math.PI) : new THREE.LatheGeometry(pts, seg, Math.PI);
  return deform(g, (v) => {
    if (folds) {
      const a = Math.atan2(v.x, v.z), k = THREE.MathUtils.clamp((base - v.y) / span, 0, 1);
      const f = 1 + folds * k * (Math.sin(a * count) * 0.7 + Math.sin(a * (count * 2 - 5) + 1.3) * 0.3);
      v.x *= f; v.z *= f;
    }
    v.z *= flat;
  });
}

/** Tube effilé le long de points. `taper(t)` multiplie le rayon. */
function limb(points, r, taper = () => 1, seg = 40, sides = 14) {
  const path = new THREE.CatmullRomCurve3(points.map((p) => V(...p)));
  const g = new THREE.TubeGeometry(path, seg, r, sides);
  const p = g.attributes.position, v = V(0, 0, 0);
  for (let i = 0; i <= seg; i++) {
    const c = path.getPointAt(i / seg), k = Math.max(taper(i / seg), 0.01);
    for (let j = 0; j <= sides; j++) {
      const n = i * (sides + 1) + j;
      v.fromBufferAttribute(p, n).sub(c).multiplyScalar(k).add(c);
      p.setXYZ(n, v.x, v.y, v.z);
    }
  }
  g.computeVertexNormals();
  return g;
}
const point = (t) => 1 - t ** 2.2;
const strand = (t) => Math.sin(Math.PI * Math.min(1, t * 0.75 + 0.25)) ** 0.8;

// --- Enseignes ---------------------------------------------------------------

const extrude = (shape, depth) => new THREE.ExtrudeGeometry(shape, {
  depth, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.1, bevelSegments: 5, curveSegments: 28,
}).translate(0, 0, -depth / 2);

function stem(depth) {
  const s = new THREE.Shape();
  s.moveTo(-0.05, 0.05); s.quadraticCurveTo(-0.06, -0.6, -0.32, -0.85);
  s.lineTo(0.32, -0.85); s.quadraticCurveTo(0.06, -0.6, 0.05, 0.05);
  return extrude(s, depth);
}
function heartShape(flip = 1) {
  const s = new THREE.Shape(), y = (n) => n * flip;
  s.moveTo(0, y(-0.88));
  s.bezierCurveTo(-0.3, y(-0.45), -0.88, y(-0.1), -0.84, y(0.36));
  s.bezierCurveTo(-0.8, y(0.86), -0.14, y(0.9), 0, y(0.42));
  s.bezierCurveTo(0.14, y(0.9), 0.8, y(0.86), 0.84, y(0.36));
  s.bezierCurveTo(0.88, y(-0.1), 0.3, y(-0.45), 0, y(-0.88));
  return s;
}
/** Volume d'une enseigne, inscrit dans environ [-1, 1]. */
export function emblem(suit, depth = 0.22) {
  if (suit === 'H') return [extrude(heartShape(), depth)];
  if (suit === 'S') return [extrude(heartShape(-1), depth).translate(0, 0.12, 0), stem(depth * 0.7)];
  if (suit === 'C') {
    const disc = () => new THREE.Shape().absarc(0, 0, 0.36, 0, TAU);
    return [[0, 0.47], [-0.46, -0.12], [0.46, -0.12]].map(([x, y]) => extrude(disc(), depth).translate(x, y, 0))
      .concat(extrude(new THREE.Shape().absarc(0, 0, 0.12, 0, TAU), depth * 0.8).translate(0, 0.05, 0), stem(depth * 0.7));
  }
  return [extrude(diamondShape(), depth)];
}
function diamondShape() {
  const s = new THREE.Shape();
  s.moveTo(0, 0.95);
  s.quadraticCurveTo(0.24, 0.32, 0.7, 0); s.quadraticCurveTo(0.24, -0.32, 0, -0.95);
  s.quadraticCurveTo(-0.24, -0.32, -0.7, 0); s.quadraticCurveTo(-0.24, 0.32, 0, 0.95);
  return s;
}

// --- Têtes -------------------------------------------------------------------

/** Tête centrée sur l'origine, regard vers +z. */
function head(k, { jaw = 0.2, nose = 1, brow = 1, long = 1, cheek = 1, spot = 0, stern = 0.12 } = {}) {
  const S = [0.52, 0.68 * long, 0.58];
  const g = deform(new THREE.SphereGeometry(1, 120, 96, -Math.PI / 2), (v) => {
    const { x, y } = v, f = Math.max(0, v.z) ** 0.5;
    let z = 0;
    z += nose * (0.3 * bump(x, y, 0, -0.14, 0.12, 0.13) + 0.2 * bump(x, y, 0, 0.06, 0.085, 0.24) + 0.07 * bump(Math.abs(x), y, 0.12, -0.2, 0.07, 0.07));
    z += brow * 0.13 * bump(Math.abs(x), y - Math.abs(x) * stern, 0.3, 0.25, 0.26, 0.07);
    z -= 0.2 * bump(Math.abs(x), y, 0.33, 0.08, 0.19, 0.12);
    z += cheek * 0.08 * bump(Math.abs(x), y, 0.46, -0.16, 0.18, 0.16);
    z += 0.1 * bump(x, y, 0, -0.41, 0.2, 0.045) + 0.1 * bump(x, y, 0, -0.52, 0.15, 0.05) - 0.07 * bump(x, y, 0, -0.465, 0.24, 0.022);
    z += 0.13 * bump(x, y, 0, -0.78, 0.2, 0.13);
    v.z += z * f;
    v.x *= 1 - jaw * Math.max(0, -y) ** 1.3;
    v.set(v.x * S[0], v.y * S[1], v.z * S[2]);
  });
  k.add(g, { spot, tone: -0.12, fine: 17 });
  for (const s of [-1, 1]) {
    k.add(ball(0.088), { at: [s * 0.172, 0.05 * long, 0.462], tone: 1 });
    k.add(limb([[s * 0.075, 0.045, 0.52], [s * 0.17, 0.118 * long, 0.545], [s * 0.285, 0.05, 0.47]], 0.024, (t) => Math.sin(t * 3.14) + 0.25), { tone: 0.1 });
    k.add(ball(0.12), { at: [s * 0.52, 0, 0], scale: [0.45, 1, 0.7] });
  }
}

function beard(k, { n = 15, length = 1, curl = 0.2, spread = 1, tone = 0.12, spot = 0 }) {
  for (let row = 0; row < 2; row++) for (let i = 0; i < n; i++) {
    const a = ((i + row * 0.5) / (n - 1) - 0.5) * 2.5, x = Math.sin(a), z = Math.cos(a);
    const mid = Math.cos(a * 0.8), L = length * (0.35 + 0.75 * mid) * (row ? 0.75 : 1), out = row * 0.07;
    k.add(limb([
      [x * 0.44, -0.24 - 0.14 * mid, z * 0.44 + out],
      [x * 0.47 * spread, -0.55 - L * 0.2, z * 0.52 + out + 0.14],
      [x * 0.36 * spread + Math.sin(i * 2.4) * curl * 0.3, -0.6 - L * 0.62, z * 0.46 + 0.34 + out],
      [x * 0.2 * spread + Math.sin(i * 1.7) * curl, -0.62 - L, z * 0.3 + 0.56],
    ], 0.085, strand, 22, 8), { tone, spot, fine: 20 });
  }
  for (const s of [-1, 1]) k.add(limb([[s * 0.02, -0.24, 0.65], [s * 0.2, -0.29, 0.62], [s * 0.4, -0.42, 0.47], [s * 0.52, -0.36, 0.42]], 0.065, (t) => 1.05 - t, 22, 8), { tone, spot, fine: 20 });
}

function locks(k, { n = 9, length = 1.1, wave = 0.12, r = 0.13, tone = 0.2, spot = 0 }) {
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const a = 0.2 + (i / n) * 1.5, x = Math.cos(a) * 0.55 * s, z = 0.22 - Math.sin(a) * 0.62;
    k.add(limb([
      [x * 0.75, 0.52, z * 0.7], [x * 1.06, 0.12, z], [x * 1.12 + wave * Math.sin(i * 1.9), -0.4, z],
      [x * 1.3 + wave * Math.sin(i * 2.7), -0.5 - length * 0.55, z + 0.1], [x * 1.2, -0.5 - length * (0.75 + (i % 3) * 0.1), z + 0.12],
    ], r, strand, 26, 8), { tone, spot, fine: 18 });
  }
  k.add(ball(0.6), { at: [0, 0.16, -0.12], scale: [1, 1.06, 1], tone, spot, fine: 18 });
}

// --- Coiffes : une par figure ------------------------------------------------

function feather(k, base, tip, { r = 0.13, spot = 1, bend = 0.4 } = {}) {
  const mid = [(base[0] + tip[0]) / 2 + bend * 0.4, (base[1] + tip[1]) / 2 + bend, (base[2] + tip[2]) / 2];
  k.add(limb([base, mid, tip], r, (t) => Math.sin(Math.PI * (0.12 + t * 0.86)) ** 0.7 * (1 + 0.16 * Math.sin(t * 60)), 90, 10), { spot, fine: 20 });
}
function crownBand(k, y, R, h, o = {}) {
  k.add(turned([[R, 0], [R * 1.04, h * 0.5], [R * 1.1, h]], { smooth: false }), { at: [0, y, 0], ...o });
  k.add(ring(R * 1.02, 0.045), { at: [0, y, 0], spot: 1 });
  k.add(ring(R * 1.11, 0.04), { at: [0, y + h, 0], spot: 1 });
}

const HEADGEAR = {
  // Valets : jeunes, chacun son couvre-chef.
  H11(k) {
    locks(k, { n: 7, length: 0.25, r: 0.14 });
    k.add(deform(ball(0.8, 48, 30), (v) => { v.y *= 0.36; v.x += v.y * 0.5; }), { at: [0.14, 0.58, -0.04], rot: [0.1, 0, -0.22], spot: 1 });
    k.add(ring(0.55, 0.075), { at: [0.02, 0.4, 0], rot: [0.08, 0, -0.12], tone: 0.2 });
    feather(k, [-0.42, 0.5, 0.3], [0.95, 1.42, -0.5], { r: 0.17, spot: 0, bend: 0.62 });
    k.add(emblem('H'), { at: [-0.42, 0.5, 0.42], scale: 0.15, rot: [0, -0.6, 0], spot: 1 });
  },
  D11(k) {
    for (let i = 0; i < 5; i++) k.add(limb(Array.from({ length: 9 }, (_, j) => {
      const a = (j / 8) * TAU; return [Math.cos(a) * (0.6 - i * 0.055), 0.36 + i * 0.13 + Math.sin(a + i * 1.7) * 0.1, Math.sin(a) * (0.62 - i * 0.055)];
    }), 0.15 - i * 0.008, () => 1, 70, 10), { spot: i % 2 });
    k.add(ball(0.42), { at: [0, 0.84, 0], scale: [1, 0.7, 1] });
    k.add(gem(0.2), { at: [0, 0.6, 0.72], scale: [0.8, 1.2, 0.6], spot: 1 });
    feather(k, [0, 0.72, 0.62], [0.1, 1.7, 0.2], { r: 0.1, bend: 0.1 });
    for (const s of [-1, 1]) k.add(gem(0.11), { at: [s * 0.58, -0.26, 0.05], scale: [0.7, 1.5, 0.7], spot: 1 });
  },
  C11(k) {
    k.add(deform(ball(0.76, 60, 44), (v) => { if (v.z > 0.1) v.z = 0.1 + (v.z - 0.1) * 0.25; v.y = v.y * 1.12 + Math.max(0, -v.z) * 0.12; }), { at: [0, 0.06, -0.16], spot: 1, tone: 0.1 });
    k.add(new THREE.TorusGeometry(0.62, 0.09, 12, 60), { at: [0, 0.05, 0.05], scale: [0.95, 1.18, 1], spot: 1 });
    for (const s of [-1, 1]) {
      k.add(limb([[s * 0.42, 0.55, -0.05], [s * 0.8, 0.82, 0], [s * 0.86, 1.25, 0.12], [s * 0.6, 1.55, 0.2]], 0.13, point), { tone: 0.05, fine: 24 });
      for (let i = 0; i < 4; i++) leaf(k, [s * (0.2 + i * 0.14), 0.78 - i * 0.12, 0.2], [0.3, 0, -s * (0.4 + i * 0.4)], 0.24, 0);
    }
  },
  S11(k) {
    const helm = k; k = new Kit();
    k.add(turned([[0.02, 0.86], [0.3, 0.8], [0.56, 0.52], [0.63, 0.2], [0.64, 0.02], [0.9, -0.14]], { flat: 1.12 }), { at: [0, 0.06, -0.06], tone: 0.05 });
    k.add(turned([[0.64, 0.24], [0.71, 0.3], [0.72, 0.4], [0.62, 0.52]], { flat: 1.15 }), { at: [0, 0.02, 0.06], rot: [-0.22, 0, 0], spot: 1 });
    k.add(limb([[0, 0.4, 0.68], [0, 0.88, 0.45], [0, 0.98, -0.1], [0, 0.5, -0.8]], 0.05), { spot: 1 });
    k.add(cone(0.07, 0.6), { at: [0, 1.2, -0.05] });
    feather(k, [0, 1.0, -0.2], [0, 0.5, -1.5], { r: 0.2, spot: 1, bend: 0.5 });
    k.add(turned([[0.52, 0], [0.6, -0.25], [0.5, -0.5]], { flat: 1.1 }), { at: [0, -0.62, 0.02], tone: 0.05 });
    const up = new THREE.Matrix4().makeRotationX(-0.16).setPosition(0, 0.17, 0);
    for (const p of k.parts) helm.parts.push({ geo: p.geo.applyMatrix4(up), ink: p.ink });
  },
  // Dames : silhouettes hautes.
  H12(k) {
    for (const s of [-1, 1]) {
      k.add(limb([[s * 0.08, 0.36, 0.12], [s * 0.44, 0.6, 0.06], [s * 0.85, 1.12, -0.05], [s * 0.72, 1.62, -0.08]], 0.33, (t) => 1.05 - t * 0.72, 50, 18), { spot: 1 });
      for (let i = 1; i < 6; i++) k.add(ball(0.055), { at: [s * (0.18 + i * 0.115), 0.62 + i * 0.13 - (i < 2 ? 0.06 : 0), 0.36 - i * 0.012] });
      k.add(limb([[s * 0.5, 0.35, 0.1], [s * 0.66, -0.2, 0.05], [s * 0.72, -0.9, 0]], 0.17, strand), { tone: 0.1 });
      k.add(ball(0.09), { at: [s * 0.72, 1.7, -0.08] });
    }
    k.add(ball(0.56), { at: [0, 0.14, -0.14], tone: 0.2 });
    k.add(emblem('H'), { at: [0, 0.62, 0.5], scale: 0.2, spot: 1 });
  },
  D12(k) {
    k.add(ball(0.57), { at: [0, 0.12, -0.12], tone: 0.2 });
    for (const [s, r, n] of [[1, 0.6, 9]]) for (let i = 0; i < n; i++) {
      const a = ((i / (n - 1)) - 0.5) * 2.5 * s, L = 1.15 - Math.abs(a) * 0.35;
      k.add(gem(0.5), { at: [Math.sin(a) * (r + L * 0.36), 0.3 + Math.cos(a) * (r * 0.5 + L * 0.42), -0.12], rot: [0, 0, -a], scale: [0.26, L, 0.26], spot: i % 2 });
    }
    crownBand(k, 0.34, 0.54, 0.16);
    k.add(gem(0.16), { at: [0, 0.44, 0.62], scale: [0.8, 1.3, 0.6], spot: 1 });
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.add(gem(0.08), { at: [s * 0.57, -0.18 - i * 0.17, 0.05], scale: [0.7, 1.1, 0.7], spot: 1 });
  },
  C12(k) {
    locks(k, { n: 9, length: 1.35, wave: 0.2, r: 0.12, tone: 0.1 });
    for (let i = 0; i < 17; i++) { const a = (i / 17) * TAU; leaf(k, [Math.sin(a) * 0.6, 0.42 + (i % 2) * 0.07, Math.cos(a) * 0.62 - 0.03], [-0.5, a, (i % 2 ? 1 : -1) * 0.5], 0.36, i % 3 ? 1 : 0); }
    for (const s of [-1, 1]) branch(k, [[s * 0.25, 0.55, 0], [s * 0.42, 1.0, -0.05], [s * 0.4, 1.45, 0], [s * 0.62, 1.85, 0.05]], 0.085, s, 5);
    k.add(emblem('C'), { at: [0, 0.68, 0.56], scale: 0.22, spot: 1 });
  },
  S12(k) {
    k.add(ball(0.6), { at: [0, 0.1, -0.12], tone: 0.4 });
    k.add(turned([[0.6, 0.4], [0.7, -0.1], [0.86, -0.75], [0.98, -1.1]], { folds: 0.07, count: 13, base: 0.4, span: 1 }), { at: [0, 0, -0.28], scale: [1, 1, 0.75], tone: 0.3 });
    k.add(new THREE.TorusGeometry(0.8, 0.045, 10, 80), { at: [0, 0.2, -0.36], spot: 1 });
    for (let i = 0; i < 15; i++) {
      const a = ((i / 14) - 0.5) * 3.7, L = i % 2 ? 0.55 : 0.95;
      k.add(cone(0.085, L, 4), { at: [Math.sin(a) * (0.84 + L / 2), 0.2 + Math.cos(a) * (0.84 + L / 2), -0.36], rot: [0, 0, -a], scale: [1, 1, 0.5], spot: i % 2 });
    }
    crownBand(k, 0.36, 0.55, 0.13);
    for (let i = 0; i < 7; i++) { const a = ((i / 6) - 0.5) * 2.2; k.add(cone(0.07, 0.36, 4), { at: [Math.sin(a) * 0.6, 0.66, Math.cos(a) * 0.6] }); }
  },
  // Rois : couronnes massives et barbes.
  H13(k) {
    locks(k, { n: 8, length: 0.5, r: 0.15 });
    beard(k, { n: 13, length: 0.8, curl: 0.16 });
    crownBand(k, 0.3, 0.6, 0.24, { tone: -0.05 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU, x = Math.sin(a), z = Math.cos(a);
      k.add(limb([[x * 0.66, 0.5, z * 0.66], [x * 0.86, 0.9, z * 0.86], [x * 0.5, 1.22, z * 0.5], [0, 1.12, 0]], 0.06), { spot: 0 });
      k.add(emblem('H'), { at: [x * 0.7, 0.72, z * 0.7], rot: [0, a, 0], scale: 0.17, spot: 1 });
    }
    k.add(ball(0.5), { at: [0, 0.68, 0], scale: [1.06, 0.95, 1.06], spot: 1, tone: 0.1 });
    k.add(emblem('H', 0.4), { at: [0, 1.44, 0], scale: 0.32, spot: 1 });
  },
  D13(k) {
    locks(k, { n: 7, length: 0.35, r: 0.13 });
    for (let r = 0; r < 4; r++) for (let i = 0; i < 7 - r; i++) {
      const w = (i - (6 - r) / 2); k.add(gem(0.15), { at: [w * 0.155, -0.52 - r * 0.24, 0.5 - Math.abs(w) * 0.07 + 0.03 * r], scale: [0.72, 1.25, 0.7], spot: (i + r) % 2 });
    }
    for (const s of [-1, 1]) k.add(limb([[0, -0.25, 0.65], [s * 0.24, -0.29, 0.6], [s * 0.55, -0.12, 0.42]], 0.06, (t) => 1.05 - t), { tone: 0.2 });
    crownBand(k, 0.3, 0.6, 0.2);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU, L = i % 2 ? 0.8 : 1.15;
      k.add(gem(0.5), { at: [Math.sin(a) * 0.68, 0.46 + L * 0.42, Math.cos(a) * 0.68], rot: [Math.cos(a) * 0.2, 0, -Math.sin(a) * 0.2], scale: [0.34, L, 0.34], spot: i % 2 });
    }
    k.add(gem(0.5), { at: [0, 1.2, 0], scale: [0.5, 1.5, 0.5], spot: 1 });
  },
  C13(k) {
    locks(k, { n: 9, length: 0.9, wave: 0.2, r: 0.14, tone: 0.15 });
    beard(k, { n: 15, length: 1.15, curl: 0.34, spread: 1.15 });
    for (const s of [-1, 1]) {
      branch(k, [[s * 0.28, 0.45, 0.05], [s * 0.85, 0.75, 0], [s * 1.35, 1.2, 0.05], [s * 1.3, 1.95, 0.2]], 0.15, s, 5, 1.5);
      for (let i = 0; i < 5; i++) leaf(k, [s * (0.1 + i * 0.12), 0.56 - i * 0.06, 0.48 - i * 0.09], [-0.4, s * 0.3 * i, -s * (0.3 + i * 0.35)], 0.36, i % 2);
    }
    k.add(ring(0.57, 0.08), { at: [0, 0.4, 0], tone: 0.1 });
    k.add(emblem('C'), { at: [0, 0.66, 0.6], scale: 0.24, spot: 1 });
  },
  S13(k) {
    k.add(turned([[0.02, 0.8], [0.34, 0.74], [0.6, 0.44], [0.64, 0.1], [0.62, -0.3], [0.66, -0.62]], { flat: 1 }), { at: [0, 0.04, -0.3], tone: 0.15 });
    beard(k, { n: 11, length: 1.3, curl: 0.04, spread: 0.8, tone: 0.28 });
    crownBand(k, 0.3, 0.7, 0.22, { spot: 1 });
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * TAU, L = i % 2 ? 0.55 : i === 0 ? 1.35 : 1;
      k.add(cone(0.13, L, 4), { at: [Math.sin(a) * 0.76, 0.5 + L / 2, Math.cos(a) * 0.76], rot: [Math.cos(a) * 0.12, a, -Math.sin(a) * 0.12], tone: 0.05 });
    }
    k.add(emblem('S'), { at: [0, 0.5, 0.78], scale: 0.2, spot: 1 });
  },
};

function leaf(k, at, rot, size, spot) {
  const g = deform(ball(0.5, 14, 16), (v) => { const t = v.y + 0.5; v.x *= 0.62 * (1.25 - t * 0.7); v.z = v.z * 0.16 + v.x * v.x * 0.5; v.y += 0.4; });
  k.add(g, { at, rot, scale: size, spot, fine: 30 });
}
function branch(k, pts, r, side, tines, size = 1) {
  k.add(limb(pts, r, (t) => 1.05 - t * 0.8, 50, 10), { fine: 24 });
  const path = new THREE.CatmullRomCurve3(pts.map((p) => V(...p)));
  for (let i = 0; i < tines; i++) {
    const p = path.getPoint(0.28 + i * 0.15), d = i % 2 ? -side * 0.6 : side, L = (0.5 - i * 0.04) * size;
    k.add(limb([[p.x, p.y, p.z], [p.x + d * 0.2 * size, p.y + L * 0.45, p.z + 0.08], [p.x + d * 0.17 * size, p.y + L, p.z + 0.14]], r * 0.62, point, 20, 8), { fine: 24 });
  }
}

// --- Corps et attributs ------------------------------------------------------

function hand(k, at, spot = 0) {
  k.add(ball(0.17), { at, scale: [1, 1.05, 0.95], spot, fine: 20 });
  for (let i = 0; i < 4; i++) k.add(ball(0.075, 12, 10), { at: [at[0], at[1] + 0.12 - i * 0.08, at[2] + 0.14], scale: [1.7, 0.62, 1], spot, fine: 20 });
}
function arm(k, s, w, to, { spot = 1, bulk = 1 } = {}) {
  const sh = [s * 0.92 * w, 0.62, 0], el = [s * (1.22 * w + 0.1), -0.32, 0.34];
  k.add(limb([sh, [s * (1.14 * w + 0.06), 0.2, 0.08], el, [(el[0] + to[0]) / 2, (el[1] + to[1]) / 2 - 0.06, 0.8], [to[0], to[1], to[2] - 0.12]], 0.29 * bulk, (t) => 1.08 - t * 0.5 + 0.12 * Math.sin(t * 26) * (1 - t), 60, 18), { spot });
  const d = V(to[0] - el[0], to[1] - el[1], to[2] - el[2]).normalize();
  const q = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d));
  k.add(ring(0.19 * bulk, 0.07, 28), { at: [to[0] - d.x * 0.22, to[1] - d.y * 0.22, to[2] - d.z * 0.22], rot: [q.x, q.y, q.z] });
}

const shaft = (k, x, z, y0, y1, r = 0.055, o = {}) => k.add(rod(r, r, y1 - y0), { at: [x, (y0 + y1) / 2, z], tone: 0.15, ...o });

const WEAPONS = {
  H11(k, x, z) { shaft(k, x, z, -1.7, 2.3); k.add(emblem('H', 0.12), { at: [x, 2.62, z], scale: 0.4, spot: 1 }); k.add(cone(0.1, 0.5, 4), { at: [x, 3.2, z] }); k.add(ring(0.1, 0.05, 24), { at: [x, 2.2, z] });
    k.add(limb([[x, 2.15, z], [x + 0.35, 1.9, z], [x + 0.25, 1.5, z + 0.1], [x + 0.6, 1.2, z]], 0.09, (t) => 1.1 - t * 0.5), { spot: 1 }); },
  D11(k, x, z) { shaft(k, x, z, -1.7, 2.2); k.add(gem(0.45), { at: [x, 2.72, z], scale: [0.7, 1.35, 0.5], spot: 1 }); for (const s of [-1, 1]) k.add(gem(0.24), { at: [x + s * 0.36, 2.35, z], scale: [1.3, 0.6, 0.6] }); },
  C11(k, x, z) { k.add(limb([[x, -1.7, z], [x + 0.06, 0, z], [x - 0.05, 1.4, z], [x + 0.05, 2.1, z], [x - 0.3, 2.65, z], [x - 0.62, 2.35, z], [x - 0.42, 2.08, z]], 0.085, () => 1, 90), { fine: 24, tone: 0.1 });
    k.add(emblem('C'), { at: [x - 0.38, 2.36, z + 0.02], scale: 0.17, spot: 1 }); for (let i = 0; i < 5; i++) leaf(k, [x + (i % 2 ? 0.05 : -0.05), 0.7 + i * 0.32, z], [0.2, 0, i % 2 ? -1 : 1], 0.32, 1); },
  S11(k, x, z) { shaft(k, x, z, -1.7, 2.1); k.add(emblem('S', 0.1), { at: [x, 2.72, z], scale: [0.38, 0.72, 0.5], spot: 0 });
    k.add(deform(new THREE.CylinderGeometry(0.5, 0.5, 0.05, 40, 1, false, 0.5, 2.1), () => {}), { at: [x + 0.02, 1.95, z], rot: [Math.PI / 2, 0, 0], spot: 1 }); k.add(cone(0.1, 0.5, 4), { at: [x - 0.25, 1.95, z], rot: [0, 0, Math.PI / 2] }); },
  H12(k, x, z) { k.add(limb([[x, -0.9, z], [x + 0.05, 0.2, z], [x, 1.0, z]], 0.045), { tone: 0.2 });
    for (let r = 0; r < 4; r++) for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + r * 0.5, R = 0.05 + r * 0.075; k.add(ball(0.17, 16, 12), { at: [x + Math.cos(a) * R, 1.32 - r * 0.045, z + Math.sin(a) * R], rot: [0, -a, 0.4 + r * 0.14], scale: [0.35, 1.15, 0.9], spot: r % 2 ? 0 : 1, fine: 26 }); }
    leaf(k, [x, 0.55, z], [0, 0, -1], 0.36, 0); leaf(k, [x, 0.3, z], [0, 0, 1], 0.36, 0); },
  D12(k, x, z) { shaft(k, x, z, -0.8, 0.6, 0.06); k.add(new THREE.TorusGeometry(0.42, 0.07, 12, 60), { at: [x, 1.12, z], scale: [1, 1.2, 1], spot: 1 }); k.add(ball(0.4), { at: [x, 1.12, z], scale: [1, 1.2, 0.08], tone: -0.4, fine: 9 });
    for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; k.add(gem(0.1), { at: [x + Math.sin(a) * 0.52, 1.12 + Math.cos(a) * 0.61, z], scale: [0.7, 1.2, 0.6], rot: [0, 0, -a] }); } },
  C12(k, x, z) { branch(k, [[x, -1.5, z], [x + 0.08, 0, z], [x - 0.05, 1.2, z], [x + 0.12, 2.3, z]], 0.09, 1, 5, 0.9); for (let i = 0; i < 7; i++) leaf(k, [x, 1.0 + i * 0.2, z], [0.2, 0, i % 2 ? -0.9 : 0.9], 0.36, 1); },
  S12(k, x, z) { k.add(limb([[x, -1.7, z], [x, 0.5, z], [x, 2.35, z]], 0.06), { tone: 0.2 });
    const s = new THREE.Shape(); s.moveTo(0, 0.1); s.quadraticCurveTo(0.7, 0.65, 1.35, -0.45); s.quadraticCurveTo(0.65, 0.2, 0, -0.18);
    k.add(new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2, curveSegments: 30 }), { at: [x + 0.05, 2.3, z], spot: 0, tone: -0.1 }); k.add(ball(0.1), { at: [x, 2.42, z], spot: 1 }); },
  H13(k, x, z) { shaft(k, x, z, -1.5, 1.5, 0.075, { spot: 1 }); for (const y of [-0.7, 0.6, 1.3]) k.add(ring(0.1, 0.05, 28), { at: [x, y, z] }); k.add(emblem('H', 0.4), { at: [x, 1.95, z], scale: 0.42, spot: 1 }); k.add(ring(0.2, 0.06, 28), { at: [x, 1.52, z] });
    for (let i = 0; i < 5; i++) { const a = (i / 5 - 0.4) * 3; k.add(limb([[x + Math.sin(a) * 0.3, 2.05 + Math.cos(a) * 0.3, z], [x + Math.sin(a) * 0.55, 2.2 + Math.cos(a) * 0.5, z], [x + Math.sin(a) * 0.5, 2.35 + Math.cos(a) * 0.75, z]], 0.075, point, 20, 8)); } },
  D13(k, x, z) { shaft(k, x, z, -1.5, 1.6, 0.075); k.add(ball(0.2), { at: [x, 1.6, z] }); k.add(gem(0.5), { at: [x, 2.2, z], scale: [0.8, 1.2, 0.8], spot: 1 }); for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.78; k.add(limb([[x, 1.65, z], [x + Math.cos(a) * 0.45, 1.95, z + Math.sin(a) * 0.45], [x + Math.cos(a) * 0.3, 2.5, z + Math.sin(a) * 0.3]], 0.05, point)); } },
  C13(k, x, z) { k.add(limb([[x, -1.7, z], [x + 0.08, -0.4, z], [x - 0.06, 0.7, z], [x, 1.5, z], [x + 0.05, 2.3, z]], 0.13, (t) => 0.8 + t * 0.9 + 0.08 * Math.sin(t * 40), 80, 14), { tone: 0.1, fine: 20 });
    for (let i = 0; i < 9; i++) { const a = i * 2.4; k.add(cone(0.08, 0.36, 7), { at: [x + Math.cos(a) * 0.26, 1.45 + i * 0.1, z + Math.sin(a) * 0.26], rot: [Math.sin(a) * 1.4, 0, -Math.cos(a) * 1.4] }); } k.add(emblem('C'), { at: [x, 2.72, z], scale: 0.34, spot: 1 }); },
  S13(k, x, z) { // épée géante, pointe en bas, tenue à deux mains
    const s = new THREE.Shape(); s.moveTo(-0.2, 0); s.lineTo(-0.15, -2); s.lineTo(0, -2.4); s.lineTo(0.15, -2); s.lineTo(0.2, 0);
    k.add(new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 1 }), { at: [x, 0.02, z], tone: -0.15, fine: 9 });
    k.add(limb([[x - 0.75, 0.2, z], [x - 0.35, 0.06, z], [x, 0.08, z], [x + 0.35, 0.06, z], [x + 0.75, 0.2, z]], 0.085, (t) => 0.8 + Math.abs(t - 0.5)), { spot: 1 });
    shaft(k, x, z, 0.1, 0.95, 0.075, { tone: 0.4 }); k.add(emblem('S', 0.3), { at: [x, 1.12, z], scale: 0.2, spot: 1 }); },
};

function body(k, suit, rank) {
  const w = { 11: 0.84, 12: 0.8, 13: 1.14 }[rank];
  k.add(turned([[1.42 * w, -2.1], [1.3 * w, -1.6], [1.02 * w, -0.8], [0.84 * w, -0.1], [0.93 * w, 0.4], [0.86 * w, 0.78], [0.5, 1.04], [0.26, 1.16], [0.24, 1.6]],
    { folds: 0.11, count: rank === 12 ? 15 : 11, base: -0.15, span: 1.4, flat: 0.76 }), { spot: rank === 11 ? 0 : 1, tone: 0.02 });

  // Socle de pièce d'échecs.
  k.add(turned([[0.01, -1.95], [1.68, -1.95], [1.78, -2.06], [1.68, -2.2], [1.56, -2.32], [1.74, -2.5], [1.95, -2.62], [1.95, -2.9], [0.01, -2.9]], { smooth: false }), { tone: 0.05 });
  k.add(ring(1.72, 0.06, 90), { at: [0, -2.07, 0], spot: 1 });

  if (rank === 11) {
    k.add(turned([[0.9 * w, 0.46], [1.02 * w, 0.6], [0.88 * w, 0.84], [0.42, 1.1], [0.32, 1.24]], { flat: 0.82, folds: 0.03, count: 18, base: 1.2, span: 0.6 }), { spot: 1 });
    k.add(ring(0.8 * w, 0.075), { at: [0, -0.22, 0], scale: [1.08, 1, 0.84], spot: 1 });
    k.add(emblem(suit), { at: [0, 0.2, 0.68], scale: 0.24, spot: 1 });
    for (let i = 0; i < 4; i++) k.add(ball(0.045), { at: [0, -0.4 - i * 0.24, 0.66 + i * 0.09] });
  } else if (rank === 12) {
    // Fraise plissée
    k.add(deform(new THREE.TorusGeometry(0.62, 0.27, 16, 260).rotateX(Math.PI / 2), (v) => {
      const a = Math.atan2(v.x, v.z), r = Math.hypot(v.x, v.z), t = (r - 0.35) / 0.55; v.y = v.y * 0.35 + Math.sin(a * 26) * 0.085 * t + t * 0.05;
    }), { at: [0, 1.16, 0.02], rot: [0.14, 0, 0], tone: -0.12, fine: 22 });
    k.add(turned([[0.1, 0.3], [0.06, -0.5]], { smooth: false, seg: 24 }), { at: [0, 0, 0.62], rot: [0.12, 0, 0] });
    for (let i = 0; i < 3; i++) k.add(emblem(suit), { at: [0, 0.52 - i * 0.34, 0.68 + (i === 0 ? 0 : -0.02)], scale: 0.17 - i * 0.03 });
    k.add(ring(0.72 * w, 0.06), { at: [0, -0.3, 0], scale: [1.18, 1, 0.92] });
    for (const s of [-1, 1]) k.add(ball(0.4), { at: [s * 0.82 * w, 0.6, 0], scale: [1, 0.95, 0.9], spot: 0, tone: 0.05 });
  } else {
    // Manteau de fourrure
    k.add(deform(new THREE.TorusGeometry(0.86, 0.36, 26, 150).rotateX(Math.PI / 2), (v) => {
      const a = Math.atan2(v.x, v.z), n = Math.sin(a * 21 + v.y * 9) * Math.sin(v.y * 17 + a * 8); v.multiplyScalar(1 + n * 0.035); v.x *= 1.18; v.z *= 0.86;
    }), { at: [0, 0.72, 0], tone: -0.1, fine: 20 });
    for (const s of [-1, 1]) k.add(limb([[s * 0.42, 0.6, 0.8], [s * 0.36, -0.3, 0.9], [s * 0.5, -1.1, 1.03], [s * 0.66, -1.85, 1.12]], 0.17, (t) => 1 + 0.1 * Math.sin(t * 50)), { tone: -0.1, fine: 20 });
    k.add(emblem(suit), { at: [0, 0.32, 1.1], scale: 0.28, rot: [-0.1, 0, 0], spot: 1 });
    k.add(ring(0.9, 0.09), { at: [0, -0.3, 0], scale: [1.1, 1, 0.84], tone: 0.2 });
  }
  shoulders(k, suit, rank, w);
}

function shoulders(k, suit, rank, w) {
  if (rank === 12) return;
  for (const s of [-1, 1]) {
    const x = s * (rank === 13 ? 1.24 : 0.86 * w), y = rank === 13 ? 0.84 : 0.7, z = rank === 13 ? 1.25 : 0.85;
    if (suit === 'S') {
      for (let i = 0; i < 3; i++) k.add(ball(0.42 * z, 26, 18), { at: [x + s * i * 0.07, y - i * 0.15, 0], scale: [0.95, 0.62, 1], tone: 0.02, spot: i % 2 });
      for (let i = 0; i < 3; i++) k.add(cone(0.1, 0.55 * z, 4), { at: [x + s * (i - 0.6) * 0.2, y + 0.42 * z, 0], rot: [0, 0, -s * (0.05 + i * 0.35)] });
    } else if (suit === 'D') {
      for (let i = 0; i < 4; i++) k.add(gem(0.34 * z), { at: [x + s * i * 0.12 - s * 0.1, y + 0.26 - i * 0.16, 0.12 * (i % 2)], rot: [0, i, -s * (0.3 + i * 0.35)], scale: [0.6, 1.15, 0.6], spot: i % 2 });
    } else if (suit === 'C') {
      for (let i = 0; i < 9; i++) leaf(k, [x + s * (-0.2 + (i % 3) * 0.16), y + 0.24 - Math.floor(i / 3) * 0.1, 0.32 - Math.floor(i / 3) * 0.3], [0.7, 0, -s * (1.6 + (i % 3) * 0.3)], 0.52 * z, i % 2);
    } else {
      k.add(ball(0.42 * z), { at: [x, y, 0], scale: [1, 0.85, 1] });
      for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU; k.add(ball(0.14 * z, 14, 10), { at: [x + Math.cos(a) * 0.36 * z, y - 0.06, Math.sin(a) * 0.38 * z], spot: 1 }); }
    }
  }
}

const FACES = {
  H11: { jaw: 0.24, nose: 0.8, brow: 0.55, stern: -0.12 }, D11: { jaw: 0.34, nose: 1.1, brow: 0.8 }, C11: { jaw: 0.36, nose: 1.25, brow: 0.9, stern: 0.3 }, S11: { jaw: 0.16, nose: 0.9, brow: 1.1, stern: 0.25 },
  H12: { jaw: 0.3, nose: 0.72, brow: 0.5, long: 1.02, stern: -0.15 }, D12: { jaw: 0.36, nose: 0.85, brow: 0.7, long: 1.06, stern: 0.1 }, C12: { jaw: 0.3, nose: 0.95, brow: 0.7, stern: 0 }, S12: { jaw: 0.42, nose: 0.85, brow: 0.9, long: 1.1, cheek: 1.6, stern: 0.3 },
  H13: { jaw: 0.1, nose: 1.35, brow: 1.2 }, D13: { jaw: 0.24, nose: 1.4, brow: 1.2, cheek: 1.7, long: 1.05 }, C13: { jaw: 0.1, nose: 1.3, brow: 1.5, stern: 0.3 }, S13: { jaw: 0.2, nose: 1.2, brow: 1.6, cheek: 1.6, long: 1.08, stern: 0.38 },
};
export const headPose = (card) => (card.endsWith('13') ? { y: 2.14, z: 0.1, scale: 1.14 } : { y: 1.92, z: 0, scale: 1.06 });

/** Géométries d'une figure : { body, head }. headPose donne la pose de la tête. */
export function sculptFigure(card) {
  const suit = card[0], rank = Number(card.slice(1));
  const b = new Kit(), h = new Kit(), w = { 11: 0.84, 12: 0.8, 13: 1.14 }[rank];
  body(b, suit, rank);
  const o = { spot: rank === 12 ? 1 : suit === 'S' ? 0 : 1, bulk: rank === 13 ? 1.25 : 1 };
  if (card === 'S13') {
    arm(b, -1, w, [-0.12, 0.42, 1.32], o); arm(b, 1, w, [0.12, 0.62, 1.32], o);
    hand(b, [-0.06, 0.38, 1.36]); hand(b, [0.06, 0.66, 1.36]);
    WEAPONS.S13(b, 0, 1.36);
  } else {
    const x = 1.18 * w + 0.16, z = 1.05;
    arm(b, 1, w, [x, -0.05, z], o); hand(b, [x, -0.05, z]);
    WEAPONS[card](b, x, z);
    const l = rank === 13 ? [-0.98, -0.1, 1.18] : [-0.42, -0.34, 0.98];
    arm(b, -1, w, l, o); hand(b, l);
    if (rank === 13) { // orbe
      b.add(ball(0.33), { at: [l[0], l[1] + 0.42, l[2]], spot: 1 }).add(ring(0.335, 0.035, 40), { at: [l[0], l[1] + 0.42, l[2]] });
      b.add(emblem(suit), { at: [l[0], l[1] + 0.92, l[2]], scale: 0.17 });
    }
  }
  head(h, FACES[card]);
  HEADGEAR[card](h);
  return { body: b.build(), head: h.build() };
}

// --- Décor -------------------------------------------------------------------

export function sculptHall() {
  const k = new Kit();
  // Abside : une demi-coupole creuse dont les tailles rayonnent derrière la figure.
  k.add(turned([[5.6, -3], [5.6, 3], [5.2, 5], [3.8, 6.9], [2, 7.9], [0.01, 8.2]], { seg: 120, half: true }), { at: [0, 0, -1.4], tone: -0.3, fine: 3.4 });
  for (const y of [-0.7, 3.1]) k.add(new THREE.TorusGeometry(5.45, 0.13, 12, 90, Math.PI).rotateX(-Math.PI / 2), { at: [0, y, -1.4], tone: -0.1 });
  k.add(new THREE.CircleGeometry(16, 90).rotateX(-Math.PI / 2), { at: [0, -2.92, 0], tone: 0.12, fine: 3 });
  for (const [r, y, s] of [[3.1, -2.92, 0], [2.5, -2.78, 1]]) k.add(turned([[0.01, 0.14], [r, 0.14], [r + 0.05, 0], [0.01, 0]], { smooth: false }), { at: [0, y, 0], spot: s });
  // Colonnes
  for (const s of [-1, 1]) for (const [x, z] of [[4.7, 1.2], [7.6, 2.2], [10.8, 3.2]]) {
    k.add(turned([[0.62, -2.9], [0.62, -2.5], [0.46, -2.35], [0.42, 3.6], [0.56, 3.75], [0.72, 4.2], [0.72, 4.5]], { smooth: false, folds: 0.05, count: 14, base: 99, span: 1 }), { at: [s * x, 0, z - 2.6], fine: 7, tone: 0.02 });
    k.add(new THREE.BoxGeometry(1.7, 9, 1), { at: [s * (x + 1.5), 1, z - 4.4], tone: 0.28, fine: 5 });
  }
  k.add(new THREE.BoxGeometry(40, 1.4, 1.2), { at: [0, 8.4, -1], fine: 5 });
  return k.build();
}

/** Éclat projeté par un coup : emblème d'enseigne, ou morceau de pierre. */
export function sculptChip(kind) {
  if (kind === 'stone') return new Kit().add(new THREE.OctahedronGeometry(1, 0), { scale: [1, 0.7, 0.8], fine: 4, tone: 0.1 }).build();
  return new Kit().add(emblem(kind, 0.4), { spot: 1, fine: 6 }).build();
}

// --- Motifs de cartes --------------------------------------------------------

const PIPS = {
  1: [[0, 0]], 2: [[0, 1], [0, -1]], 3: [[0, 1], [0, 0], [0, -1]],
  4: [[-1, 1], [1, 1], [-1, -1], [1, -1]], 5: [[-1, 1], [1, 1], [0, 0], [-1, -1], [1, -1]],
  6: [[-1, 1], [1, 1], [-1, 0], [1, 0], [-1, -1], [1, -1]],
  7: [[-1, 1], [1, 1], [0, 0.5], [-1, 0], [1, 0], [-1, -1], [1, -1]],
  8: [[-1, 1], [1, 1], [0, 0.5], [-1, 0], [1, 0], [0, -0.5], [-1, -1], [1, -1]],
  9: [[-1, 1], [1, 1], [-1, 0.33], [1, 0.33], [0, 0], [-1, -0.33], [1, -0.33], [-1, -1], [1, -1]],
  10: [[-1, 1], [1, 1], [0, 0.67], [-1, 0.33], [1, 0.33], [-1, -0.33], [1, -0.33], [0, -0.67], [-1, -1], [1, -1]],
};

/** Motif d'une carte numérale, d'un As ailé ou du Bouffon, dans un cadre d'environ 3 × 4,2. */
export function sculptCard(card) {
  const k = new Kit(), suit = card[0], n = Number(card.slice(1));
  k.add(new THREE.PlaneGeometry(9, 9), { at: [0, 0, -1.2], tone: -0.72, fine: 5 });
  if (suit === 'X') {
    const h = new Kit();
    head(h, { jaw: 0.32, nose: 1.5, brow: 1, stern: 0.35, cheek: 1.8 });
    for (const [i, pts] of [[[0, 0.4, 0], [-0.7, 0.95, 0.1], [-1.15, 0.55, 0.2]], [[0, 0.45, 0], [0.1, 1.2, 0], [0.45, 1.5, 0.2]], [[0, 0.4, 0], [0.8, 0.75, 0.1], [1.15, 0.25, 0.2]]].entries()) {
      h.add(limb(pts, 0.36, (t) => 1.1 - t * 0.85, 40, 16), { spot: i % 2 ? 0 : 1 });
      h.add(ball(0.12), { at: pts[2], spot: i % 2 });
    }
    h.add(ring(0.55, 0.09), { at: [0, 0.32, 0], tone: 0.1 });
    for (let i = 0; i < 9; i++) { const a = ((i / 8) - 0.5) * 3; h.add(cone(0.2, 0.62, 4), { at: [Math.sin(a) * 0.55, -0.88, Math.cos(a) * 0.4], rot: [Math.PI - 0.5 * Math.cos(a), 0, Math.sin(a) * 0.8], spot: i % 2 }); }
    const m = new THREE.Matrix4().compose(V(0, -0.15, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -0.3, 0.06)), V(1.12, 1.12, 1.12));
    return mergeInto(k, h, m);
  }
  if (n === 1) {
    k.add(emblem(suit, 0.45), { at: [0, -0.3, 0], scale: 0.86, spot: 1, fine: 9 });
    k.add(ball(0.3), { at: [0, suit === 'S' ? -0.3 : -0.24, 0.32], scale: [1.25, 0.8, 0.6], tone: -0.3 });
    k.add(ball(0.13), { at: [0, suit === 'S' ? -0.3 : -0.24, 0.5], scale: [0.8, 1.1, 0.4], tone: 1 });
    for (const s of [-1, 1]) for (let r = 0; r < 2; r++) for (let i = 0; i < 6 - r; i++) {
      const a = 0.15 + i * 0.24, L = (1.35 - i * 0.13) * (r ? 0.62 : 1);
      k.add(limb([[s * 0.5, -0.25, -0.2 + r * 0.14], [s * (0.5 + L * 0.4), -0.2 + L * 0.75 * Math.cos(a) * 0.7, -0.15 + r * 0.14], [s * (0.5 + L * Math.sin(a + 0.35)), -0.05 + L * Math.cos(a + 0.35) * 1.15, -0.2 + r * 0.14]], 0.15, (t) => Math.sin(Math.PI * (0.15 + t * 0.83)) ** 0.6, 24, 10), { spot: r, fine: 14 });
    }
    return k.build();
  }
  const size = n > 8 ? 0.35 : n > 6 ? 0.4 : n > 3 ? 0.52 : n === 3 ? 0.5 : 0.62;
  for (const [x, y] of PIPS[n]) k.add(emblem(suit, 0.5), { at: [x * 0.6, y * 1.36, 0], scale: size, rot: [0, 0, y < 0 ? Math.PI : 0], spot: 1, fine: 12 });
  return k.build();
}
function mergeInto(k, other, matrix) {
  for (const p of other.parts) k.parts.push({ geo: p.geo.applyMatrix4(matrix), ink: p.ink });
  return k.build();
}
