import test from 'node:test';
import assert from 'node:assert/strict';
import { Room } from '../docs/js/room.js';

const client = () => { const c = { log: [], kicked: false, send: (m) => c.log.push(structuredClone(m)), kick: () => { c.kicked = true; } }; return c; };
const last = (c, t) => c.log.filter((m) => m.t === t).at(-1);
function table(names, opts) {
  const room = new Room(opts);
  const cs = names.map((name) => { const c = client(); room.handle(c, { t: 'join', name }); return c; });
  return [room, ...cs];
}

test('rejoindre puis lancer : seul l\'hôte le peut', () => {
  const [room, a, b] = table(['Ana', 'Ana']);
  assert.match(room.code, /^[A-Z]{5}$/);
  assert.equal(last(b, 'state').seats[1].name, 'Ana 2');
  room.handle(b, { t: 'start' });
  assert.match(last(b, 'error').msg, /hôte/);
  room.handle(a, { t: 'start' });
  assert.equal(last(b, 'state').game.hand.length, 7);
  const c = client();
  room.handle(c, { t: 'join', name: 'C' });
  assert.match(last(c, 'error').msg, /commencé/);
});

test('cinquième joueur refusé', () => {
  const [room] = table(['A', 'B', 'C', 'D']), e = client();
  room.handle(e, { t: 'join', name: 'E' });
  assert.match(last(e, 'error').msg, /complète/);
});

test('jouer hors de son tour est refusé', () => {
  const [room, a, b] = table(['A', 'B']);
  room.handle(a, { t: 'start' });
  room.game.turn = 0;
  room.handle(b, { t: 'play', cards: [room.game.hands[1][0]] });
  assert.match(last(b, 'error').msg, /ton tour/);
});

test('reconnexion : même siège, même main', () => {
  const [room, a, b] = table(['A', 'B']), b2 = client();
  room.handle(a, { t: 'start' });
  room.disconnect(b);
  assert.equal(last(a, 'state').seats[1].online, false);
  room.handle(b2, { t: 'join', token: last(b, 'welcome').token });
  assert.deepEqual(last(b2, 'state').game.hand, last(b, 'state').game.hand);
});

test("l'hôte recharge sa page : la partie reprend à l'identique", () => {
  const [room, a, b] = table(['A', 'B']);
  room.handle(a, { t: 'start' });
  const again = new Room({ saved: JSON.parse(JSON.stringify(room)) }), a2 = client(), b2 = client();
  again.handle(a2, { t: 'join', token: last(a, 'welcome').token });
  again.handle(b2, { t: 'join', token: last(b, 'welcome').token });
  assert.equal(again.code, room.code);
  assert.deepEqual(last(a2, 'state').game, last(a, 'state').game);
  assert.deepEqual(last(b2, 'state').game, last(b, 'state').game);
});

test('automate puis remplaçant pour un siège vide', () => {
  const [room, a, b] = table(['A', 'B'], { graceMs: 0 }), c = client();
  room.handle(a, { t: 'start' });
  room.game.turn = 1;
  room.disconnect(b);
  const seen = a.log.length;
  room.handle(a, { t: 'ghost' });
  assert.ok(a.log.length > seen);
  room.handle(c, { t: 'join', name: 'Cléo' });
  assert.equal(last(c, 'state').me, 1);
  assert.equal(last(a, 'state').seats[1].name, 'Cléo');
});

test('un second onglet ne vole pas le siège', () => {
  const [room, a] = table(['A']), tab = client();
  room.handle(tab, { t: 'join', token: last(a, 'welcome').token, soft: true, name: 'A' });
  assert.equal(a.kicked, false);
  assert.equal(last(tab, 'state').me, 1);
});
