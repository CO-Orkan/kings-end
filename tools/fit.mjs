// Vérifie que rien ne déborde du salon, avec les ID et noms les plus larges. Usage : npm start, puis node tools/fit.mjs [url]
import { chromium } from 'playwright-core';
const b = await chromium.launch({ channel: 'msedge' });
let bad = 0;
const p = await b.newPage();
await p.goto(process.argv[2] ?? 'http://localhost:3000/');
await p.click('[value=create]');
await p.waitForSelector('.code', { timeout: 25000 });
await p.evaluate(() => document.fonts.ready);
for (const [width, height] of [[1920, 1080], [1366, 768], [900, 700], [430, 932], [390, 844], [360, 640], [320, 568]]) {
  await p.setViewportSize({ width, height });
  for (const code of ['WWWWW', 'MHYYW', 'LJTFE']) {
    const r = await p.evaluate((code) => {
      const c = document.querySelector('.code'), box = document.querySelector('.lobby');
      c.textContent = code;
      document.querySelector('.seats span').textContent = 'WWWWWWWWWWWWWWWW';
      const s = getComputedStyle(box), right = box.getBoundingClientRect().right - parseFloat(s.borderRightWidth) - parseFloat(s.paddingRight);
      const range = document.createRange(); range.selectNodeContents(c);
      const over = [...box.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().right > right + 0.6).map((e) => e.className || e.tagName);
      return { px: Math.round(range.getBoundingClientRect().width), room: Math.round(right - box.getBoundingClientRect().left), text: range.getBoundingClientRect().right > right + 0.6, over, page: document.documentElement.scrollWidth > innerWidth || box.getBoundingClientRect().right > innerWidth };
    }, code);
    const ko = r.text || r.over.length || r.page; if (ko) bad++;
    if (ko || code === 'WWWWW') console.log(ko ? 'KO' : 'ok', `${width}×${height}`, code, JSON.stringify(r));
  }
  if (width === 1366 || width === 390) { await p.evaluate(() => { document.querySelector('.code').textContent = 'MHYYW'; document.querySelector('.seats span').textContent = 'Nesmir'; }); await p.screenshot({ path: `.shots/fit-${width}.png` }); }
}
await b.close();
process.exit(bad ? 1 : 0);
