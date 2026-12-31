// La scène : la figure affrontée, ses réactions, et le tirage des illustrations de cartes.
import * as THREE from '../vendor/three.js';
import { engraving, Press, PALETTES } from './ink.js';
import { sculptFigure, sculptHall, sculptCard, sculptChip, headPose } from './sculpt.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const ease = (t) => 1 - (1 - t) ** 3;
const rand = (a, b) => a + Math.random() * (b - a);

/** Mise en scène d'un coup selon sa force : 1 entaille, 2 frappe, 3 fracas, 4 cataclysme. */
export const BLOWS = [null,
  { wind: 130, stop: 0, after: 430, shake: 0.22, recoil: 0.35, cuts: 1, cut: [0.42, 0.013], lines: 0, wave: 0, chips: 4, shards: 4, zoom: 0, flash: 0.2, neg: 0 },
  { wind: 210, stop: 50, after: 560, shake: 0.45, recoil: 0.7, cuts: 2, cut: [0.6, 0.02], lines: 0.3, wave: 0.5, chips: 10, shards: 12, zoom: 0.5, flash: 0.45, neg: 0 },
  { wind: 340, stop: 95, after: 760, shake: 0.8, recoil: 1.15, cuts: 3, cut: [0.9, 0.03], lines: 0.7, wave: 1, chips: 20, shards: 30, zoom: 1.2, flash: 0.7, neg: 0 },
  { wind: 640, stop: 170, after: 1150, shake: 1.35, recoil: 1.8, cuts: 5, cut: [1.5, 0.033], lines: 1, wave: 1.7, chips: 38, shards: 64, zoom: 2.4, flash: 0.8, neg: 110 },
];
export const tierOf = (damage, kills) => Math.max(kills ? 3 : 1, damage >= 16 ? 4 : damage >= 10 ? 3 : damage >= 5 ? 2 : 1);

