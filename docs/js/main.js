// Interface : accueil, salon, table. Le client n'arbitre rien, il affiche et propose.
import { playError, preview, sum, valueOf, attackOf, suitOf } from './engine.js';
import { cheapestDiscard } from './bot.js';
import { Net, local } from './net.js';
import { play as sound, levels, setVolume } from './audio.js';
import { playTheme, stopMusic, setLevel } from './music.js';
import { inspector } from './inspect.js';
import { glyph, label, corner, NAMES, RANK, SUIT, IMMUNE, EMOTES } from './lore.js';
import { rulesHTML } from './rules.js';

const $ = (s, root = document) => root.querySelector(s);
const app = $('#app');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ORDER = { H: 0, S: 1, D: 2, C: 3, X: 4 };

let stage = null;
let blows = null;          // { BLOWS, tierOf }, chargé avec la scène 3D
let state = null;          // dernier état affiché
let screen = 'home';
let selected = new Set();
let seen = new Set();      // cartes déjà en main, pour n'animer que les nouvelles
let busy = false;         // une animation est en cours
let pending = false;      // une action est partie, l'hôte n'a pas encore répondu
const queue = [];
const name = () => local.get('ke-name') ?? '';

const net = new Net(onMessage);

// --- Messages -----------------------------------------------------------------

/** Envoie une action de jeu et verrouille la table jusqu'à la réponse. */
function order(m) {
  if (busy || pending) return;
  pending = true;
  render({ locked: true });
  net.send(m);
}

function onMessage(m) {
  if (['state', 'error', 'closed', 'replaced'].includes(m.t)) pending = false;
  switch (m.t) {
    case 'welcome':
      history.replaceState(null, '', '#' + m.code);
      break;
    case 'state':
      $('.offline')?.remove();
      queue.push(m);
      if (!busy) drain();
      break;
    case 'error':
      if (screen === 'home' || m.in === 'join') { net.leave(); goHome(m.msg); } else { toast(m.msg); render(); }
      break;
    case 'emote': bubble(m.by, EMOTES[m.i]); break;
    case 'offline':
      if (!$('.offline')) app.insertAdjacentHTML('beforeend', '<p class="offline" role="status">Connexion perdue. On tente de rejoindre la table…</p>');
      break;
    case 'closed': goHome("L'hôte a fermé la partie."); break;
    case 'replaced': goHome('Cette partie est ouverte dans un autre onglet.'); break;
  }
}

async function drain() {
  busy = true;
  while (queue.length) {
    const next = queue.shift();
    try { if (next.game && next.events.length) await animate(next, queue.length > 1); } catch (e) { console.error(e); }
    if (screen === 'home' && !net.room && !net.link) break;
    const wasMine = isMyTurn();
    state = next;
    render();
    if (!wasMine && isMyTurn() && !next.events.some((e) => e.t === 'lost')) sound('turn');
  }
  busy = false;
}

const isMyTurn = () => !!state?.game && state.game.turn === state.me && ['play', 'suffer', 'choose'].includes(state.game.phase);

// --- Animation des événements ---------------------------------------------------

