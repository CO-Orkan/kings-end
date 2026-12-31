import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, actions, playError, preview, attackOf, viewFor, sum } from '../docs/js/engine.js';
import { botMove } from '../docs/js/bot.js';

const seeded = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
const enemy = (card, atk, hp) => ({ card, atk, hp, maxHp: hp, shield: 0, blockedShield: 0, immune: true });
function setup(n, e, hand, over = {}) {
  const g = createGame(n, seeded(1));
  g.turn = 0; g.enemy = e; g.hands[0] = hand;
  return Object.assign(g, over);
}
const types = (ev) => ev.map((e) => e.t);

test('mise en place selon le nombre de joueurs', () => {
  for (const [n, size, deck] of [[1, 8, 40], [2, 7, 40], [3, 6, 41], [4, 5, 42]]) {
    const g = createGame(n, seeded(n));
    assert.ok(g.hands.every((h) => h.length === size));
    assert.equal(g.tavern.length, deck - n * size);
    assert.equal(g.castle.length, 11);
    assert.equal(g.enemy.card.slice(1), '11');
    assert.ok(g.castle.slice(0, 4).every((c) => c.endsWith('13')));
  }
});

test('combinaisons légales', () => {
  for (const ok of [['H7'], ['H1', 'S9'], ['H1', 'S1'], ['H5', 'S5'], ['H3', 'S3', 'D3'], ['H2', 'S2', 'D2', 'C2'], ['H1', 'S13'], ['X1']]) assert.equal(playError(ok), null, ok.join());
  for (const ko of [[], ['H6', 'S6'], ['H4', 'S4', 'D4'], ['H1', 'S1', 'D1'], ['H1', 'S2', 'D2'], ['H3', 'S4'], ['X1', 'H1']]) assert.ok(playError(ko), ko.join());
});

test('trèfle double, sauf contre un trèfle', () => {
  assert.equal(preview(enemy('H11', 10, 20), ['C6']).damage, 12);
  assert.equal(preview(enemy('C11', 10, 20), ['C6']).damage, 6);
  assert.equal(preview(enemy('H11', 10, 20), ['C1', 'S8']).damage, 18);
});

test('pique bloqué puis libéré rétroactivement par le bouffon', () => {
  const g = setup(3, enemy('S12', 15, 30), ['S5', 'X1', 'H10', 'D10']);
  actions.play(g, { cards: ['S5'] });
  assert.equal(attackOf(g.enemy), 15);
  actions.suffer(g, { cards: ['H10', 'D10'] });
  g.turn = 0;
  actions.play(g, { cards: ['X1'] });
  assert.equal(attackOf(g.enemy), 10);
  assert.equal(g.phase, 'choose');
  actions.choose(g, { player: 2 });
  assert.equal(g.turn, 2);
});

test('mort exacte : sur la pioche, le joueur rejoue sans riposte', () => {
  const g = setup(2, enemy('H11', 10, 8), ['S8', 'D2']);
  const ev = actions.play(g, { cards: ['S8'] });
  assert.equal(g.tavern.at(-1), 'H11');
  assert.equal(g.turn, 0);
  assert.equal(g.phase, 'play');
  assert.ok(!types(ev).includes('strike'));
  assert.ok(g.discard.includes('S8'));
});

test('surplus de dégâts : la figure part à la défausse', () => {
  const g = setup(2, enemy('H11', 10, 7), ['S8', 'D2']);
  actions.play(g, { cards: ['S8'] });
  assert.ok(g.discard.includes('H11'));
});

test('carreau : pioche à tour de rôle, sans dépasser la main', () => {
  const g = setup(2, enemy('H11', 10, 20), ['D5', 'S10', 'C9']);
  g.hands[1] = g.hands[1].slice(0, 5);
  const ev = actions.play(g, { cards: ['D5'] });
  assert.deepEqual(ev.find((e) => e.t === 'draw').counts, [3, 2]);
});

test('coeur : la défausse revient sous la pioche', () => {
  const g = setup(2, enemy('S11', 10, 20), ['H3', 'S10'], { discard: ['C2', 'C3', 'C4', 'C5'] });
  const top = g.tavern.at(-1), n = g.tavern.length;
  actions.play(g, { cards: ['H3'] });
  assert.equal(g.tavern.length, n + 3);
  assert.equal(g.tavern.at(-1), top);
  assert.equal(g.discard.length, 1);
});

test('passer : interdit si tous les autres viennent de passer, et en solo', () => {
  const g = setup(2, enemy('S11', 10, 20), ['H10', 'S2']);
  g.hands[1] = ['C10', 'D10'];
  actions.yield(g); actions.suffer(g, { cards: ['H10'] });
  assert.throws(() => actions.yield(g), /Impossible/);
  assert.throws(() => actions.yield(setup(1, enemy('S11', 10, 20), ['H10'])));
});

test('défaite si la main ne couvre pas la riposte', () => {
  const g = setup(2, enemy('S11', 10, 20), ['H2', 'H3']);
  actions.play(g, { cards: ['H2'] });
  assert.equal(g.phase, 'lost');
});

test('triche refusée sans modifier la partie', () => {
  const g = setup(2, enemy('S11', 10, 20), ['H5', 'D5', 'C9']);
  const before = JSON.stringify(g);
  for (const cards of [['S10'], ['H5', 'H5'], ['H5', 'C9']]) assert.throws(() => actions.play(g, { cards }));
  assert.throws(() => actions.suffer(g, { cards: ['H5'] }));
  assert.equal(JSON.stringify(g), before);
});

test('la vue ne révèle jamais la main des autres', () => {
  const g = createGame(3, seeded(9));
  const v = JSON.stringify({ ...viewFor(g, 0), hand: null });
  for (const c of [...g.hands[1], ...g.hands[2], ...g.tavern]) assert.ok(!v.includes(`"${c}"`));
});

test('4000 parties automatiques : aucune carte perdue, toujours une fin', () => {
  const wins = {};
  for (let i = 0; i < 4000; i++) {
    const n = (i % 4) + 1, rng = seeded(i * 7919), g = createGame(n, rng);
    const total = 52 + (n === 3 ? 1 : n === 4 ? 2 : 0);
    let guard = 0;
    while (!['won', 'lost'].includes(g.phase)) {
      assert.ok(guard++ < 2000, 'partie sans fin');
      const [a, p] = botMove(g);
      actions[a](g, p, rng);
      const all = [...g.hands.flat(), ...g.tavern, ...g.discard, ...g.played, ...g.castle, ...(g.enemy ? [g.enemy.card] : [])];
      assert.equal(all.length, total);
      assert.equal(new Set(all).size, total);
      assert.ok(g.hands.every((h) => h.length <= g.max));
    }
    if (g.phase === 'won') wins[n] = (wins[n] ?? 0) + 1;
  }
  console.log('victoires de l\'automate par nombre de joueurs (sur 1000) :', wins);
});
