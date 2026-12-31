// La table de jeu. Vit dans le navigateur de l'hôte, qui arbitre pour tout le monde.
// Un "conn" est { send(message), kick() } : l'hôte lui-même, ou un joueur distant.
import { createGame, actions, viewFor } from './engine.js';
import { botMove } from './bot.js';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // sans I ni O, trop ambigus à dicter
export const MAX_SEATS = 4;

const rng = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
export const newCode = () => Array.from({ length: 5 }, () => ALPHABET[Math.floor(rng() * ALPHABET.length)]).join('');
const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
const cleanName = (n) => String(n ?? '').replace(/[\p{C}<>]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Anonyme';
const fail = (msg) => { throw Object.assign(new Error(msg), { userFacing: true }); };

export class Room {
  /** Le siège 0 est toujours celui de l'hôte. `saved` restaure une table après un rechargement. */
  constructor({ code = newCode(), graceMs = 20_000, onChange = () => {}, saved = null } = {}) {
    this.code = saved?.code ?? code;
    this.graceMs = graceMs;
    this.onChange = onChange;
    this.game = saved?.game ?? null;
    this.seats = (saved?.seats ?? []).map((s) => ({ ...s, conn: null, since: Date.now() }));
  }

  toJSON() {
    return { code: this.code, game: this.game, seats: this.seats.map(({ name, token }) => ({ name, token })) };
  }

  /** Point d'entrée unique des messages, locaux ou distants. */
  handle(conn, m) {
    if (!m || typeof m !== 'object') return;
    try {
      if (m.t === 'join') return this.join(conn, m);
      if (!conn.seat) return;
      switch (m.t) {
        case 'leave': return this.leave(conn);
        case 'start': return this.#start(conn);
        case 'lobby': return this.#lobby();
        case 'ghost': return this.#ghost();
        case 'emote': return this.#emote(conn, m.i);
        case 'play': case 'suffer':
          return this.#act(conn, m.t, { cards: Array.isArray(m.cards) ? m.cards.slice(0, 10).map(String) : [] });
        case 'yield': case 'soloJester': return this.#act(conn, m.t, {});
        case 'choose': return this.#act(conn, 'choose', { player: m.player });
      }
    } catch (e) {
      if (!e.userFacing) console.error(e);
      conn.send({ t: 'error', in: m.t, msg: e.userFacing ? e.message : 'Erreur inattendue.' });
    }
  }

  join(conn, { name, token, soft }) {
    if (conn.seat) return;
    // Retour d'un joueur déjà assis. "soft" : jeton d'un autre onglet, valable si le siège est libre.
    const known = token && this.seats.find((s) => s.token === token);
    if (known && !(soft && known.conn)) {
      if (known.conn) { known.conn.seat = null; known.conn.kick(); }
      return this.#attach(known, conn);
    }
    if (this.game) {
      const seat = this.seats.find((s) => this.#vacant(s));
      if (!seat) fail('La partie a déjà commencé. Un siège se libère si un joueur part.');
      seat.token = newToken();
      seat.name = '';
      seat.name = this.#uniqueName(name);
      return this.#attach(seat, conn);
    }
    if (this.seats.length >= MAX_SEATS) {
      const i = this.seats.findIndex((s) => this.#vacant(s));
      if (i < 0) fail('Cette partie est déjà complète (4 joueurs).');
      this.seats.splice(i, 1);
    }
    const seat = { token: newToken(), name: this.#uniqueName(name), conn: null, since: 0 };
    this.seats.push(seat);
    this.#attach(seat, conn);
  }

  disconnect(conn) {
    const seat = conn.seat;
    conn.seat = null;
    if (!seat || seat.conn !== conn) return;
    seat.conn = null;
    seat.since = Date.now();
    this.#broadcast();
    // À la fin du délai de grâce, le siège s'ouvre à l'automate ou à un remplaçant.
    const timer = setTimeout(() => { if (!seat.conn && this.seats.includes(seat)) this.#broadcast(); }, this.graceMs + 50);
    timer.unref?.();
  }

  leave(conn) {
    const seat = conn.seat;
    if (!seat) return;
    conn.seat = null;
    seat.conn = null;
    seat.since = 0; // départ volontaire : siège libre immédiatement
    if (!this.game) this.seats = this.seats.filter((s) => s !== seat);
    this.#broadcast();
  }

  close() { for (const s of this.seats.slice(1)) s.conn?.send({ t: 'closed' }); }

  #vacant(s) { return !s.conn && s !== this.seats[0] && Date.now() - s.since >= this.graceMs; }

  #uniqueName(name) {
    const base = cleanName(name);
    let out = base;
    for (let i = 2; this.seats.some((s) => s.name === out); i++) out = `${base.slice(0, 13)} ${i}`;
    return out;
  }

  #attach(seat, conn) {
    seat.conn = conn;
    conn.seat = seat;
    conn.send({ t: 'welcome', code: this.code, token: seat.token });
    this.#broadcast();
  }

  #start(conn) {
    if (this.game) fail('La partie est déjà lancée.');
    if (conn.seat !== this.seats[0]) fail("Seul l'hôte peut lancer la partie.");
    this.seats = this.seats.filter((s) => s.conn);
    this.game = createGame(this.seats.length, rng);
    this.#broadcast([{ t: 'start' }, { t: 'enemy', card: this.game.enemy.card }]);
  }

  #act(conn, name, payload) {
    if (!this.game) fail("La partie n'a pas commencé.");
    if (this.seats[this.game.turn] !== conn.seat) fail("Ce n'est pas ton tour.");
    this.#broadcast(actions[name](this.game, payload, rng));
  }

  /** Un joueur présent fait jouer l'automate à la place d'un absent. */
  #ghost() {
    const g = this.game;
    if (!g || !['play', 'suffer', 'choose'].includes(g.phase)) return;
    if (!this.#vacant(this.seats[g.turn])) fail('Ce joueur peut encore revenir.');
    const [name, payload] = botMove(g);
    this.#broadcast(actions[name](g, payload, rng));
  }

  #emote(conn, i) {
    if (!Number.isInteger(i) || i < 0 || i > 7 || Date.now() - (conn.lastEmote ?? 0) < 900) return;
    conn.lastEmote = Date.now();
    const by = this.seats.indexOf(conn.seat);
    for (const s of this.seats) s.conn?.send({ t: 'emote', by, i });
  }

  #lobby() {
    if (!this.game || !['won', 'lost'].includes(this.game.phase)) fail("La partie n'est pas finie.");
    this.game = null;
    this.seats = this.seats.filter((s) => s.conn);
    this.#broadcast();
  }

  #broadcast(events = []) {
    this.onChange(this);
    const seats = this.seats.map((s, i) => ({ name: s.name, online: !!s.conn, vacant: this.#vacant(s), host: i === 0 }));
    this.seats.forEach((s, me) => s.conn?.send({
      t: 'state', code: this.code, me, seats, game: this.game && viewFor(this.game, me), events,
    }));
  }
}
