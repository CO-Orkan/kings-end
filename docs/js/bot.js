// Joueur automatique : remplace un absent, et sert à éprouver le moteur dans les tests.
import { playError, preview, sum, valueOf, attackOf, canYield, isJester } from './engine.js';

function subsets(cards, maxSize) {
  let out = [[]];
  for (const c of cards) out = out.concat(out.filter((s) => s.length < maxSize).map((s) => [...s, c]));
  return out.filter((s) => s.length);
}

/** Défausse la moins coûteuse qui couvre l'attaque. */
export function cheapestDiscard(hand, attack) {
  let best = null, bestCost = Infinity;
  for (const s of subsets(hand, hand.length)) {
    const total = sum(s);
    if (total < attack) continue;
    const cost = total + s.length * 1.5 + s.filter(isJester).length * 8;
    if (cost < bestCost) { best = s; bestCost = cost; }
  }
  return best;
}

export function botMove(g) {
  const hand = g.hands[g.turn];
  if (g.phase === 'choose') {
    const totals = g.hands.map(sum);
    return ['choose', { player: totals.indexOf(Math.max(...totals)) }];
  }
  if (g.phase === 'suffer') {
    const cards = cheapestDiscard(hand, attackOf(g.enemy));
    return cards ? ['suffer', { cards }] : ['soloJester', {}];
  }
  let best = null, bestScore = -Infinity;
  for (const cards of subsets(hand, 4)) {
    if (playError(cards)) continue;
    const rest = hand.filter((c) => !cards.includes(c));
    let score;
    if (isJester(cards[0])) score = attackOf(g.enemy) > sum(hand) - 8 ? 25 : -5;
    else {
      const p = preview(g.enemy, cards);
      const room = g.hands.reduce((t, h) => t + g.max - h.length, 0) + cards.length;
      score = Math.min(p.damage, g.enemy.hp) - sum(cards) * 0.35;
      score += Math.min(p.draw, room, g.tavern.length) * 2.2;
      score += Math.min(p.heal, g.discard.length) * (g.tavern.length < 12 ? 1.6 : 0.6);
      score += Math.min(p.guard, attackOf(g.enemy)) * Math.min(3, g.enemy.hp / 9);
      if (p.kills) score += 22 + (p.exact ? 18 : 0) - (p.damage - g.enemy.hp) * 0.4;
      else {
        const after = sum(rest) + (p.draw ? Math.min(p.draw, room) * 3 : 0);
        if (after < p.attackAfter) score -= 1000;
        else if (p.attackAfter) score -= sum(cheapestDiscard(rest, p.attackAfter) ?? []) * 0.8;
      }
    }
    if (score > bestScore) { best = cards; bestScore = score; }
  }
  if (bestScore < -500) {
    if (g.soloJesters) return ['soloJester', {}];
    if (canYield(g) && sum(hand) >= attackOf(g.enemy)) return ['yield', {}];
  }
  if (!best) return g.soloJesters ? ['soloJester', {}] : ['yield', {}];
  return ['play', { cards: best }];
}
