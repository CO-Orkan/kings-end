// Son : de vrais impacts (pierre, lame, bois, métal) superposés à des basses et à un luth
// synthétisés, le tout dans la réverbération d'une grande salle.
const BANK = { card: 3, cloth: 2, slash: 4, coins: 2, door: 2, creak: 1, pot: 1, tap: 2, punch: 5, stone: 5, plate: 3, wood: 3, glass: 3, bell: 2 };
const files = new Map(), clips = new Map();
let ctx, master, dry, hall;
export const levels = { fx: 0.8, music: 0.55 };
try {
  if (localStorage.getItem('ke-muted') === '1') levels.fx = levels.music = 0; // ancien réglage
  Object.assign(levels, JSON.parse(localStorage.getItem('ke-levels')));
} catch { /* stockage indisponible */ }

async function load(file) {
  const r = await fetch(new URL(`../audio/${file}.mp3`, import.meta.url));
  if (!r.ok) throw new Error(`${file} : ${r.status}`);
  return r.arrayBuffer();
}
for (const [name, n] of Object.entries(BANK)) for (let i = 0; i < n; i++) {
  files.set(name + i, load(`${name}${i}`).catch(() => load(`${name}${i}`)).catch(() => null)); // un second essai si le réseau flanche
}

/** Construit la table de mixage. Accepte un OfflineAudioContext, pour les tests. */
export async function setup(context) {
  ctx = context;
  const glue = ctx.createDynamicsCompressor(), clip = ctx.createWaveShaper();
  master = ctx.createGain();
  master.gain.value = levels.fx;
  glue.threshold.value = -16; glue.ratio.value = 4; glue.attack.value = 0.004; glue.release.value = 0.18;
  clip.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 1.3) * 0.92);
  master.connect(glue).connect(clip).connect(ctx.destination);
  dry = ctx.createGain(); dry.connect(master);
  // Réponse d'une salle de pierre : bruit décroissant, de plus en plus sourd.
  const len = Math.floor(ctx.sampleRate * 2.4), ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < len; i++) { const t = i / len; lp += (Math.random() * 2 - 1 - lp) * (0.65 * (1 - t) ** 2 + 0.05); d[i] = lp * (1 - t) ** 3.2; }
  }
  const room = ctx.createConvolver(), pre = ctx.createDelay(0.1), level = ctx.createGain();
  room.buffer = ir; pre.delayTime.value = 0.018; level.gain.value = 0.75;
  hall = ctx.createGain(); hall.connect(pre).connect(room).connect(level).connect(master);
  await Promise.all([...files].map(async ([k, p]) => {
    const raw = await p;
    if (!raw) return;
    try {
      const buf = await ctx.decodeAudioData(raw.slice(0)), d = buf.getChannelData(0);
      let peak = 0, start = 0;
      for (const v of d) peak = Math.max(peak, Math.abs(v));
      while (start < d.length && Math.abs(d[start]) < peak * 0.03) start++; // saute le silence d'encodage
      clips.set(k, { buf, start: Math.max(0, start / ctx.sampleRate - 0.002), gain: 0.9 / (peak || 1) });
    } catch { /* extrait illisible : on s'en passe */ }
  }));
}