async function animate(next, fast) {
  const g = next.game, pause = (ms) => wait(fast ? ms / 5 : ms);
  const who = (i) => (i === next.me ? 'Tu' : next.seats[i]?.name ?? '?');
  if (next.events[0]?.t === 'start') { selected.clear(); seen.clear(); await stage?.show(null); }
  else if (!state?.game) return;
  // Copie de travail : on y applique les effets un à un.
  const cur = state?.game ? structuredClone(state) : null;
  const redraw = () => { state = cur; render({ locked: true }); };
  if (cur && next.events[0].t !== 'start') redraw(); // retire les ordres périmés dès le début de l'animation

  for (const e of next.events) {
    switch (e.t) {
      case 'play':
        if (e.by === next.me) { cur.game.hand = cur.game.hand.filter((c) => !e.cards.includes(c)); selected.clear(); }
        cur.game.counts[e.by] -= e.cards.length;
        cur.game.played.push(...e.cards);
        redraw(); sound('card'); await pause(480);
        break;
      case 'immune': call(`Immunité : ${SUIT[e.suit]} sans effet`); sound('immune'); await pause(850); break;
      case 'heal':
        call(e.n ? `${e.n} carte${e.n > 1 ? 's' : ''} sous la pioche` : 'Défausse vide'); sound('H'); stage?.flourish('H', e.n);
        cur.game.discard -= e.n; cur.game.tavern += e.n; redraw(); await pause(720);
        break;
      case 'draw': {
        const n = e.counts.reduce((a, b) => a + b, 0);
        call(n ? `${n} carte${n > 1 ? 's' : ''} piochée${n > 1 ? 's' : ''}` : 'Rien à piocher'); sound('D', { n }); stage?.flourish('D', n);
        cur.game.counts = cur.game.counts.map((c, i) => c + e.counts[i]); cur.game.tavern -= n;
        cur.game.hand = [...cur.game.hand, ...g.hand.filter((c) => !cur.game.hand.includes(c)).slice(0, e.counts[next.me])];
        redraw(); await pause(760);
        break;
      }
      case 'guard': call(`Attaque réduite à ${e.attack}`); sound('S'); stage?.flourish('S', e.n); cur.game.attack = e.attack; cur.game.enemy.shield += e.n; redraw(); await pause(720); break;
      case 'jester': call('Immunité brisée', true); sound('jester'); cur.game.enemy.immune = false; cur.game.attack = e.attack; redraw(); await pause(1000); break;
      case 'damage':
        await strikeWith(next.events.find((x) => x.t === 'play')?.cards ?? [], e, fast, () => {
          cur.game.enemy.hp = e.hp; stage?.wounds(1 - e.hp / cur.game.enemy.maxHp); redraw();
        });
        break;
      case 'defeat':
        call(e.exact ? 'Coup parfait : rallié à la pioche !' : `${NAMES[e.card]} s'effondre`, e.exact); sound(e.exact ? 'exact' : 'defeat', { card: e.card });
        cur.game.played = []; cur.game.defeated.push(e.card); cur.game[e.exact ? 'tavern' : 'discard'] += 1; redraw();
        if (fast) await stage?.show(null); else await (stage ? stage.defeat(e.exact) : wait(900));
        break;
      case 'enemy':
        setSuit(suitOf(e.card)); battleTheme(e.card); sound('enemy', { card: e.card });
        if (cur) { cur.game = { ...g, hand: cur.game.hand, counts: cur.game.counts }; redraw(); } else { state = next; render({ locked: true }); }
        call(NAMES[e.card]);
        if (stage) await stage.show(e.card, { instant: fast }); else await pause(900);
        break;
      case 'strike':
        sound('strike', { atk: e.atk, card: cur.game.enemy.card });
        call(e.to === next.me ? `Tu encaisses ${e.atk}` : `${who(e.to)} encaisse ${e.atk}`);
        if (stage && !fast) await stage.strike(e.atk); else await pause(500);
        break;
      case 'blocked': call('Riposte neutralisée'); sound('S'); await pause(750); break;
      case 'yield': call(e.by === next.me ? 'Tu passes' : `${who(e.by)} passe`); await pause(620); break;
      case 'suffer':
        if (e.by === next.me) { cur.game.hand = cur.game.hand.filter((c) => !e.cards.includes(c)); selected.clear(); }
        cur.game.counts[e.by] -= e.cards.length; cur.game.discard += e.cards.length; redraw(); sound('card'); await pause(380);
        break;
      case 'soloJester': call('Main renouvelée', true); sound('jester'); selected.clear(); await pause(650); break;
      case 'won': sound('won'); await pause(300); break;
      case 'lost': sound('lost'); await pause(900); break;
    }
  }
}

/** Le coup : les cartes jouées filent sur l'ennemi, avec une mise en scène à la mesure des dégâts. */
async function strikeWith(cards, e, fast, land) {
  const suits = [...new Set(cards.map(suitOf))], tier = blows?.tierOf(e.n, e.hp === 0) ?? 1;
  const impact = () => { land(); sound('hit', { tier, suits }); damage(e.n, tier, e.doubled); };
  if (!stage || fast) { impact(); return wait(fast ? 160 : 820); }
  const ms = blows.BLOWS[tier].wind;
  sound('wind', { tier, ms });
  throwCards(cards, tier, ms);
  await stage.blow({ tier, suits, doubled: e.doubled }, impact);
}

