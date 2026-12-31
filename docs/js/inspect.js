// Détail d'une carte : curseur immobile, un anneau se remplit, puis la fiche s'ouvre.
// Bouger pendant le remplissage annule. Au doigt : appui long. Au clavier : focus.
const STILL = 160, FILL = 700, SLACK = 4, SLACK_TOUCH = 12;
const TARGET = '.hand .card, .table .card';

export function inspector({ content, onOpen = () => {} }) {
  const ring = document.createElement('div'), tip = document.createElement('div');
  ring.className = 'dwell';
  ring.hidden = true;
  ring.innerHTML = '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="19"/><circle class="fill" cx="24" cy="24" r="19" pathLength="1"/></svg>';
  tip.className = 'tip plate';
  tip.setAttribute('role', 'tooltip');
  tip.id = 'tip';
  tip.hidden = true;
  document.body.append(ring, tip);
  let timer = 0, card = null, at = null, shown = null, swallow = false;

  function cancel() { clearTimeout(timer); timer = 0; ring.hidden = true; }
  function hide() { cancel(); shown?.removeAttribute('aria-describedby'); shown = null; tip.hidden = true; }

  function open(target) {
    cancel();
    if (!target.isConnected) return;
    const html = content(target.dataset.card);
    if (!html) return;
    hide();
    shown = target;
    tip.innerHTML = html;
    tip.dataset.suit = target.dataset.suit;
    tip.hidden = false;
    target.setAttribute('aria-describedby', 'tip');
    const c = target.getBoundingClientRect(), t = { width: tip.offsetWidth, height: tip.offsetHeight }, gap = 20; // hors animation d'ouverture
    const above = c.top - t.height - gap;
    tip.style.left = `${Math.max(10, Math.min(innerWidth - t.width - 14, c.left + c.width / 2 - t.width / 2))}px`;
    tip.style.top = `${Math.max(10, above >= 10 ? above : Math.min(innerHeight - t.height - 14, c.bottom + gap))}px`;
    onOpen(target.dataset.card);
  }
  function arm(target, x, y, touch) {
    cancel();
    card = target; at = { x, y };
    timer = setTimeout(() => {
      ring.style.left = `${x}px`;
      ring.style.top = `${y - (touch ? 58 : 0)}px`; // au doigt, l'anneau reste visible au-dessus
      ring.hidden = false;
      timer = setTimeout(() => { if (touch) swallow = true; open(target); }, FILL);
    }, STILL);
  }

  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') { if (timer && Math.hypot(e.clientX - at.x, e.clientY - at.y) > SLACK_TOUCH) cancel(); return; }
    const target = e.target.closest?.(TARGET) ?? null;
    if (shown) { if (target === shown) return; hide(); }
    if (!target || e.buttons) { card = null; return cancel(); }
    if (timer && target === card && Math.hypot(e.clientX - at.x, e.clientY - at.y) <= SLACK) return;
    arm(target, e.clientX, e.clientY, false);
  });
  addEventListener('pointerdown', (e) => {
    swallow = false;
    hide();
    const target = e.target.closest?.(TARGET);
    if (target && e.pointerType !== 'mouse') arm(target, e.clientX, e.clientY, true);
  });
  for (const end of ['pointerup', 'pointercancel']) addEventListener(end, (e) => { if (e.pointerType !== 'mouse') cancel(); });
  // L'appui long ouvre la fiche : le clic qui suit ne doit pas aussi choisir la carte.
  addEventListener('click', (e) => { if (swallow) { swallow = false; e.stopPropagation(); e.preventDefault(); } }, true);
  addEventListener('contextmenu', (e) => { if (e.target.closest?.(TARGET)) e.preventDefault(); });
  document.documentElement.addEventListener('pointerleave', hide);
  addEventListener('blur', hide);
  addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
  addEventListener('focusin', (e) => {
    const target = e.target.closest?.(TARGET);
    if (!target?.matches(':focus-visible')) return;
    hide();
    timer = setTimeout(() => open(target), STILL + FILL);
  });
  addEventListener('focusout', () => { if (shown?.matches(':focus-visible') || !shown) hide(); });
  return { hide, sync: () => { if ((shown && !shown.isConnected) || (timer && card && !card.isConnected)) hide(); } };
}