function out(node, vol, wet, pan = 0) {
  const g = ctx.createGain(), p = ctx.createStereoPanner(), w = ctx.createGain();
  g.gain.value = vol; p.pan.value = pan; w.gain.value = wet;
  node.connect(g).connect(p);
  p.connect(dry); p.connect(w).connect(hall);
}
const last = {};
/** Joue un extrait au hasard dans sa famille, jamais deux fois le même de suite. */
function hit(name, { vol = 0.6, rate = 1, at = 0, wet = 0.25, pan = 0, low = 0 } = {}) {
  const n = BANK[name];
  let i = Math.floor(Math.random() * n);
  if (n > 1 && i === last[name]) i = (i + 1) % n;
  last[name] = i;
  const c = clips.get(name + i);
  if (!c) return;
  const s = ctx.createBufferSource();
  s.buffer = c.buf;
  s.playbackRate.value = rate * (0.96 + Math.random() * 0.08);
  let node = s;
  if (low) { node = ctx.createBiquadFilter(); node.type = 'lowpass'; node.frequency.value = low; s.connect(node); }
  out(node, vol * c.gain, wet, pan);
  s.start(ctx.currentTime + at, c.start);
}
/** Basse de choc : une note qui plonge. */
function sub(vol, { from = 130, to = 36, dur = 0.5, at = 0 } = {}) {
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + dur * 0.35);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); out(g, vol, 0.08);
  o.start(t); o.stop(t + dur + 0.02);
}
/** Souffle d'air filtré : montée avant un grand coup, ou sifflement. */
function air(vol, { from = 300, to = 3000, dur = 0.4, at = 0, swell = true, q = 1.4 } = {}) {
  const t = ctx.currentTime + at, n = Math.ceil(ctx.sampleRate * dur), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) { const x = i / n; d[i] = (Math.random() * 2 - 1) * (swell ? x ** 2.4 * Math.min(1, (1 - x) * 30) : Math.sin(Math.PI * x) ** 2); }
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
  s.buffer = b; f.type = 'bandpass'; f.Q.value = q;
  f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
  s.connect(f); out(f, vol, 0.3); s.start(t);
}
/** Corde pincée (Karplus-Strong) : le luth de la cour. */
const strings = new Map();
function lute(freq, { vol = 0.4, at = 0, pan = 0, wet = 0.5, steel = false } = {}) {
  const key = freq + (steel ? 's' : ''), soft = steel ? 0.12 : 0.5; // une corde d'acier perd moins ses aigus
  let b = strings.get(key);
  if (!b || b.sampleRate !== ctx.sampleRate) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 1.9), N = Math.round(sr / freq - soft); // compense le retard du filtre
    b = ctx.createBuffer(1, len, sr);
    const d = b.getChannelData(0);
    let prev = 0, mean = 0;
    for (let i = 0; i < N; i++) { prev += (Math.random() * 2 - 1 - prev) * (steel ? 0.95 : 0.55); d[i] = prev; mean += prev / N; }
    for (let i = 0; i < N; i++) d[i] -= mean; // un décalage constant, inaudible, fausserait le volume
    for (let i = N; i < len; i++) d[i] = 0.997 * (d[i - N] * (1 - soft) + d[i - N - (i > N ? 1 : 0)] * soft);
    for (let i = 0; i < 2000; i++) d[len - 1 - i] *= i / 2000;
    // Chaque corde part d'un bruit aléatoire : on égalise son niveau.
    let power = 0;
    const head = Math.floor(sr * 0.3);
    for (let i = 0; i < head; i++) power += d[i] * d[i];
    const level = 0.13 / Math.sqrt(power / head || 1);
    for (let i = 0; i < len; i++) d[i] *= level;
    strings.set(key, b);
  }
  const s = ctx.createBufferSource();
  s.buffer = b; out(s, vol, wet, pan); s.start(ctx.currentTime + at);
}
const D = { Gs3: 207.7, D2: 73.4, A2: 110, D3: 146.8, F3: 174.6, G3: 196, A3: 220, Bb3: 233.1, C4: 261.6, D4: 293.7, E4: 329.6, F4: 349.2, Fs4: 370, G4: 392, A4: 440, D5: 587.3, Fs5: 740 };
const strum = (notes, step = 0.045, o = {}) => notes.forEach((n, i) => lute(D[n], { ...o, at: (o.at ?? 0) + i * step, pan: (i / notes.length - 0.5) * 0.5 }));

// Une note par rang, de l'As (grave) au Roi (aigu), en ré mineur : lire sa main compose une mélodie.
export const NOTES = [146.83, 164.81, 174.61, 196, 220, 233.08, 261.63, 293.66, 329.63, 349.23, 392, 440, 587.33];