function throwCards(cards, tier, ms) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const hit = stage.press.post.uniforms.uHit.value;
  cards.forEach((c, i) => {
    const from = $(`.table [data-card="${c}"]`);
    if (!from) return;
    const r = from.getBoundingClientRect(), fly = from.cloneNode(true);
    fly.classList.add('thrown');
    Object.assign(fly.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, animation: 'none' });
    document.body.append(fly);
    const dx = hit.x * innerWidth - r.left - r.width / 2, dy = (1 - hit.y) * innerHeight - r.top - r.height / 2, side = (i - (cards.length - 1) / 2) || (i % 2 ? 1 : -1) * 0.5;
    // Plus le coup est fort, plus la carte prend d'élan : recul, grossissement, vrille.
    fly.animate([
      { transform: 'none', easing: 'cubic-bezier(.2,.8,.4,1)' },
      { transform: `translate(${side * 34 * tier}px, ${26 * tier}px) scale(${1 + tier * 0.17}) rotate(${side * -14 * tier}deg)`, offset: tier > 2 ? 0.62 : 0.4, easing: 'cubic-bezier(.7,0,1,.6)' },
      { transform: `translate(${dx}px, ${dy}px) scale(.34) rotate(${side * 200 * (tier - 1) + 20}deg)` },
    ], { duration: ms, delay: 0, fill: 'forwards' }).finished.finally(() => fly.remove());
  });
}

function damage(n, tier, doubled) {
  $('.call')?.remove();
  $('.blow')?.remove();
  const p = document.createElement('p');
  p.className = `blow t${tier}`;
  p.innerHTML = `${n}${doubled ? '<small>doublé</small>' : ''}`;
  app.append(p);
  setTimeout(() => p.remove(), 900 + tier * 220);
}

/** Un thème par rang : la musique change quand les Dames, puis les Rois, entrent en scène. */
const battleTheme = (c) => playTheme({ 11: 'valets', 12: 'dames', 13: 'rois' }[c.slice(1)]);

function call(text, spot = false) {
  $('.call')?.remove();
  const p = Object.assign(document.createElement('p'), { className: 'call' + (spot ? ' spot' : ''), textContent: text });
  app.append(p);
  setTimeout(() => p.remove(), 1500);
}
function toast(text) {
  const p = Object.assign(document.createElement('p'), { textContent: text });
  $('#toasts').append(p);
  setTimeout(() => p.remove(), 3200);
}
function bubble(seat, text) {
  const li = document.querySelectorAll('.players li')[seat];
  if (!li) return;
  li.querySelector('.bubble')?.remove();
  li.append(Object.assign(document.createElement('span'), { className: 'bubble', textContent: text }));
  setTimeout(() => li.querySelector('.bubble')?.remove(), 2600);
}
function setSuit(s) {
  document.body.dataset.suit = s;
  $('meta[name=theme-color]').content = { H: '#f3c6c1', D: '#f5d679', C: '#bfe2c4', S: '#c5cdf0' }[s];
}

// --- Accueil et salon -------------------------------------------------------------

let parade = 0;
const PARADE = ['S13', 'H12', 'D13', 'C13', 'S12', 'H13', 'D12', 'C12'];
async function showParade() {
  const c = PARADE[parade++ % PARADE.length];
  setSuit(c[0]);
  await stage?.show(c);
}
setInterval(() => { if (screen !== 'game' && !document.hidden) showParade(); }, 9000);

function goHome(error = '') {
  card.hide();
  playTheme('accueil');
  const back = screen === 'game';
  stage?.frameFor('home');
  screen = 'home';
  state = null;
  pending = false;
  queue.length = 0;
  const code = /^#[A-Za-z]{5}$/.test(location.hash) ? location.hash.slice(1).toUpperCase() : '';
  history.replaceState(null, '', location.pathname + location.search);
  if (back) showParade();
  app.innerHTML = `<div class="home">
    <h1>King’s<span>End</span></h1>
    <p class="pitch">Douze figures corrompues, un paquet de cartes, et vous. Ensemble, de 1 à 4 joueurs.</p>
    <form>
      ${error ? `<p class="err" role="alert">${esc(error)}</p>` : ''}
      <label><span class="sr">Ton nom</span><input class="field" name="name" maxlength="16" placeholder="Ton nom" autocomplete="nickname" value="${esc(name())}"></label>
      <button class="btn main" value="create">Créer une partie</button>
      <div class="row"><label><span class="sr">ID de la partie</span><input class="field" name="code" maxlength="5" placeholder="ID de la partie" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(code)}"></label>
      <button class="btn" value="join">Rejoindre</button></div>
      <div class="foot"><button class="link" value="solo">Jouer seul</button><button class="link" type="button" data-do="rules">Lire les règles</button><button class="link" type="button" data-do="sound">Son</button></div>
    </form></div>`;
  const form = $('form', app);
  form.code.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('[value=join]', form).click(); } });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    local.set('ke-name', form.name.value.trim());
    const what = e.submitter?.value ?? 'create', id = form.code.value.trim().toUpperCase();
    if (what === 'join' && !/^[A-Z]{5}$/.test(id)) { form.code.focus(); return toast("L'ID compte 5 lettres."); }
    enter(() => (what === 'create' ? net.create(name()) : what === 'solo' ? net.solo(name()) : net.enter(id, name())),
      what === 'create' ? 'Ouverture de la table…' : 'On frappe à la porte…', id);
  });
}

