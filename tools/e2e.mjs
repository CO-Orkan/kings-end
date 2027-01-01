// Scénarios dans de vrais navigateurs, à travers le vrai courtier PeerJS.
// Usage : npm start, puis node tools/e2e.mjs <duo|quatre|solo|solofin|fiche|musique> [url]
import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
const [, , part = 'duo', url = 'http://localhost:3000/'] = process.argv;
await mkdir('.shots', { recursive: true });
const b = await chromium.launch({ channel: 'msedge', args: ['--ignore-gpu-blocklist'] });
let failed = false;
const opened = [];
const say = (...a) => console.log(`[${part}]`, ...a);
const check = (ok, what) => { say(ok ? 'ok  ' : 'KO  ', what); if (!ok) failed = true; };
const shot = (p, n) => p.screenshot({ path: `.shots/${n}.png` });
async function player(name, viewport = { width: 1000, height: 700 }, mobile = false) {
  const ctx = await b.newContext({ viewport, hasTouch: mobile, deviceScaleFactor: mobile ? 2 : 1 });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => { failed = true; say(name, 'ERREUR', e.message); });
  p.setDefaultTimeout(12000);
  opened.push([name, p]);
  await p.goto(url);
  await p.fill('[name=name]', name);
  return p;
}
async function host(p) { await p.click('[value=create]'); return p.locator('.code').textContent({ timeout: 25000 }); }
async function join(p, code) { await p.fill('[name=code]', code.toLowerCase()); await p.click('[value=join]'); }

/** Joue un coup simple avec le premier joueur qui a la main. */
async function step(players) {
  for (const p of players) {
    if (await p.locator('[data-choose]').count()) { await p.locator('[data-choose]').first().click(); return true; }
    if (await p.locator('[data-do=suggest]').count()) {
      await p.click('[data-do=suggest]'); await p.click('[data-do=suffer]:not([disabled])', { timeout: 3000 }); return true;
    }
    if (await p.locator('[data-do=play]').count()) {
      const cards = p.locator('.hand .card');
      if (!(await cards.count())) { await p.click('[data-do=yield]:not([disabled]), [data-do=soloJester]', { timeout: 3000 }); return true; }
      await cards.nth(Math.min(await cards.count() - 1, 4)).click({ position: { x: 12, y: 20 } });
      await p.click('[data-do=play]:not([disabled])', { timeout: 3000 }); return true;
    }
  }
  await players[0].waitForTimeout(120);
  return false;
}
const settled = (ps) => Promise.race(ps.map((p) => p.waitForSelector('.end, [data-do=play], [data-do=suggest]', { timeout: 20000 })));

