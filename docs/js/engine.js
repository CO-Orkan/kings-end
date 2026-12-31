// Règles du jeu. Module pur, partagé entre le serveur (arbitre) et le client (aperçus).
// Une carte est une chaîne : enseigne + rang. "H7", "S13" (roi de pique), "X1" (bouffon).

export const SUITS = ['H', 'D', 'C', 'S'];
export const HAND_SIZE = { 1: 8, 2: 7, 3: 6, 4: 5 };
const JESTERS_IN_DECK = { 1: 0, 2: 0, 3: 1, 4: 2 };
const FACE = { 11: { atk: 10, hp: 20 }, 12: { atk: 15, hp: 30 }, 13: { atk: 20, hp: 40 } };

export const suitOf = (c) => c[0];
export const rankOf = (c) => Number(c.slice(1));
export const isJester = (c) => c[0] === 'X';
export function valueOf(c) {
  if (isJester(c)) return 0;
  const r = rankOf(c);
  return r > 10 ? FACE[r].atk : r;
}
export const sum = (cards) => cards.reduce((t, c) => t + valueOf(c), 0);

function shuffle(a, rng) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function makeEnemy(card) {
  const f = FACE[rankOf(card)];
  return { card, maxHp: f.hp, hp: f.hp, atk: f.atk, shield: 0, blockedShield: 0, immune: true };
}

export const attackOf = (enemy) => Math.max(0, enemy.atk - enemy.shield);

export function createGame(playerCount, rng = Math.random) {
  if (!HAND_SIZE[playerCount]) throw new Error('Il faut de 1 à 4 joueurs.');
  const tavern = [];
  for (const s of SUITS) for (let r = 1; r <= 10; r++) tavern.push(s + r);
  for (let i = 1; i <= JESTERS_IN_DECK[playerCount]; i++) tavern.push('X' + i);
  shuffle(tavern, rng);
  // Le dessus d'une pile est la fin du tableau : rois au fond, valets dessus.
  const castle = [13, 12, 11].flatMap((r) => shuffle(SUITS.map((s) => s + r), rng));
  const g = {
    hands: Array.from({ length: playerCount }, () => []),
    max: HAND_SIZE[playerCount],
    tavern, castle, discard: [], played: [], defeated: [],
    enemy: null, turn: 0, phase: 'play', yields: 0,
    soloJesters: playerCount === 1 ? 2 : 0,
  };
  for (let k = 0; k < g.max; k++) for (const h of g.hands) h.push(g.tavern.pop());
  g.enemy = makeEnemy(g.castle.pop());
  g.turn = Math.floor(rng() * playerCount);
  return g;
}

/** Renvoie null si la combinaison est jouable, sinon la raison du refus. */
export function playError(cards) {
  if (!cards.length) return 'Choisis au moins une carte.';
  if (cards.length === 1) return null;
  if (cards.some(isJester)) return 'Le Bouffon se joue seul.';
  const aces = cards.filter((c) => rankOf(c) === 1).length;
  if (aces) return cards.length === 2 ? null : "Un As n'accompagne qu'une seule carte.";
  if (cards.some((c) => rankOf(c) !== rankOf(cards[0]))) return 'Un combo réunit des cartes de même valeur.';
  if (sum(cards) > 10) return 'Un combo ne peut pas dépasser 10.';
  return null;
}

/** Effets d'une attaque sur un ennemi, sans rien modifier. */
export function preview(enemy, cards) {
  const value = sum(cards);
  const suits = SUITS.filter((s) => cards.some((c) => suitOf(c) === s));
  const blocked = enemy.immune ? suits.filter((s) => s === suitOf(enemy.card)) : [];
  const has = (s) => suits.includes(s) && !blocked.includes(s);
  const damage = has('C') ? value * 2 : value;
  const shield = enemy.shield + (has('S') ? value : 0);
  return {
    value, damage, blocked,
    heal: has('H') ? value : 0,
    draw: has('D') ? value : 0,
    guard: has('S') ? value : 0,
    doubled: has('C'),
    hpAfter: Math.max(0, enemy.hp - damage),
    kills: damage >= enemy.hp,
    exact: damage === enemy.hp,
    attackAfter: Math.max(0, enemy.atk - shield),
  };
}

export const canYield = (g) => g.phase === 'play' && g.yields < g.hands.length - 1;

function fail(msg) { const e = new Error(msg); e.userFacing = true; throw e; }

function takeFromHand(g, cards) {
  const hand = g.hands[g.turn];
  if (!Array.isArray(cards) || new Set(cards).size !== cards.length || cards.some((c) => !hand.includes(c))) {
    fail("Ces cartes ne sont pas dans ta main.");
  }
  return () => { g.hands[g.turn] = hand.filter((c) => !cards.includes(c)); };
}

function lose(g, ev, reason) { g.phase = 'lost'; ev.push({ t: 'lost', by: g.turn, reason }); }

function startTurn(g, player, ev) {
  g.turn = player;
  g.phase = 'play';
  if (!g.hands[player].length && !canYield(g) && !g.soloJesters) lose(g, ev, 'empty');
}
const nextTurn = (g, ev) => startTurn(g, (g.turn + 1) % g.hands.length, ev);