/** Lance une connexion en affichant l'attente, et revient à l'accueil en cas d'échec. */
async function enter(run, message, id = '') {
  for (const el of document.querySelectorAll('.home button, .home input')) el.disabled = true;
  const btn = $('.home .btn.main');
  if (btn) btn.textContent = message;
  try { await run(); } catch (e) { if (id) history.replaceState(null, '', '#' + id); goHome(e.message); }
}

function renderLobby() {
  if (screen === 'game') { stage?.frameFor('home'); showParade(); }
  screen = 'lobby';
  playTheme('accueil');
  const host = state.me === 0, n = state.seats.filter((s) => s.online).length;
  app.innerHTML = `<div class="home"><div class="plate lobby">
    <h2>ID de la partie</h2>
    <strong class="code">${esc(state.code)}</strong>
    <div class="actions"><button class="btn" data-do="copy">Copier le lien</button><button class="link" data-do="rules">Règles</button><button class="link" data-do="sound">Son</button><button class="link" data-do="leave">Quitter</button></div>
    <ul class="seats">${Array.from({ length: 4 }, (_, i) => {
      const s = state.seats[i];
      return s ? `<li><span>${esc(s.name)}</span><small>${[i === state.me && 'toi', s.host && 'hôte', !s.online && 'déconnecté'].filter(Boolean).join(', ')}</small></li>` : '<li class="free">Siège libre</li>';
    }).join('')}</ul>
    ${host ? `<button class="btn main" data-do="start">${n > 1 ? `Lancer à ${n} joueurs` : 'Lancer en solo'}</button><p>La partie vit dans ton navigateur : garde cet onglet ouvert jusqu'à la fin.</p>`
      : `<p>En attente de ${esc(state.seats[0].name)}, qui lancera la partie.</p>`}
  </div></div>`;
}

// --- Table ------------------------------------------------------------------------

function cardHTML(c, attrs = '', tag = 'div') {
  const v = valueOf(c), face = v > 9 && corner(c) !== '10';
  const art = stage ? `background-image:url(${stage.art(c)})` : '';
  return `<${tag} class="card" data-suit="${c[0]}" data-card="${c}" ${attrs.replace('style="', `style="${art};`)}>
    <span class="idx" aria-hidden="true">${/\D/.test(corner(c)) ? `<b>${corner(c)}</b>` : corner(c)}${glyph(c[0])}</span>${face ? `<span class="worth" aria-hidden="true">vaut ${v}</span>` : ''}</${tag}>`;
}

function render({ locked = false } = {}) {
  if (!state) return;
  if (!state.game) return renderLobby();
  const g = state.game;
  if (screen !== 'game') {
    screen = 'game';
    stage?.frameFor('game');
    app.innerHTML = `<div class="game"><section class="foe plate" aria-label="Ennemi"></section><aside class="side"></aside>
      <div class="table" aria-label="Cartes jouées"></div>
      <div class="emotes"><button class="tool" data-do="emotes" aria-expanded="false">Parler</button><div class="menu" hidden>${EMOTES.map((e, i) => `<button data-emote="${i}">${e}</button>`).join('')}</div></div>
      <div class="dock"><div class="orders"></div><div class="hand"></div></div></div>`;
    if (g.enemy) setSuit(suitOf(g.enemy.card));
  }
  if (g.enemy && !locked && stage && stage.card !== g.enemy.card) stage.show(g.enemy.card, { instant: true });
  // Victoire : le bal reprend. Défaite : le silence.
  if (!locked) { if (g.phase === 'won') playTheme('accueil'); else if (g.phase === 'lost') stopMusic(); else battleTheme(g.enemy.card); }
  if (g.enemy) stage?.wounds(1 - g.enemy.hp / g.enemy.maxHp);
  $('.emotes').hidden = state.seats.length < 2;

  for (const c of selected) if (!g.hand.includes(c)) selected.delete(c);
  renderFoe(g);
  renderSide(g);
  const table = $('.table');
  const played = g.played.slice(-9);
  if (table.dataset.key !== played.join()) {
    const had = new Set((table.dataset.key ?? '').split(','));
    table.dataset.key = played.join();
    table.innerHTML = played.map((c, i) => cardHTML(c, `style="--i:${i % 3};${had.has(c) ? 'animation:none' : ''}" role="img" aria-label="${label(c)}"`)).join('');
  }
  renderHand(g, locked);
  renderOrders(g, locked);
  renderEnd(g, locked);
}

function renderFoe(g) {
  const e = g.enemy, el = $('.foe');
  el.hidden = !e;
  if (!e) return;
  const s = suitOf(e.card);
  if (el.dataset.card !== e.card) {
    el.dataset.card = e.card;
    el.innerHTML = `<h2>${NAMES[e.card]}</h2><p class="title">${glyph(s)} ${RANK[e.card.slice(1)]} de ${SUIT[s]}</p>
      <div class="bar"><i class="cut"></i><i class="hp"></i></div>
      <div class="stats"><div><div class="num hpn"></div><span>points de vie</span></div><div><div class="num atk"></div><span>attaque</span></div></div><p class="immune"></p>`;
  }
  const mine = isMyTurn() && g.phase === 'play' && selected.size && !playError([...selected]);
  const after = mine ? preview(e, [...selected]) : null;
  $('.cut', el).style.transform = `scaleX(${e.hp / e.maxHp})`;
  $('.hp', el).style.transform = `scaleX(${(after ? after.hpAfter : e.hp) / e.maxHp})`;
  $('.hpn', el).innerHTML = `${e.hp}<small>/ ${e.maxHp}</small>`;
  $('.atk', el).innerHTML = `${g.attack}${g.attack !== e.atk ? `<small>/ ${e.atk}</small>` : ''}`;
  $('.immune', el).textContent = e.immune ? `Immunisé : ${IMMUNE[s]}.` : 'Immunité brisée par le Bouffon.';
}

function renderSide(g) {
  const fallen = new Set(g.defeated);
  $('.side').innerHTML = `
    <div class="tools">${net.solitary ? '' : `<button class="tool codebtn" data-do="copy" title="Copier le lien d'invitation">${esc(state.code)}</button>`}
      <button class="tool" data-do="sound">Son</button>
      <button class="tool" data-do="rules" aria-label="Règles">?</button><button class="tool" data-do="leave" aria-label="Quitter la partie">✕</button></div>
    <ul class="players">${state.seats.map((s, i) => `<li class="${i === g.turn ? 'turn' : ''} ${s.online ? '' : 'off'}">
      <span class="who">${esc(s.name)}${i === state.me && state.seats.length > 1 ? ' (toi)' : ''}</span>
      <span class="backs" role="img" aria-label="${g.counts[i]} cartes">${'<i></i>'.repeat(g.counts[i])}</span></li>`).join('')}</ul>
    <div class="piles"><div><span class="num">${g.tavern}</span>pioche</div><div><span class="num">${g.discard}</span>défausse</div></div>
    <div class="castle" role="img" aria-label="${g.defeated.length} figures vaincues sur 12">${[11, 12, 13].flatMap((r) => {
      const known = [...g.defeated, g.enemy?.card].filter((c) => c && Number(c.slice(1)) === r);
      return Array.from({ length: 4 }, (_, i) => {
        const c = known[i];
        return c ? `<span class="${fallen.has(c) ? 'down' : 'now'}">${glyph(c[0])}</span>` : `<span>${corner('H' + r)}</span>`;
      });
    }).join('')}</div>`;
}

const sorted = (hand) => [...hand].sort((a, b) => valueOf(a) - valueOf(b) || ORDER[a[0]] - ORDER[b[0]]);

function renderHand(g, locked) {
  const el = $('.hand'), hand = sorted(g.hand), focus = document.activeElement?.dataset?.card;
  const active = isMyTurn() && !locked && g.phase !== 'choose';
  el.classList.toggle('idle', !active);
  el.style.setProperty('--count', hand.length);
  el.toggleAttribute('data-few', hand.length < 5);
  const key = hand.join();
  if (el.dataset.key !== key) {
    el.dataset.key = key;
    queueMicrotask(card.sync);
    let n = 0;
    el.innerHTML = hand.map((c, i) => cardHTML(c, `style="--d:${i - (hand.length - 1) / 2};--n:${seen.has(c) ? 0 : n++}" aria-label="${label(c)}, vaut ${valueOf(c)}"`, 'button')).join('');
    for (const b of el.children) if (!seen.has(b.dataset.card)) b.classList.add('new');
    seen = new Set(hand);
    if (focus) $(`[data-card="${focus}"]`, el)?.focus();
  }
  const sel = [...selected];
  for (const b of el.children) {
    const c = b.dataset.card, on = selected.has(c);
    b.setAttribute('aria-pressed', on);
    b.classList.toggle('no', active && g.phase === 'play' && !on && sel.length > 0 && !!playError([...sel, c]));
    b.setAttribute('aria-disabled', !active);
  }
}

function describe(g) {
  const cards = [...selected], e = g.enemy;
  if (g.phase === 'suffer') {
    const got = sum(cards), need = g.attack;
    if (sum(g.hand) < need) return { html: `Ta main ne suffit pas pour encaisser ${need}. Seul un Bouffon peut te sauver.`, cls: 'bad' };
    return { html: `Encaisse <b>${need}</b> : défausse des cartes. Choisi : <b>${got}</b> sur ${need}.`, ok: got >= need };
  }
  if (!g.hand.length) return { html: `Ta main est vide : ${g.soloJesters ? 'seul un Bouffon peut la refaire' : 'tu ne peux que passer'}.`, cls: 'bad' };
  if (!cards.length) return { html: 'À toi. Choisis tes cartes pour attaquer.' };
  const err = playError(cards);
  if (err) return { html: err, cls: 'bad' };
  if (cards[0][0] === 'X') return { html: "Brise l'immunité, puis désigne qui joue ensuite. Pas de riposte.", ok: true };
  const p = preview(e, cards), bits = [`<b>${p.damage}</b> dégâts`];
  if (p.guard) bits.push(`attaque réduite à ${p.attackAfter}`);
  if (p.draw) bits.push(`pioche ${p.draw}`);
  if (p.heal) bits.push(`${Math.min(p.heal, g.discard)} sous la pioche`);
  for (const s of p.blocked) bits.push(`${SUIT[s]} sans pouvoir`);
  if (p.exact) return { html: `<b>Coup parfait !</b> ${NAMES[e.card]} rejoint la pioche.`, cls: 'exact', ok: true };
  if (p.kills) bits.push('<b>coup fatal</b>');
  else {
    const rest = sum(g.hand.filter((c) => !selected.has(c)));
    bits.push(p.attackAfter ? `riposte de ${p.attackAfter}` : 'aucune riposte');
    if (rest < p.attackAfter && !p.draw) return { html: `${bits.join(', ')}. <b>Il ne te restera pas de quoi encaisser.</b>`, cls: 'bad', ok: true };
  }
  return { html: bits.join(', ') + '.', ok: true };
}

function renderOrders(g, locked) {
  const el = $('.orders');
  let html = '';
  if (!['won', 'lost'].includes(g.phase)) {
    const other = state.seats[g.turn];
    if (locked) html = '';
    else if (!isMyTurn()) {
      const doing = { play: 'prépare son attaque', suffer: `doit encaisser ${g.attack}`, choose: 'désigne le prochain joueur' }[g.phase];
      html = `<p class="hint">${other.online ? `${esc(other.name)} ${doing}.` : `${esc(other.name)} est déconnecté. ${other.vacant ? "Quelqu'un peut prendre sa place avec l'ID, ou l'automate joue ce tour." : 'On lui laisse un instant pour revenir.'}`}</p>
        ${other.vacant ? '<button class="btn" data-do="ghost">Automate</button>' : ''}`;
    } else if (g.phase === 'choose') {
      html = `<p class="hint">Qui joue ensuite ?</p>${state.seats.map((s, i) => `<button class="btn" data-choose="${i}">${i === state.me ? 'Moi' : esc(s.name)}</button>`).join('')}`;
    } else {
      const d = describe(g);
      html = `<p class="hint ${d.cls ?? ''}"><span>${d.html}</span></p>`;
      if (g.phase === 'play') {
        html += `<button class="btn main" data-do="play" ${d.ok ? '' : 'disabled'}>Attaquer</button>`;
        if (state.seats.length > 1) html += `<button class="btn" data-do="yield" ${g.canYield ? '' : 'disabled title="Tous les autres viennent de passer"'}>Passer</button>`;
      } else {
        html += `<button class="btn main" data-do="suffer" ${d.ok ? '' : 'disabled'}>Encaisser</button><button class="btn" data-do="suggest">Au plus juste</button>`;
      }
      if (g.soloJesters) html += `<button class="btn" data-do="soloJester" title="Défausse ta main et refais-la">Bouffon ×${g.soloJesters}</button>`;
    }
  }
  if (el.dataset.html !== html) { el.dataset.html = html; el.innerHTML = html; }
}

function renderEnd(g, locked) {
  $('.end')?.remove();
  if (locked || !['won', 'lost'].includes(g.phase)) return;
  const won = g.phase === 'won', n = g.defeated.length;
  const medal = state.seats.length === 1 && won ? [' Victoire de bronze.', " Victoire d'argent.", " Victoire d'or, sans un seul Bouffon."][g.soloJesters] : '';
  $('.game').insertAdjacentHTML('beforeend', `<div class="end"><div class="plate" role="alertdialog" aria-label="Fin de partie">
    <h2>${won ? 'Le trône est vide' : 'Le royaume tombe'}</h2>
    <p>${won ? `Les douze figures sont renversées.${medal}` : `${n ? `${n} figure${n > 1 ? 's' : ''} renversée${n > 1 ? 's' : ''} sur 12` : 'Aucune figure renversée'}. ${g.enemy ? `${NAMES[g.enemy.card]} tenait encore avec ${g.enemy.hp} points de vie.` : ''}`}</p>
    <div class="actions"><button class="btn main" data-do="again">${state.seats.length === 1 ? 'Rejouer' : 'Retour au salon'}</button><button class="link" data-do="leave">Quitter</button></div></div></div>`);
}

// --- Fiche d'une carte -----------------------------------------------------------------

const card = inspector({ content: cardSheet, onOpen: (c) => sound('info', { suit: suitOf(c), rank: c[0] === 'X' ? 0 : Number(c.slice(1)) }) });

function cardSheet(c) {
  const g = state?.game;
  if (!g) return '';
  const v = valueOf(c), s = suitOf(c), r = Number(c.slice(1)), foe = g.enemy;
  const head = `<h3>${glyph(s)} ${label(c)}</h3>`;
  if (s === 'X') return `${head}<p>Se joue seul. Il n'inflige aucun dégât, mais <b>brise l'immunité</b> de l'ennemi et évite sa riposte. Tu désignes ensuite qui joue.</p>`;
  const power = {
    H: `remet jusqu'à ${v} carte${v > 1 ? 's' : ''} de la défausse sous la pioche`, D: `fait piocher jusqu'à ${v} carte${v > 1 ? 's' : ''}, à tour de rôle`,
    C: 'double les dégâts', S: `réduit l'attaque de l'ennemi de ${v}`,
  }[s];
  const same = Math.min(4, Math.floor(10 / r));
  const mates = r === 1 ? "Peut accompagner n'importe quelle autre carte, sauf un Bouffon." : `Se combine avec un As${same > 1 && r < 11 ? `, ou avec d'autres ${r} (${same} cartes au plus)` : ''}.`;
  let versus = '';
  if (foe) {
    const p = preview(foe, [c]);
    const end = p.exact ? '<b>coup parfait</b>, il rejoint la pioche' : p.kills ? '<b>coup fatal</b>' : `il lui restera ${p.hpAfter} points de vie, et ${p.attackAfter ? `sa riposte sera de ${p.attackAfter}` : 'il ne pourra pas riposter'}`;
    versus = `<p class="versus"><b>${p.damage} dégâts</b> contre ${NAMES[foe.card]} si tu la joues seule : ${end}.</p>${p.blocked.length ? `<p class="blocked">Son pouvoir est annulé : ${NAMES[foe.card]} y est immunisé.</p>` : ''}`;
  }
  return `${head}<p>Vaut <b>${v}</b>, pour attaquer comme pour encaisser.</p><p><b>Pouvoir :</b> ${power}.</p>${versus}<p>${mates}</p>`;
}