/** Son frappé : des partiels [rapport, niveau, durée] qui s'éteignent chacun à leur rythme. */
function struck(freq, partials, { vol = 0.3, wet = 0.5, at = 0 } = {}) {
  const t = ctx.currentTime + at, mix = ctx.createGain();
  for (const [ratio, level, dur] of partials) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = freq * ratio;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(level, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(mix);
    o.start(t); o.stop(t + dur + 0.02);
  }
  out(mix, vol, wet);
}
// Un instrument par enseigne : le rang donne la note, l'enseigne donne le timbre.
const VOICES = {
  H: (f, v = 1, at = 0) => lute(f, { vol: 0.34 * v, wet: 0.4, at }),
  D: (f, v = 1, at = 0) => struck(f, [[1, 1, 1.5], [2, 0.45, 1.1], [3, 0.3, 0.7], [5.4, 0.22, 0.35], [8.9, 0.1, 0.15]], { vol: 0.14 * v, wet: 0.85, at }), // carillon de verre
  C: (f, v = 1, at = 0) => { struck(f, [[1, 1, 0.75], [3.95, 0.35, 0.16], [9.2, 0.14, 0.05]], { vol: 0.3 * v, wet: 0.25, at }); hit('tap', { vol: 0.3 * v, rate: 1.1, wet: 0.1, at }); }, // marimba
  S: (f, v = 1, at = 0) => { lute(f, { vol: 0.3 * v, wet: 0.45, steel: true, at }); lute(f * 2, { vol: 0.1 * v, wet: 0.45, steel: true, at }); hit('slash', { vol: 0.05 * v, rate: 1.7, wet: 0.3, at }); }, // clavecin d'acier
};

let mutedVoices = false;
/** Pour les mesures : coupe les thèmes, et révèle ainsi ce qu'ils ajoutent au mixage. */
export const withoutThemes = (v) => { mutedVoices = v; };

// Thème de chaque rang, en [note, instant] : Valet vif, Dame sinueuse, Roi lent et grave.
const THEMES = {
  11: [['D3', 0], ['F3', 0.13], ['A3', 0.26], ['D4', 0.39]],
  12: [['A3', 0], ['F4', 0.2], ['E4', 0.4], ['D4', 0.6], ['A3', 0.8]],
  13: [['D2', 0], ['D3', 0], ['A2', 0.36], ['F3', 0.72], ['D2', 1.08], ['D3', 1.08], ['A3', 1.08]],
};
/** Joue une suite de notes avec l'instrument de la figure. */
const sing = (card, notes, vol = 1, at = 0) => (mutedVoices ? null : notes.forEach(([n, t]) => VOICES[card[0]](D[n], vol, at + t)));
const theme = (card) => THEMES[card.slice(1)];

// Matière propre à chaque enseigne, ajoutée à l'impact.
const FLESH = {
  H: (v) => { hit('punch', { vol: v, rate: 0.8 }); hit('cloth', { vol: v * 0.5 }); },
  D: (v) => { hit('glass', { vol: v * 0.8, wet: 0.4 }); hit('glass', { vol: v * 0.5, rate: 1.3, at: 0.05, wet: 0.5, pan: 0.4 }); },
  C: (v) => { hit('wood', { vol: v, rate: 0.85 }); hit('wood', { vol: v * 0.6, rate: 1.1, at: 0.06, pan: -0.3 }); },
  S: (v) => { hit('plate', { vol: v * 0.8, wet: 0.45 }); hit('slash', { vol: v * 0.7, rate: 1.15 }); },
  X: () => {},
};

