// La scène : la figure affrontée, ses réactions, et le tirage des illustrations de cartes.
import * as THREE from '../vendor/three.js';
import { engraving, Press, PALETTES } from './ink.js';
import { sculptFigure, sculptHall, sculptCard, headPose } from './sculpt.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const ease = (t) => 1 - (1 - t) ** 3;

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
    await this.#tween(1000, (t) => { u.uDissolve.value = 1 - ease(t); f.group.position.y = (1 - ease(t)) * -0.7; });
  }

  wounds(ratio) { this.crackTo = ratio; }
  hit(force) { this.shake = Math.min(1, 0.25 + force / 24); this.press.post.uniforms.uFlash.value = calm.matches ? 0 : Math.min(0.8, force / 22); }
  strike() { return this.#tween(620, (t) => { this.lunge = Math.sin(Math.PI * Math.min(1, t * 1.05)) ** 2; }).then(() => { this.lunge = 0; }); }

  async defeat(exact) {
    const f = this.current;
    if (!f) return;
    const u = f.mat.uniforms;
    if (exact) {
      await this.#tween(1100, (t) => { const k = t * t; f.group.rotation.y = k * 9; f.group.scale.setScalar(1 - k * 0.97); f.group.position.y = -k * 1.8; });
    } else {
      this.crackTo = 1;
      await this.#tween(1200, (t) => { u.uDissolve.value = t; f.group.position.y = -t * 0.5; f.group.rotation.z = t * 0.06; });
    }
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
    this.shake *= Math.exp(-dt * 6);
    this.press.post.uniforms.uFlash.value *= Math.exp(-dt * 12);
    const f = this.current;
    if (f) {
      f.mat.uniforms.uCrack.value = this.crack < 0.01 ? 0 : this.crack;
      if (!this.tweens.size || this.lunge) {
        f.group.position.set(Math.sin(now * 0.09) * this.shake * 0.22 * move, Math.sin(s * 1.3) * 0.025 * move, this.lunge * 3.2);
        f.group.rotation.set(this.lunge * 0.22, Math.sin(s * 0.45) * 0.07 * move, 0);
        const breath = 1 + Math.sin(s * 1.3) * 0.006 * move;
        f.group.scale.set(breath, 1, breath);
      }
      f.head.rotation.y += (this.look.x * 0.32 * move - f.head.rotation.y) * k * 0.6;
      f.head.rotation.x += (this.look.y * 0.14 * move + 0.02 - f.head.rotation.x) * k * 0.6;
    }
    const c = this.camera, h = this.home;
    c.position.set(h.x + this.look.x * 0.35 * move + Math.sin(now * 0.07) * this.shake * 0.12 * move, h.y - this.look.y * 0.12 * move, h.z);
    c.lookAt(h.x, h.ty, 0);
    this.press.print(this.scene, c, { w: this.renderer.domElement.width, h: this.renderer.domElement.height, px: Math.max(1, this.dpr) });
  }
}