// --- Actions ------------------------------------------------------------------------

function toggleCard(c) {
  const g = state?.game;
  if (busy || pending || !g || !isMyTurn() || g.phase === 'choose') return;
  if (selected.has(c)) selected.delete(c);
  else {
    // Une carte incompatible remplace la sélection plutôt que d'afficher une erreur.
    if (g.phase === 'play' && playError([...selected, c])) selected.clear();
    selected.add(c);
  }
  sound('pick');
  render();
}

async function copyLink() {
  const url = `${location.origin}${location.pathname}#${state.code}`;
  try { await navigator.clipboard.writeText(url); toast('Lien copié. Envoie-le à tes amis.'); } catch { prompt('Copie ce lien :', url); }
}

let leaving = 0;
const DO = {
  copy: copyLink,
  rules: () => $('#rules').showModal(),
  close: () => $('#rules').close(),
  start: () => net.send({ t: 'start' }),
  play: () => order({ t: 'play', cards: [...selected] }),
  suffer: () => order({ t: 'suffer', cards: [...selected] }),
  yield: () => order({ t: 'yield' }),
  soloJester: () => order({ t: 'soloJester' }),
  ghost: () => order({ t: 'ghost' }),
  suggest: () => { selected = new Set(cheapestDiscard(state.game.hand, attackOf(state.game.enemy)) ?? []); render(); },
  again: () => { const solo = state.seats.length === 1; net.send({ t: 'lobby' }); if (solo) net.send({ t: 'start' }); },
  sound: () => { mixer.hidden = !mixer.hidden; if (!mixer.hidden) $('input', mixer).focus(); },
  emotes: (b) => { const m = $('.emotes .menu'); m.hidden = !m.hidden; b.setAttribute('aria-expanded', !m.hidden); },
  leave: () => {
    const playing = state?.game && !['won', 'lost'].includes(state.game.phase);
    if (playing && Date.now() - leaving > 3500) {
      leaving = Date.now();
      return toast(state.me === 0 && state.seats.length > 1 ? 'Partir ferme la partie pour tous. Clique encore pour confirmer.' : 'Clique encore pour quitter la partie.');
    }
    history.replaceState(null, '', location.pathname);
    net.leave();
    goHome();
  },
};