const SOUNDS = {
  pick: () => { hit('tap', { vol: 0.6, rate: 1.4, wet: 0.05 }); hit('card', { vol: 0.22, rate: 1.5, wet: 0.05 }); },
  info: ({ suit = 'H', rank } = {}) => {
    if (rank) return VOICES[suit](NOTES[rank - 1], 1.7);
    lute(D.D4, { vol: 0.45 }); lute(415.3, { vol: 0.45, at: 0.09 }); // le Bouffon sonne faux, exprès
  },
  card: () => { hit('card', { vol: 0.6, wet: 0.12 }); hit('tap', { vol: 0.4, at: 0.07, wet: 0.1 }); },
  turn: () => strum(['D4', 'A4'], 0.11, { vol: 0.34 }),
  /** Élan : discret pour un petit coup, montée menaçante pour un grand. */
  wind: ({ tier, ms }) => {
    if (tier === 1) return air(0.25, { from: 900, to: 2600, dur: ms / 1000 + 0.05 });
    air(0.22 * tier, { from: 220, to: 1500 + tier * 700, dur: ms / 1000 });
    if (tier > 2) hit('slash', { vol: 0.35, rate: 0.7, wet: 0.5 });
    if (tier === 4) { hit('creak', { vol: 0.5, rate: 0.6, wet: 0.5 }); sub(0.35, { from: 38, to: 74, dur: ms / 1000 }); }
  },
  hit: ({ tier, suits }) => {
    const v = [0, 0.4, 0.58, 0.75, 0.9][tier];
    hit('slash', { vol: v * 0.7, rate: 1.25 - tier * 0.11 });
    hit('punch', { vol: v, rate: 1.15 - tier * 0.13, wet: 0.15 });
    for (const s of suits) FLESH[s]?.(v * 0.62);
    if (tier > 1) { hit('stone', { vol: v * 0.7, rate: 1.05 - tier * 0.1, at: 0.015, wet: 0.35 }); sub(v * 0.7, { dur: 0.2 + tier * 0.14 }); }
    if (tier > 2) { hit('stone', { vol: 0.5, rate: 0.75, at: 0.09, pan: -0.5, wet: 0.5 }); hit('plate', { vol: 0.35, rate: 0.55, wet: 0.7 }); }
    if (tier > 3) {
      hit('bell', { vol: 0.5, rate: 0.42, wet: 0.9 }); hit('door', { vol: 0.8, rate: 0.5, wet: 0.6 }); sub(0.9, { from: 95, to: 27, dur: 1.25, at: 0.02 });
      for (let i = 0; i < 7; i++) hit('stone', { vol: 0.3 - i * 0.03, rate: 0.9 + Math.random() * 0.7, at: 0.22 + i * 0.11 + Math.random() * 0.06, pan: Math.random() * 1.6 - 0.8, wet: 0.5 });
    }
  },
  strike: ({ atk = 10, card = 'H11' }) => {
    sing(card, [['D3', 0], ['Gs3', 0], ['D2', 0.02]], 2.8, 0.27); // accord dissonant, au moment du choc
    const k = atk / 20;
    air(0.5, { from: 180, to: 1300, dur: 0.27 });
    hit('slash', { vol: 0.5, rate: 0.7, at: 0.17 });
    hit('punch', { vol: 0.6 + k * 0.35, rate: 0.85 - k * 0.2, at: 0.27 }); hit('plate', { vol: 0.35 + k * 0.2, rate: 0.7, at: 0.28, wet: 0.5 });
    sub(0.5 + k * 0.4, { from: 110, to: 30, dur: 0.4 + k * 0.5, at: 0.27 });
  },
  H: () => { strum(['D4', 'F4', 'A4', 'D5'], 0.085, { vol: 0.34 }); hit('cloth', { vol: 0.3 }); },
  D: ({ n = 3 } = {}) => { for (let i = 0; i < Math.min(n, 7); i++) hit('card', { vol: 0.45, rate: 1.15, at: i * 0.075, pan: i * 0.12 - 0.3, wet: 0.1 }); hit('coins', { vol: 0.32, at: 0.05 }); },
  S: () => { hit('plate', { vol: 0.5, rate: 1.05, wet: 0.5 }); hit('slash', { vol: 0.35, rate: 0.9, at: 0.03 }); lute(D.D3, { vol: 0.3 }); },
  immune: () => { hit('plate', { vol: 0.45, rate: 1.5, wet: 0.2 }); hit('tap', { vol: 0.6, rate: 0.7 }); },
  defeat: ({ card = 'H11' } = {}) => {
    // La fin de son thème à l'envers, qui ralentit. Assez court pour laisser entrer l'ennemi suivant.
    sing(card, [...theme(card)].reverse().slice(0, 4).map(([n], i) => [n, 0.14 * i + 0.03 * i * i]), 3);
    hit('creak', { vol: 0.5, rate: 0.7 });
    for (let i = 0; i < 12; i++) hit('stone', { vol: 0.5 - i * 0.035, rate: 0.6 + Math.random() * 0.6, at: 0.08 + i * 0.085, pan: Math.random() * 1.4 - 0.7, wet: 0.45 });
    hit('door', { vol: 0.8, rate: 0.55, at: 0.55, wet: 0.6 }); sub(0.8, { from: 90, to: 25, dur: 1.2, at: 0.5 });
  },
  exact: ({ card = 'H11' } = {}) => { sing(card, ['D3', 'A3', 'D4', 'Fs4', 'A4', 'D5'].map((n, i) => [n, i * 0.085]), 1.7); hit('bell', { vol: 0.35, rate: 0.9, at: 0.1, wet: 0.9 }); hit('coins', { vol: 0.3, at: 0.35 }); },
  enemy: ({ card = 'H11' } = {}) => { hit('bell', { vol: 0.45, rate: 0.4, wet: 0.9 }); hit('door', { vol: 0.5, rate: 0.6, wet: 0.6 }); sub(0.35, { from: 60, to: 32, dur: 1.1 }); sing(card, theme(card), 3, 0.2); },
  jester: () => { strum(['A4', 'D5', 'G4', 'C4', 'Fs5'], 0.085, { vol: 0.32 }); hit('coins', { vol: 0.45 }); hit('glass', { vol: 0.5, at: 0.4, wet: 0.6 }); },
  won: () => { strum(['D3', 'A3', 'D4', 'F4'], 0.05, { vol: 0.4 }); strum(['G3', 'Bb3', 'D4', 'G4'], 0.05, { vol: 0.4, at: 0.65 }); strum(['D3', 'A3', 'D4', 'Fs4', 'A4', 'D5'], 0.06, { vol: 0.46, at: 1.3, wet: 0.8 }); for (const at of [0, 0.65, 1.3]) hit('bell', { vol: 0.35, rate: 0.6, at, wet: 0.9 }); },
  lost: () => { ['D4', 'C4', 'Bb3', 'A3', 'F3', 'D3'].forEach((n, i) => lute(D[n], { vol: 0.42, at: i * 0.27, wet: 0.8 })); for (const at of [0, 1.35]) hit('bell', { vol: 0.6, rate: 0.35, at, wet: 1 }); sub(0.6, { from: 60, to: 26, dur: 1.6, at: 1.35 }); },
};
export const soundNames = Object.keys(SOUNDS);
export const trigger = (name, arg = {}) => SOUNDS[name](arg);

let listener = () => {};
export const onSound = (fn) => { listener = fn; };

/** Ouvre la sortie audio à la demande. Renvoie null si le navigateur n'en a pas. */
export function boot() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!ctx && Ctx) setup(new Ctx({ latencyHint: 'interactive' }));
  return ctx ?? null;
}
export function play(name, arg) {
  if (!levels.fx) return;
  try {
    if (!boot()) return;
    if (ctx.state === 'suspended') ctx.resume();
    trigger(name, arg);
    listener(name, arg);
  } catch (e) { console.warn('son', e); }
}
// Les navigateurs n'autorisent le son qu'après un geste : on prépare tout au premier.
addEventListener('pointerdown', () => { try { boot(); } catch { /* pas de son */ } }, { once: true });

/** Règle un volume ('fx' ou 'music'), de 0 à 1, et le mémorise. */
export function setVolume(kind, v) {
  levels[kind] = v;
  if (kind === 'fx' && ctx) master.gain.setTargetAtTime(v, ctx.currentTime, 0.02);
  try { localStorage.setItem('ke-levels', JSON.stringify(levels)); } catch { /* stockage indisponible */ }
}
