// Bruitages synthétisés : aucun fichier à charger.
let ctx, master, muted = false;
try { muted = localStorage.getItem('ke-muted') === '1'; } catch { /* stockage indisponible */ }

function ready() {
  if (muted) return null;
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0.32;
    master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
function tone(freq, dur, { type = 'triangle', to = freq, vol = 0.5, at = 0 } = {}) {
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, { freq = 1800, to = freq, q = 1, vol = 0.5, at = 0 } = {}) {
  const t = ctx.currentTime + at, buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = buf; f.type = 'bandpass'; f.Q.value = q;
  f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(master);
  s.start(t);
}
const bell = (f, at = 0, vol = 0.3) => [1, 2.76, 5.4].forEach((k, i) => tone(f * k, 1.9 / (i + 1), { type: 'sine', vol: vol / (i + 1), at }));

const SOUNDS = {
  pick: () => noise(0.04, { freq: 3200, vol: 0.25 }),
  card: () => noise(0.13, { freq: 2400, to: 700, vol: 0.7 }),
  turn: () => { tone(520, 0.16, { vol: 0.3 }); tone(780, 0.26, { vol: 0.3, at: 0.1 }); },
  hit: () => { tone(150, 0.3, { to: 42, vol: 0.95 }); noise(0.2, { freq: 900, to: 180, vol: 0.8 }); },
  strike: () => { noise(0.3, { freq: 380, to: 2600, vol: 0.4 }); tone(92, 0.55, { type: 'sawtooth', to: 34, vol: 0.55, at: 0.26 }); noise(0.3, { freq: 420, to: 90, vol: 0.9, at: 0.26 }); },
  H: () => [392, 494, 587].forEach((f, i) => tone(f, 0.5, { type: 'sine', vol: 0.3, at: i * 0.07 })),
  D: () => [0, 1, 2, 3].forEach((i) => noise(0.05, { freq: 2600 + i * 300, vol: 0.45, at: i * 0.065 })),
  S: () => { tone(1250, 0.35, { type: 'square', to: 1180, vol: 0.1 }); tone(310, 0.4, { vol: 0.45 }); },
  immune: () => tone(190, 0.28, { type: 'square', to: 140, vol: 0.2 }),
  defeat: () => { for (let i = 0; i < 9; i++) noise(0.18, { freq: 1300 - i * 110, to: 110, vol: 0.6, at: i * 0.08 }); tone(98, 1.1, { to: 28, vol: 0.8 }); },
  exact: () => [523, 659, 784, 1047].forEach((f, i) => bell(f, i * 0.11, 0.2)),
  enemy: () => { bell(110, 0, 0.55); bell(116, 0.02, 0.2); },
  jester: () => [660, 880, 740, 990, 1320].forEach((f, i) => tone(f, 0.13, { type: 'square', vol: 0.11, at: i * 0.075 })),
  won: () => [392, 523, 659, 784, 1047].forEach((f, i) => bell(f, i * 0.16, 0.3)),
  lost: () => [196, 185, 155, 98].forEach((f, i) => bell(f, i * 0.36, 0.4)),
};
export function play(name) { try { if (ready()) SOUNDS[name]?.(); } catch { /* le son n'est jamais bloquant */ } }
export const isMuted = () => muted;
export function toggleMute() {
  muted = !muted;
  try { localStorage.setItem('ke-muted', muted ? '1' : '0'); } catch { /* idem */ }
  if (!muted) play('turn');
  return muted;
}
