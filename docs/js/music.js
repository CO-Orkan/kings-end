// Musique : un thème par moment du jeu, lu en flux, bouclé et enchaîné par fondus.
import { boot, onSound, levels } from './audio.js';

// Boucle [retour, fin], en secondes : deux passages musicalement identiques de chaque morceau.
export const TRACKS = {
  accueil: [18.878, 106.130], valets: [23.078, 150.416], dames: [7.938, 138.048], rois: [12.698, 161.434],
};
const SEAM = 1.4;     // durée du fondu de boucle
const PREROLL = 3.5;  // avance prise, en silence, pour caler la reprise sur le rythme
// Place laissée aux bruitages : [niveau restant, durée en s].
const DUCK = {
  info: [0.55, 0.8], enemy: [0.22, 1.9], strike: [0.35, 1], defeat: [0.3, 1.5], exact: [0.3, 1.4], jester: [0.5, 1], H: [0.6, 0.8], D: [0.6, 0.6], S: [0.6, 0.8], won: [0.08, 3.6], lost: [0.08, 3.6],
  hit: ({ tier }) => [[1, 1], [0.75, 0.3], [0.6, 0.5], [0.4, 0.8], [0.18, 1.6]][tier],
};

let ctx, bus, ducker, wanted = null, deck = null, next = null, opening = false;
const stats = { loops: 0, drift: null, error: null };

function wire() {
  if (ctx) return true;
  ctx = boot();
  if (!ctx) return false;
  ducker = ctx.createGain();
  bus = ctx.createGain();
  ducker.connect(bus).connect(ctx.destination);
  setLevel();
  return true;
}
/** Le curseur est quadratique, plus proche de ce que perçoit l'oreille. */
export function setLevel() {
  if (ctx) bus.gain.setTargetAtTime(levels.music ** 2, ctx.currentTime, 0.05);
  if (levels.music === 0) halt(); else start();
}

function load(name) {
  const el = new Audio(new URL(`../music/${name}.mp3`, import.meta.url).href);
  el.preload = 'auto';
  const gain = ctx.createGain();
  gain.gain.value = 0;
  ctx.createMediaElementSource(el).connect(gain).connect(ducker);
  return { name, el, gain };
}
function fade(d, to, seconds) {
  const g = d.gain.gain, t = ctx.currentTime, from = g.value, n = 24;
  g.cancelScheduledValues(t);
  // Fondu à puissance constante : pas de creux au milieu.
  g.setValueCurveAtTime(Float32Array.from({ length: n }, (_, i) => { const x = i / (n - 1); return to > from ? from + (to - from) * Math.sin(x * Math.PI / 2) : to + (from - to) * Math.cos(x * Math.PI / 2); }), t + 0.005, seconds);
}
function drop(d, seconds) {
  if (!d) return;
  fade(d, 0, seconds);
  setTimeout(() => { d.el.pause(); d.el.removeAttribute('src'); d.el.load(); d.gain.disconnect(); }, seconds * 1000 + 150);
}
function halt() { if (deck) drop(deck, 0.4); if (next) drop(next, 0.1); deck = next = null; }

async function start() {
  if (!wanted || opening || levels.music === 0 || document.hidden || deck?.name === wanted || !wire()) return;
  if (ctx.state !== 'running') { ctx.resume(); if (!navigator.userActivation?.hasBeenActive) return; }
  opening = true;
  const d = load(wanted);
  try {
    await d.el.play();
    if (next) { drop(next, 0.1); next = null; }
    drop(deck, 2.2);
    deck = d;
    fade(d, 1, 1.6);
  } catch (e) { stats.error = e.name; /* geste attendu, ou fichier absent : on réessaiera au prochain geste */ }
  opening = false;
  if (deck === d && deck.name !== wanted) start(); // le thème voulu a changé entre-temps
}

/** Demande un thème. Sans effet s'il joue déjà. */
export function playTheme(name) { wanted = name; start(); }
export function stopMusic(seconds = 1.5) { wanted = null; if (deck) drop(deck, seconds); if (next) drop(next, 0.1); deck = next = null; }

setInterval(() => {
  if (!deck || deck.el.paused) return;
  const [a, b] = TRACKS[deck.name], t = deck.el.currentTime;
  if (!next && t > b - SEAM / 2 - PREROLL) {
    next = load(deck.name);
    next.el.currentTime = a + t - b + 0.05;
    next.el.play().catch(() => { next = null; });
  } else if (next && !next.el.paused) {
    // Écart entre la reprise et le point où elle devrait être : rattrapé en silence, par la vitesse.
    const drift = (next.el.currentTime - a) - (deck.el.currentTime - b);
    if (t < b - SEAM / 2) next.el.playbackRate = Math.abs(drift) < 0.006 ? 1 : Math.abs(drift) > 1 ? (next.el.currentTime -= drift, 1) : 1 - Math.max(-0.08, Math.min(0.08, drift * 1.5));
    else {
      next.el.playbackRate = 1;
      stats.drift = drift; stats.loops++;
      fade(next, 1, SEAM);
      drop(deck, SEAM);
      deck = next; next = null;
    }
  }
}, 100);

onSound((name, arg = {}) => {
  const rule = DUCK[name], [depth, hold] = typeof rule === 'function' ? rule(arg) : rule ?? [1, 0];
  if (!ctx || depth === 1) return;
  const g = ducker.gain, t = ctx.currentTime;
  g.cancelScheduledValues(t);
  g.setTargetAtTime(depth, t, 0.03);
  g.setTargetAtTime(1, t + hold, 0.5);
});

// La lecture n'est permise qu'après un geste ; elle s'interrompt quand l'onglet est caché.
for (const e of ['pointerup', 'keydown', 'click']) addEventListener(e, () => start());
document.addEventListener('visibilitychange', () => {
  if (!deck) return start();
  if (document.hidden) { deck.el.pause(); next?.el.pause(); } else { deck.el.play().catch(() => {}); next?.el.play().catch(() => {}); if (deck.name !== wanted) start(); }
});

/** Pour les tests. */
export const inspect = () => ({ wanted, playing: deck && !deck.el.paused ? deck.name : null, time: deck?.el.currentTime, gain: deck?.gain.gain.value, ...stats });
export const seek = (t) => { deck.el.currentTime = t; };
export const tap = () => { const a = ctx.createAnalyser(); a.fftSize = 4096; ducker.connect(a); return a; };
