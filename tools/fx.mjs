// Contrôle des effets : planche d'images par palier de coup (.shots/fx-N.png), et mesures de chaque son.
// Usage : npm start, puis node tools/fx.mjs <images|sons> [url]
import { chromium } from 'playwright-core';
const [, , part = 'images', url = 'http://localhost:3000/'] = process.argv;
const b = await chromium.launch({ channel: 'msedge', args: ['--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 960, height: 600 } });
let bad = 0;
p.on('pageerror', (e) => { bad++; console.log('ERREUR', e.message); });
p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) || m.text().startsWith('thème')) console.log(m.text().slice(0, 600)); });
await p.route('**/_lab.html', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><style>body{margin:0}canvas{width:100vw;height:100vh;display:block}</style><canvas id=c></canvas>' }));
await p.goto(url + '_lab.html');
if (part === 'images') {
  await p.evaluate(async () => { const m = await import('./js/scene.js'); window.m = m; window.stage = new m.Stage(document.querySelector('#c')); stage.frameFor('game'); await stage.show('D12'); });
  for (const [tier, suits, times] of [[1, ['H'], [150, 260, 400]], [2, ['C'], [170, 280, 450]], [3, ['D'], [300, 440, 700]], [4, ['S', 'H'], [560, 690, 1000]]]) {
    const shots = await p.evaluate(async ({ tier, suits, times }) => {
      const out = [], c = document.querySelector('#c'), t0 = performance.now();
      stage.blow({ tier, suits, doubled: false }, () => {});
      for (const t of times) {
        while (performance.now() - t0 < t) await new Promise(requestAnimationFrame);
        await new Promise((r) => { const o = stage.press.print; stage.press.print = function (...a) { o.apply(this, a); stage.press.print = o; const k = document.createElement('canvas'); k.width = 640; k.height = 400; k.getContext('2d').drawImage(c, 0, 0, 640, 400); out.push(k.toDataURL('image/png')); r(); }; });
      }
      return out;
    }, { tier, suits, times });
    const q = await b.newPage({ viewport: { width: 1920, height: 400 } });
    await q.setContent(`<body style="margin:0;display:flex">${shots.map((s) => `<img src="${s}">`).join('')}`);
    await q.screenshot({ path: `.shots/fx-${tier}.png` }); await q.close();
    await p.waitForTimeout(1600);
  }
} else {
  const rows = await p.evaluate(async () => {
    const a = await import('./js/audio.js'), out = [];
    const list = a.soundNames.flatMap((n) => (n === 'hit' || n === 'wind' ? [1, 2, 3, 4].map((tier) => [n, { tier, suits: ['S'], ms: 400 }, n + tier]) : ['enemy', 'strike', 'defeat', 'exact'].includes(n)
        ? ['H11', 'D12', 'C13', 'S13'].map((card) => [n, { atk: 20, card }, `${n} ${card}`]) : [[n, {}, n]]));
    for (const [n, arg, label] of list) {
      const c = new OfflineAudioContext(2, 44100 * 4, 44100);
      await a.setup(c); a.trigger(n, arg);
      const r = await c.startRendering(), d = r.getChannelData(0), e = r.getChannelData(1);
      let peak = 0, end = 0, nan = false, best = 0, acc = 0;
      for (let i = 0; i < d.length; i++) {
        const v = Math.max(Math.abs(d[i]), Math.abs(e[i])); if (!(v >= 0)) nan = true;
        if (v > peak) peak = v; if (v > 0.01) end = i;
        acc += d[i] * d[i]; if (i % 4410 === 4409) { best = Math.max(best, acc / 4410); acc = 0; }
      }
      out.push({ son: label, crête: +peak.toFixed(2), 'force dB': Math.round(10 * Math.log10(best + 1e-9)), 'durée s': +(end / 44100).toFixed(2), nan });
    }
    // Le thème d'un ennemi s'entend-il dans le fracas ? Gain d'énergie entre 200 et 2000 Hz, en dB.
    const heard = {};
    for (const n of ['enemy', 'strike', 'defeat']) for (const card of ['H13', 'D11', 'C12', 'S13']) {
      const band = [];
      for (const off of [false, true]) {
        const c = new OfflineAudioContext(2, 66150, 44100); let e = 0;
        a.withoutThemes(off); await a.setup(c); a.trigger(n, { atk: 20, card });
        const buf = await c.startRendering(), f = new OfflineAudioContext(1, 66150, 44100), s = f.createBufferSource(), hp = f.createBiquadFilter(), lp = f.createBiquadFilter();
        hp.type = 'highpass'; hp.frequency.value = 200; lp.frequency.value = 2000; s.buffer = buf; s.connect(hp).connect(lp).connect(f.destination); s.start();
        for (const v of (await f.startRendering()).getChannelData(0)) e += v * v;
        band.push(10 * Math.log10(e));
      }
      (heard[n] ??= {})[card] = +(band[0] - band[1]).toFixed(1);
    }
    a.withoutThemes(false);
    console.log('thème audible (dB) ' + JSON.stringify(heard));
    // Justesse : hauteur mesurée de la note de chaque rang, par autocorrélation.
    const notes = [];
    for (const suit of 'HDCS') {
      const row = { enseigne: suit, pireÉcart: 0, fortMin: 0, fortMax: -99 };
      for (let rank = 1; rank <= 13; rank++) {
        const c = new OfflineAudioContext(2, 30000, 44100);
        await a.setup(c); a.trigger('info', { suit, rank });
        const d = (await c.startRendering()).getChannelData(0), at = (l) => { let s = 0; for (let i = 6000; i < 14000; i++) s += d[i] * d[i + l]; return s; };
        const want = 44100 / a.NOTES[rank - 1];
        let best = 0, top = -Infinity, e = 0;
        for (let l = Math.floor(want * 0.7); l < want * 1.4; l++) { const v = at(l); if (v > top) { top = v; best = l; } }
        const [x, y, z] = [at(best - 1), top, at(best + 1)], cents = Math.round(1200 * Math.log2(want / (best + (x - z) / (2 * (x - 2 * y + z)))));
        if (Math.abs(cents) > Math.abs(row.pireÉcart)) row.pireÉcart = cents;
        for (let i = 0; i < 13230; i++) e += d[i] * d[i];
        const db = Math.round(10 * Math.log10(e / 13230 + 1e-9));
        row.fortMin = Math.min(row.fortMin, db); row.fortMax = Math.max(row.fortMax, db);
      }
      notes.push(row);
    }
    return [out, notes];
  }).then(([out, notes]) => { console.table(notes); // 25 cents (un quart de demi-ton) : l'écho aléatoire brouille la mesure d'une quinzaine de cents.
    const off = notes.filter((n) => Math.abs(n.pireÉcart) > 25 || n.fortMax - n.fortMin > 6); bad += off.length; for (const n of off) console.log('HORS TOLÉRANCE', JSON.stringify(n)); return out; });
  console.table(rows);
  const off = rows.filter((r) => r.nan || r.crête < 0.02 || r.crête > 0.99); bad += off.length;
  for (const r of off) console.log('HORS TOLÉRANCE', JSON.stringify(r));
}
await b.close();
console.log(part, bad ? 'ÉCHEC' : 'OK'); process.exit(bad ? 1 : 0);