document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!mixer.contains(e.target) && b?.dataset.do !== 'sound') mixer.hidden = true;
  if (!b) { if (e.target.id === 'rules') e.target.close(); return; }
  if (b.closest('.hand')) return toggleCard(b.dataset.card);
  if (b.dataset.emote) { net.send({ t: 'emote', i: Number(b.dataset.emote) }); $('.emotes .menu').hidden = true; return; }
  if (b.dataset.choose) return order({ t: 'choose', player: Number(b.dataset.choose) });
  const act = b.dataset.do;
  if ((busy || pending) && ['again', 'suggest'].includes(act)) return;
  DO[act]?.(b);
});

// --- Réglages du son -------------------------------------------------------------------

const mixer = Object.assign(document.createElement('div'), { className: 'mixer plate', hidden: true });
mixer.setAttribute('role', 'group');
mixer.setAttribute('aria-label', 'Réglages du son');
mixer.innerHTML = [['music', 'Musique'], ['fx', 'Effets']].map(([k, t]) => `<label>${t}<input type="range" min="0" max="100" step="5" data-level="${k}" value="${Math.round(levels[k] * 100)}"></label>`).join('');
document.body.append(mixer);
mixer.addEventListener('input', (e) => {
  setVolume(e.target.dataset.level, e.target.value / 100);
  if (e.target.dataset.level === 'music') setLevel();
});
mixer.addEventListener('change', (e) => { if (e.target.dataset.level === 'fx') sound('card'); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') mixer.hidden = true; });

// --- Démarrage ------------------------------------------------------------------------

$('#rules').innerHTML = rulesHTML(glyph);
const linked = /^#[A-Za-z]{5}$/.test(location.hash) ? location.hash.slice(1).toUpperCase() : '';
goHome();
if (linked) $('form', app).code.value = linked;
// Un joueur déjà assis à cette table (rechargement de page) la retrouve directement.
if (linked && (local.get(`ke-seat-${linked}`) || local.get(`ke-host-${linked}`))) {
  history.replaceState(null, '', '#' + linked);
  enter(() => net.enter(linked, name()), 'Retour à la table…', linked);
}
addEventListener('hashchange', () => { if (screen === 'home' && location.hash.length === 6) { $('form', app).code.value = location.hash.slice(1).toUpperCase(); } });

try {
  blows = await import('./scene.js');
  stage = new blows.Stage($('#stage'));
  if (state?.game) { stage.frameFor('game'); $('.hand').dataset.key = ''; render(); } else showParade();
} catch (e) {
  console.warn('Rendu 3D indisponible, le jeu continue sans.', e);
}