const scenarios = {
  async duo() {
    const a = await player('Ana', { width: 1440, height: 860 });
    const code = await host(a);
    const c = await player('Bastien', { width: 390, height: 844 }, true);
    await join(c, code);
    await a.waitForSelector('.seats li:nth-child(2):not(.free)', { timeout: 30000 });
    await shot(a, '3-salon'); await shot(c, '3-salon-mobile');
    await a.click('[data-do=start]');
    await settled([a, c]); await a.waitForTimeout(500);
    await shot(a, '4-partie'); await shot(c, '4-partie-mobile');
    let n = 0, stage = 0;
    for (let i = 0; i < 1500 && !(await a.locator('.end').count()); i++) {
      if (!(await step([a, c]))) continue;
      if (++n === 1) { await a.waitForTimeout(650); await shot(a, '5-coup'); }
      if ((n === 2 && stage === 0) || (n === 4 && stage === 1)) {
        await settled([a, c]);
        if (await a.locator('.end').count()) break;
        const p = stage++ ? a : c;
        for (const q of [a, c]) await q.waitForSelector('.orders > *', { timeout: 15000 }); // animations finies des deux côtés
        const hand = () => p.locator('.hand .card').evaluateAll((l) => l.map((x) => x.dataset.card).join(' '));
        const before = await hand();
        await p.reload(); await p.waitForSelector('.hand .card', { timeout: 40000 });
        const after = await hand();
        check(after === before, `${p === a ? 'hôte' : 'invité'} rechargé, main identique (${before}${after === before ? '' : ' → ' + after})`);
        await a.locator('.players li:nth-child(2):not(.off)').waitFor({ timeout: 40000 });
        if (stage === 2) for (const q of [a, c]) await q.emulateMedia({ reducedMotion: 'reduce' }); // la suite n'a plus besoin des effets
      }
    }
    await a.waitForSelector('.end', { timeout: 15000 }); await c.waitForSelector('.end', { timeout: 15000 });
    await shot(a, '7-fin'); await shot(c, '7-fin-mobile');
    say(n, 'coups.', await a.locator('.end p').textContent());
    await a.click('[data-do=again]'); await c.waitForSelector('.lobby', { timeout: 10000 });
    check(true, 'retour au salon ensemble');
    await a.click('[data-do=leave]');
    await c.waitForSelector('.err', { timeout: 20000 });
    check(/fermé/.test(await c.locator('.err').textContent()), "l'invité est prévenu quand l'hôte ferme");
  },
  async quatre() {
    const names = ['Ana', 'Bastien', 'Cleo', 'Dan', 'Eve'];
    const ps = await Promise.all(names.map((n) => player(n)));
    const code = await host(ps[0]);
    for (const p of ps.slice(1, 4)) { await join(p, code); await p.waitForSelector('.lobby', { timeout: 30000 }); }
    await join(ps[4], code);
    await ps[4].waitForSelector('.err', { timeout: 30000 });
    check(/complète/.test(await ps[4].locator('.err').textContent()), 'cinquième joueur refusé');
    await ps[0].click('[data-do=start]');
    await settled(ps.slice(0, 4));
    check((await Promise.all(ps.slice(0, 4).map((p) => p.locator('.hand .card').count()))).every((n) => n === 5), '4 mains de 5 cartes');
    await ps[2].click('[data-do=emotes]'); await ps[2].click('[data-emote="1"]');
    await ps[0].waitForSelector('.bubble', { timeout: 3000 }); check(true, 'réplique visible chez les autres');
    await shot(ps[0], '4-quatre');
    await ps[3].context().close();
    await ps[0].locator('.players li:nth-child(4).off').waitFor({ timeout: 20000 }); check(true, 'départ détecté');
    await ps[4].waitForTimeout(20500);
    await join(ps[4], code);
    await ps[4].waitForSelector('.hand', { timeout: 30000 });
    check(/Eve/.test(await ps[0].locator('.players li').nth(3).textContent()), 'remplaçante assise en cours de partie');
  },
  async solo() {
    const p = await player('Zoe', { width: 1366, height: 768 });
    await p.waitForTimeout(1800); await shot(p, '1-accueil');
    await join(p, 'ZZZZZ');
    await p.waitForSelector('.err', { timeout: 30000 });
    check(/Aucune partie/.test(await p.locator('.err').textContent()), 'ID inconnu signalé');
    await p.click('[value=solo]'); await settled([p]); await p.waitForTimeout(400);
    await p.locator('.hand .card').nth(3).click({ position: { x: 12, y: 20 } }); await p.waitForTimeout(300); await shot(p, '8-solo');
    await p.click('[data-do=soloJester]'); await p.waitForTimeout(900); await settled([p]);
    check(/×1/.test(await p.locator('[data-do=soloJester]').textContent()), 'Bouffon solo consommé');
    await p.click('[data-do=rules]'); await p.waitForTimeout(200); await shot(p, '9-regles'); await p.click('[data-do=close]');
  },
  /** Fiche de carte : anneau, annulation au mouvement, ouverture, appui long. */
  async fiche() {
    const p = await player('Zoe', { width: 1366, height: 768 });
    await p.click('[value=solo]'); await settled([p]); await p.waitForTimeout(500);
    const vis = (q) => p.locator(q).isVisible(), box = await p.locator('.hand .card').nth(2).boundingBox();
    const x = box.x + 30, y = box.y + 60;
    // Minuté dans la page : le résultat ne dépend pas de la charge de la machine.
    const seen = await p.evaluate(async ([x, y]) => {
      const el = document.querySelectorAll('.hand .card')[2], out = [];
      const move = (dx) => el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: x + dx, clientY: y }));
      const nap = (ms) => new Promise((r) => setTimeout(r, ms)), look = () => out.push([!document.querySelector('.dwell').hidden, !document.querySelector('.tip').hidden].join());
      move(0); await nap(400); look();      // anneau
      move(14); look();                     // annulé aussitôt
      await nap(400); look();               // nouvel anneau
      move(28); await nap(400); look();     // encore annulé, puis nouvel anneau : toujours pas de fiche
      await nap(700); look();               // immobile : fiche
      return out.join(' ');
    }, [x, y]);
    check(seen === 'true,false false,false true,false true,false false,true', `anneau, annulation par mouvement, puis fiche (${seen})`);
    await p.mouse.move(600, 300); await p.waitForTimeout(100);
    await p.mouse.move(x, y); await p.waitForSelector('.dwell:not([hidden])'); await shot(p, 'fiche-anneau');
    await p.waitForSelector('.tip:not([hidden])'); await shot(p, 'fiche-ouverte');
    say(await p.locator('.tip').innerText());
    await p.mouse.move(600, 300); await p.waitForTimeout(60);
    check(!(await vis('.tip')), 'quitter la carte ferme la fiche');
    const press = (ms) => p.evaluate(async (ms) => {
      const el = document.querySelectorAll('.hand .card')[1], r = el.getBoundingClientRect(), o = { bubbles: true, cancelable: true, pointerType: 'touch', clientX: r.x + 15, clientY: r.y + 30 };
      el.dispatchEvent(new PointerEvent('pointerdown', o)); await new Promise((f) => setTimeout(f, ms));
      el.dispatchEvent(new PointerEvent('pointerup', o)); el.dispatchEvent(new MouseEvent('click', o));
      return [el.getAttribute('aria-pressed'), !document.querySelector('.tip').hidden];
    }, ms);
    const long = await press(1000), quick = await press(80);
    check(long[0] === 'false' && long[1], 'appui long : fiche ouverte, carte non choisie');
    check(quick[0] === 'true' && !quick[1], 'appui bref : carte choisie, pas de fiche');
    await p.click('[data-do=play]'); await p.waitForSelector('.blow', { timeout: 6000 }); await p.waitForTimeout(90); await shot(p, 'coup-en-jeu');
    check(true, 'coup porté avec chiffres');
  },
  /** Thèmes : départ au premier geste, changement selon l'ennemi, boucle sans trou, réglages. */
  async musique() {
    const p = await player('Zoe'), get = () => p.evaluate(async () => (await import('./js/music.js')).inspect());
    const until = async (name) => { for (let i = 0; i < 80; i++) { const s = await get(); if (s.playing === name && s.gain > 0.9) return true; await p.waitForTimeout(100); } say(JSON.stringify(await get())); return false; };
    await p.click('.home h1');
    check(await until('accueil'), "le bal démarre à l'accueil");
    // Chaque boucle : on se place juste avant la couture et on écoute le niveau pendant le passage.
    for (const name of ['accueil', 'valets', 'dames', 'rois']) {
      const r = await p.evaluate(async (name) => {
        const m = await import('./js/music.js'), nap = (ms) => new Promise((f) => setTimeout(f, ms));
        m.playTheme(name);
        for (let i = 0; i < 80 && !(m.inspect().playing === name && m.inspect().gain > 0.9); i++) await nap(100);
        const [a, b] = m.TRACKS[name], n0 = m.inspect().loops, an = m.tap(), d = new Float32Array(4096), lv = [];
        m.seek(b - 5);
        for (let i = 0; i < 130; i++) { await nap(50); an.getFloatTimeDomainData(d); lv.push(10 * Math.log10(d.reduce((s, v) => s + v * v, 0) / 4096 + 1e-9)); }
        const s = m.inspect(), mean = (l) => l.reduce((x, y) => x + y, 0) / l.length;
        return { boucle: s.loops - n0, ms: s.drift === null ? null : Math.round(s.drift * 1000), reprise: s.time > a && s.time < a + 6, avant: Math.round(mean(lv.slice(15, 70))), pendant: Math.round(mean(lv.slice(86, 114))) };
      }, name);
      check(r.boucle === 1 && r.reprise && r.ms !== null && Math.abs(r.ms) <= 25 && r.pendant > r.avant - 6, `${name} : ${r.boucle} boucle, calée à ${r.ms} ms, niveau ${r.avant} → ${r.pendant} dB`);
    }
    await p.click('[value=solo]'); await settled([p]);
    check(await until('valets'), 'le thème des Valets prend la suite en partie');
    await p.click('[data-do=sound]'); await shot(p, 'reglages');
    await p.fill('[data-level=music]', '0'); await p.waitForTimeout(700);
    check((await get()).playing === null, 'musique à zéro : arrêtée');
    await p.fill('[data-level=music]', '60');
    check(await until('valets'), 'musique remontée : elle repart');
  },
  async solofin() {
    const p = await player('Zoe', { width: 1366, height: 768 });
    await p.emulateMedia({ reducedMotion: 'reduce' });
    await p.click('[value=solo]'); await settled([p]);
    let seen = false;
    for (let i = 0; i < 1500 && !(await p.locator('.end').count()); i++) { if (!seen && await p.locator('[data-do=suffer]').count()) { seen = true; await p.waitForTimeout(1400); await shot(p, '6-encaisser'); } try { await step([p]); } catch { await p.click('[data-do=soloJester]', { timeout: 3000 }); } }
    check(await p.locator('.end').count() === 1, 'partie solo menée à son terme');
    await p.click('[data-do=again]'); await settled([p]);
    check(await p.locator('.hand .card').count() === 8, 'rejouer relance une partie');
  },
};
const t = Date.now();
try { await scenarios[part](); } catch (e) { failed = true; say('EXCEPTION', e.message.slice(0, 300));
  // État de chaque écran au moment du blocage, pour comprendre sans rejouer.
  for (const [name, p] of opened) if (!p.isClosed()) {
    await shot(p, `echec-${part}-${process.pid}-${name}`).catch(() => {});
    say(name, await p.evaluate(async () => {
      let n = 0; const end = performance.now() + 1000;
      while (performance.now() < end) { await new Promise(requestAnimationFrame); n++; }
      const t = (q) => [...document.querySelectorAll(q)].map((x) => x.textContent.trim()).join(' / ');
      return JSON.stringify({ fps: n, ordres: t('.orders'), bannière: t('.offline'), messages: t('#toasts'), tour: t('.players .turn'), choisies: [...document.querySelectorAll('.hand [aria-pressed=true]')].map((x) => x.dataset.card), main: document.querySelector('.hand')?.className });
    }).catch((x) => x.message));
  }
}
await b.close();
say(failed ? 'ÉCHEC' : 'OK', `${Math.round((Date.now() - t) / 1000)} s`);
process.exit(failed ? 1 : 0);
