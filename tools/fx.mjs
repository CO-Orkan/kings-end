// Contrôle des effets : planche d'images par palier de coup (.shots/fx-N.png), et mesures de chaque son.
// Usage : npm start, puis node tools/fx.mjs <images|sons> [url]
import { chromium } from 'playwright-core';
const [, , part = 'images', url = 'http://localhost:3000/'] = process.argv;
const b = await chromium.launch({ channel: 'msedge', args: ['--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 960, height: 600 } });
let bad = 0;
p.on('pageerror', (e) => { bad++; console.log('ERREUR', e.message); });
p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(m.text().slice(0, 600)); });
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
    const list = a.soundNames.flatMap((n) => (n === 'hit' || n === 'wind' ? [1, 2, 3, 4].map((tier) => [n, { tier, suits: ['S'], ms: 400 }, n + tier]) : [[n, n === 'strike' ? { atk: 20 } : {}, n]]));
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
    return out;
  });
  console.table(rows);
  bad += rows.filter((r) => r.nan || r.crête < 0.02 || r.crête > 0.99).length;
}
await b.close();
console.log(part, bad ? 'ÉCHEC' : 'OK'); process.exit(bad ? 1 : 0);