export class Stage {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.autoClear = false;
    this.press = new Press(this.renderer);
    this.press.setPalette(PALETTES.S);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.5, 60);
    this.hall = new THREE.Mesh(sculptHall(), engraving({ backdrop: true }));
    this.scene.add(this.hall);
    this.target = PALETTES.S;
    this.figures = new Map();
    this.arts = new Map();
    this.look = { x: 0, y: 0 };
    this.shake = this.lunge = this.crack = this.crackTo = 0;
    this.tweens = new Set();
    this.recoil = this.recoilV = this.wind = this.zoom = this.waveR = this.waveA = 0;
    this.posing = 0;       // une pose (apparition, chute) pilote la figure
    this.frozen = 0;       // arrêt sur image, puis ralenti
    this.bits = [];
    this.pools = new Map();
    this.quality = 1;
    this.frames = 0;
    addEventListener('pointermove', (e) => { this.look.x = (e.clientX / innerWidth - 0.5) * 2; this.look.y = (e.clientY / innerHeight - 0.5) * 2; });
    addEventListener('resize', () => this.resize());
    this.resize();
    this.last = performance.now();
    this.renderer.setAnimationLoop((t) => this.#frame(t));
  }

  /** 'home' laisse la place au titre, 'game' aux panneaux et à la main. */
  frameFor(mode) { if (mode !== this.mode) { this.mode = mode; this.resize(); } }

  resize() {
    const w = innerWidth, h = innerHeight, tall = w / h < 0.8;
    this.dpr = Math.min(devicePixelRatio || 1, 2) * this.quality;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(Math.round(w * this.dpr), Math.round(h * this.dpr), false);
    const c = this.camera;
    c.aspect = w / h;
    c.fov = tall ? 42 : 30;
    const game = this.mode === 'game';
    this.home = tall
      ? game ? { x: 0, y: 1.6, z: 20.7, ty: -0.05 } : { x: 0, y: 0.7, z: 16.5, ty: -1.5 }
      : game ? { x: 0, y: 1, z: 17.6, ty: -0.35 } : { x: w > 1000 ? -1.9 : -1.2, y: 0.9, z: 17, ty: 0.3 };
    c.updateProjectionMatrix();
  }

  #figure(card) {
    let f = this.figures.get(card);
    if (!f) {
      const geo = sculptFigure(card), mat = engraving(), group = new THREE.Group();
      const head = new THREE.Mesh(geo.head, mat);
      const pose = headPose(card);
      head.position.set(0, pose.y, pose.z);
      head.scale.setScalar(pose.scale);
      group.add(new THREE.Mesh(geo.body, mat), head);
      f = { group, head, mat };
      this.figures.set(card, f);
    }
    return f;
  }

  #tween(ms, step) {
    if (calm.matches) ms = Math.min(ms, 200);
    return new Promise((done) => this.tweens.add({ start: performance.now(), ms, step, done }));
  }

  /** Fait surgir une figure de l'encre, et réencre la scène à sa couleur. */
  async show(card, { instant = false } = {}) {
    if (this.card === card) return;
    if (this.current) this.scene.remove(this.current.group);
    this.card = card;
    this.current = null;
    this.crack = this.crackTo = 0;
    if (!card) return;
    const f = this.current = this.#figure(card), u = f.mat.uniforms;
    this.target = PALETTES[card[0]];
    f.group.position.set(0, 0, 0);
    f.group.scale.setScalar(1);
    f.group.rotation.set(0, 0, 0);
    this.scene.add(f.group);
    if (instant) { u.uDissolve.value = 0; return; }
    u.uDissolve.value = 1;
    this.posing++;
    await this.#tween(1000, (t) => { u.uDissolve.value = 1 - ease(t); f.group.position.y = (1 - ease(t)) * -0.7; });
    this.posing--;
  }

  wounds(ratio) { this.crackTo = ratio; }

  /**
   * Un coup porté. `onImpact` est appelé à l'instant du choc, pour caler le son et les chiffres.
   * La promesse se résout quand la table peut reprendre.
   */
  async blow({ tier, suits, doubled }, onImpact) {
    const b = BLOWS[tier], u = this.press.post.uniforms;
    if (calm.matches || !this.current) { onImpact(); this.shake = 0; return this.#tween(500, () => {}); }
    u.uSeed.value = Math.random() * 50;
    this.#aim();
    await this.#tween(b.wind, (t) => { this.wind = t * t * b.zoom; u.uLines.value = b.lines * t * t; });
    this.wind = 0;
    this.zoom = b.zoom;
    this.shake = b.shake;
    this.recoilV = b.recoil * 9;
    this.frozen = performance.now() + b.stop;
    this.slowmo = tier === 4 ? 220 : 0;
    this.waveR = 0.02;
    this.waveA = b.wave;
    u.uFlash.value = b.flash;
    if (b.neg) { u.uNeg.value = 1; setTimeout(() => { u.uNeg.value = 0; }, b.neg); } // un seul éclair, jamais répété
    for (const s of suits) this.#burst(s, Math.ceil(b.chips / suits.length), 3 + tier * 1.5);
    this.#burst('stone', b.shards, 2.5 + tier * 1.6);
    onImpact();
    this.#cuts(b.cuts + (doubled ? 1 : 0), b.cut, b.stop);
    this.#tween(b.stop + 260, (t) => { u.uLines.value = b.lines * (1 - t); });
    await this.#tween(b.after, () => {});
  }

  /** Pouvoir d'une enseigne : ses emblèmes s'élèvent autour de la figure. */
  flourish(suit, n) { if (!calm.matches && this.current) this.#burst(suit, Math.min(26, 6 + n), 0, true); }

  /** Riposte de l'ennemi, d'autant plus violente que son attaque est forte. */
  async strike(atk = 10) {
    const u = this.press.post.uniforms, k = atk / 20;
    let landed = calm.matches;
    await this.#tween(620, (t) => {
      this.lunge = Math.sin(Math.PI * Math.min(1, t * 1.05)) ** 2;
      if (t > 0.44 && !landed) {
        landed = true;
        u.uSeed.value = Math.random() * 50;
        u.uHit.value.set(0.5, 0.42);
        this.shake = 0.5 + k; this.waveR = 0.03; this.waveA = 0.6 + k * 0.9;
        this.#cuts(3, [1 + k, 0.022 + k * 0.022], 0, -0.95);
      }
    });
    this.lunge = 0;
  }

  /** Place le centre des effets sur le buste de la figure, à l'écran. */
  #aim() {
    const p = new THREE.Vector3(0, 0.75, 0.6).project(this.camera);
    this.press.post.uniforms.uHit.value.set(p.x / 2 + 0.5, p.y / 2 + 0.5);
  }

  #cuts(n, size, hold, angle = null) {
    const u = this.press.post.uniforms, cuts = u.uCut.value;
    u.uCutSize.value.set(...size);
    const plan = cuts.map((_, i) => ({ a: angle ?? (i % 2 ? -1 : 1) * rand(0.35, 1.05) + rand(-0.15, 0.15), y: angle === null ? rand(-0.05, 0.05) * Math.min(i, 2) : (i - (n - 1) / 2) * 0.12, d: i * 0.09 }));
    this.#tween(430 + hold + n * 45, (t) => cuts.forEach((c, i) => {
      const { a, y, d } = plan[i], k = t * (1 + n * 0.09) - d;
      if (i >= n || k <= 0 || t === 1) return c.set(0, 0, 0, 0);
      c.set(a, y, Math.min(1.1, k * 7), Math.max(0, (k - 0.26) * 2.4));
    }));
  }

  /** Éclats : emblèmes de l'enseigne ou morceaux de statue. */
  #burst(kind, n, speed, rise = false) {
    let pool = this.pools.get(kind);
    if (!pool) {
      const mat = engraving(), mesh = new THREE.InstancedMesh(sculptChip(kind), mat, kind === 'stone' ? 80 : 44);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.scene.add(mesh);
      this.pools.set(kind, pool = { mesh, kind });
    }
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), up = rand(-0.35, 1);
      this.bits.push(rise
        ? { pool, p: new THREE.Vector3(Math.cos(a) * rand(1.5, 2.3), rand(-2.6, -0.6), Math.sin(a) * 1.6 + 0.4), v: new THREE.Vector3(-Math.sin(a) * 0.9, rand(2, 3.6), Math.cos(a) * 0.9), g: 0, s: rand(0.12, 0.24), spin: 2, life: rand(0.8, 1.25), age: -i * 0.022, r: new THREE.Euler(0, rand(-0.5, 0.5), 0) }
        : { pool, p: new THREE.Vector3(rand(-0.5, 0.5), rand(0, 1.5), 1.1), v: new THREE.Vector3(Math.cos(a) * speed * rand(0.4, 1), up * speed + 1.5, rand(0.1, 0.9) * speed), g: -13, s: kind === 'stone' ? rand(0.07, 0.27) : rand(0.18, 0.42), spin: rand(4, 13), life: rand(0.7, 1.5), age: 0, r: new THREE.Euler(rand(0, 6), rand(0, 6), rand(0, 6)) });
    }
  }

  #moveBits(dt) {
    if (!this.bits.length && !this.hadBits) return;
    this.hadBits = this.bits.length > 0;
    for (const { mesh } of this.pools.values()) mesh.count = 0;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    this.bits = this.bits.filter((b) => (b.age += dt) < b.life);
    for (const b of this.bits) {
      if (b.age < 0) continue;
      b.v.y += b.g * dt;
      b.p.addScaledVector(b.v, dt);
      if (b.g && b.p.y < -2.75 && b.v.y < 0) { b.p.y = -2.75; b.v.y *= -0.42; b.v.x *= 0.6; b.v.z *= 0.6; b.spin *= 0.5; }
      b.r.y += b.spin * dt; if (b.g) b.r.x += b.spin * 0.7 * dt;
      const mesh = b.pool.mesh, t = b.age / b.life;
      if (mesh.count >= mesh.instanceMatrix.count) continue;
      mesh.setMatrixAt(mesh.count++, m.compose(b.p, q.setFromEuler(b.r), s.setScalar(b.s * Math.min(1, t * 12) * Math.min(1, (1 - t) * 4))));
    }
    for (const { mesh } of this.pools.values()) mesh.instanceMatrix.needsUpdate = true;
  }

  async defeat(exact) {
    const f = this.current;
    if (!f) return;
    const u = f.mat.uniforms;
    this.posing++;
    if (exact) {
      await this.#tween(1100, (t) => { const k = t * t; f.group.rotation.y = k * 9; f.group.scale.setScalar(1 - k * 0.97); f.group.position.y = -k * 1.8; });
    } else {
      this.crackTo = 1;
      await this.#tween(1200, (t) => { u.uDissolve.value = t; f.group.position.y = -t * 0.5; f.group.rotation.z = t * 0.06; });
    }
    this.posing--;
    this.scene.remove(f.group);
    this.current = this.card = null;
  }

  /** Illustration d'une carte, en blob URL, tirée une seule fois. */
  art(card) {
    let url = this.arts.get(card);
    if (url) return url;
    const w = 280, h = 392, cam = new THREE.PerspectiveCamera(24, w / h, 0.5, 60), scene = new THREE.Scene();
    if (Number(card.slice(1)) > 10) {
      const f = this.#figure(card), parent = f.group.parent, u = f.mat.uniforms;
      const keep = [f.group.position.clone(), f.group.rotation.clone(), f.group.scale.clone(), u.uDissolve.value, u.uCrack.value, f.head.rotation.clone()];
      f.group.position.set(0, 0, 0); f.group.rotation.set(0, -0.28, 0); f.group.scale.setScalar(1); f.head.rotation.set(0, 0, 0);
      u.uDissolve.value = u.uCrack.value = 0;
      scene.add(f.group, this.hall);
      cam.position.set(0, 1.4, 12.6); cam.lookAt(0, 1.15, 0);
      url = this.#proof(scene, cam, card, w, h);
      f.group.position.copy(keep[0]); f.group.rotation.copy(keep[1]); f.group.scale.copy(keep[2]); f.head.rotation.copy(keep[5]);
      [u.uDissolve.value, u.uCrack.value] = [keep[3], keep[4]];
      this.scene.add(this.hall);
      if (parent) parent.add(f.group); else scene.remove(f.group);
    } else {
      const mesh = new THREE.Mesh(sculptCard(card), engraving());
      scene.add(mesh);
      cam.position.set(card[0] === 'X' ? 0 : -0.7, 0.2, 10.4); cam.lookAt(card[0] === 'X' ? 0 : -0.2, 0, 0);
      url = this.#proof(scene, cam, card, w, h);
      mesh.geometry.dispose(); mesh.material.dispose();
    }
    this.arts.set(card, url);
    return url;
  }

  #proof(scene, cam, card, w, h) {
    return this.press.proof(scene, cam, PALETTES[card[0]], w, h, 1.5).toDataURL('image/webp', 0.9);
  }

  #frame(now) {
    const dt = Math.min(0.05, (now - this.last) / 1000), raw = now - this.last;
    this.last = now;
    // Baisse la définition si la machine peine, plutôt que de saccader.
    if (raw < 250 && ++this.frames > 40) {
      this.slow = (this.slow ?? 16) * 0.96 + raw * 0.04;
      if (this.slow > 30 && this.quality > 0.7) { this.quality *= 0.8; this.frames = 0; this.slow = 16; this.resize(); }
    }
    for (const w of this.tweens) {
      const t = Math.min(1, (performance.now() - w.start) / w.ms);
      w.step(Math.max(0, t));
      if (t === 1) { this.tweens.delete(w); w.done(); }
    }
    const k = 1 - Math.exp(-dt * 5), s = now / 1000, move = calm.matches ? 0 : 1;
    this.press.mixPalette(this.target, 1 - Math.exp(-dt * 3.2));
    this.crack += (this.crackTo - this.crack) * k;
    // Temps des effets : figé au choc, ralenti après un cataclysme.
    const stopped = performance.now() < this.frozen;
    if (this.slowmo > 0 && !stopped) this.slowmo -= raw;
    const ft = stopped ? 0 : this.slowmo > 0 ? dt * 0.35 : dt, u = this.press.post.uniforms;
    this.shake *= Math.exp(-ft * 5);
    this.zoom *= Math.exp(-ft * 6);
    u.uFlash.value *= Math.exp(-ft * 12);
    this.recoilV += (-this.recoil * 120 - this.recoilV * 11) * ft;
    this.recoil += this.recoilV * ft;
    this.waveR += ft * 1.9;
    this.waveA *= Math.exp(-ft * 3.4);
    u.uWave.value.set(this.waveR, this.waveA < 0.02 ? 0 : this.waveA);
    this.#moveBits(ft);
    const f = this.current;
    if (f) {
      f.mat.uniforms.uCrack.value = this.crack < 0.01 ? 0 : this.crack;
      if (!this.posing) {
        f.group.position.set(Math.sin(now * 0.09) * this.shake * 0.22 * move, Math.sin(s * 1.3) * 0.025 * move, this.lunge * 3.2 - this.recoil * 0.9);
        f.group.rotation.set(this.lunge * 0.22 - this.recoil * 0.2, Math.sin(s * 0.45) * 0.07 * move + this.recoil * 0.16, this.recoil * 0.07);
        const breath = 1 + Math.sin(s * 1.3) * 0.006 * move;
        f.group.scale.set(breath, 1, breath);
      }
      f.head.rotation.y += (this.look.x * 0.32 * move - f.head.rotation.y) * k * 0.6;
      f.head.rotation.x += (this.look.y * 0.14 * move + 0.02 - f.head.rotation.x) * k * 0.6;
    }
    const c = this.camera, h = this.home;
    c.position.set(h.x + this.look.x * 0.35 * move + Math.sin(now * 0.07) * this.shake * 0.24 * move, h.y - this.look.y * 0.12 * move + Math.sin(now * 0.083 + 1) * this.shake * 0.16 * move, h.z - this.wind * 0.9 - this.zoom * 0.8);
    c.lookAt(h.x, h.ty, 0);
    c.rotateZ(Math.sin(now * 0.05) * this.shake * 0.018 * move);
    this.press.print(this.scene, c, { w: this.renderer.domElement.width, h: this.renderer.domElement.height, px: Math.max(1, this.dpr) });
  }
}