function enemyStrikes(g, ev) {
  const atk = attackOf(g.enemy);
  if (atk === 0) { ev.push({ t: 'blocked' }); return nextTurn(g, ev); }
  ev.push({ t: 'strike', to: g.turn, atk });
  g.phase = 'suffer';
  if (sum(g.hands[g.turn]) < atk && !g.soloJesters) lose(g, ev, 'overwhelmed');
}

function drawAround(g, n) {
  const drawn = g.hands.map(() => 0);
  let p = g.turn;
  while (n > 0 && g.tavern.length && g.hands.some((h) => h.length < g.max)) {
    if (g.hands[p].length < g.max) { g.hands[p].push(g.tavern.pop()); drawn[p]++; n--; }
    p = (p + 1) % g.hands.length;
  }
  return drawn;
}

/** Chaque action modifie g et renvoie la liste des événements à animer. */
export const actions = {
  play(g, { cards }, rng = Math.random) {
    if (g.phase !== 'play') fail("Ce n'est pas le moment d'attaquer.");
    const commit = takeFromHand(g, cards);
    const err = playError(cards);
    if (err) fail(err);
    commit();
    g.yields = 0;
    g.played.push(...cards);
    const ev = [{ t: 'play', by: g.turn, cards }];

    if (isJester(cards[0])) {
      const e = g.enemy;
      e.immune = false;
      e.shield += e.blockedShield;
      e.blockedShield = 0;
      ev.push({ t: 'jester', attack: attackOf(e) });
      g.phase = 'choose';
      return ev;
    }

    const p = preview(g.enemy, cards);
    for (const s of p.blocked) ev.push({ t: 'immune', suit: s });
    if (p.blocked.includes('S')) g.enemy.blockedShield += p.value;
    if (p.heal) {
      shuffle(g.discard, rng);
      const back = g.discard.splice(0, p.heal);
      g.tavern.unshift(...back);
      ev.push({ t: 'heal', n: back.length });
    }
    if (p.draw) ev.push({ t: 'draw', counts: drawAround(g, p.draw) });
    if (p.guard) {
      g.enemy.shield += p.guard;
      ev.push({ t: 'guard', n: p.guard, attack: attackOf(g.enemy) });
    }
    g.enemy.hp = p.hpAfter;
    ev.push({ t: 'damage', n: p.damage, doubled: p.doubled, hp: p.hpAfter });

    if (!p.kills) { enemyStrikes(g, ev); return ev; }

    const dead = g.enemy.card;
    g.defeated.push(dead);
    (p.exact ? g.tavern : g.discard).push(dead);
    g.discard.push(...g.played);
    g.played = [];
    ev.push({ t: 'defeat', card: dead, exact: p.exact });
    if (!g.castle.length) {
      g.enemy = null;
      g.phase = 'won';
      ev.push({ t: 'won' });
      return ev;
    }
    g.enemy = makeEnemy(g.castle.pop());
    ev.push({ t: 'enemy', card: g.enemy.card });
    startTurn(g, g.turn, ev); // le vainqueur rejoue, sans subir de riposte
    return ev;
  },

  yield(g) {
    if (!canYield(g)) fail('Impossible de passer : tous les autres viennent de le faire.');
    g.yields++;
    const ev = [{ t: 'yield', by: g.turn }];
    enemyStrikes(g, ev);
    return ev;
  },

  suffer(g, { cards }) {
    if (g.phase !== 'suffer') fail("Il n'y a rien à encaisser.");
    const commit = takeFromHand(g, cards);
    if (sum(cards) < attackOf(g.enemy)) fail("Ce n'est pas assez pour encaisser le coup.");
    commit();
    g.discard.push(...cards);
    const ev = [{ t: 'suffer', by: g.turn, cards }];
    nextTurn(g, ev);
    return ev;
  },

  choose(g, { player }) {
    if (g.phase !== 'choose') fail("Il n'y a personne à désigner.");
    if (!Number.isInteger(player) || !g.hands[player]) fail('Joueur inconnu.');
    const ev = [{ t: 'chosen', by: g.turn, player }];
    startTurn(g, player, ev);
    return ev;
  },

  /** Solo uniquement : défausser sa main et la refaire, deux fois par partie. */
  soloJester(g) {
    if (!g.soloJesters || !['play', 'suffer'].includes(g.phase)) fail("Tu n'as plus de Bouffon.");
    g.soloJesters--;
    g.discard.push(...g.hands[0]);
    g.hands[0] = [];
    while (g.hands[0].length < g.max && g.tavern.length) g.hands[0].push(g.tavern.pop());
    const ev = [{ t: 'soloJester' }];
    if (!g.soloJesters) {
      if (g.phase === 'suffer' && sum(g.hands[0]) < attackOf(g.enemy)) lose(g, ev, 'overwhelmed');
      else if (g.phase === 'play' && !g.hands[0].length) lose(g, ev, 'empty');
    }
    return ev;
  },
};

/** Ce qu'un joueur a le droit de voir : sa main, et seulement la taille des autres. */
export function viewFor(g, me) {
  return {
    me, hand: [...g.hands[me]], counts: g.hands.map((h) => h.length), max: g.max,
    enemy: g.enemy && { ...g.enemy }, attack: g.enemy ? attackOf(g.enemy) : 0,
    tavern: g.tavern.length, discard: g.discard.length, castle: g.castle.length,
    played: [...g.played], defeated: [...g.defeated],
    turn: g.turn, phase: g.phase, canYield: canYield(g), soloJesters: g.soloJesters,
  };
}
