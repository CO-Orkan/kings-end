export const SUIT = { H: 'cœur', D: 'carreau', C: 'trèfle', S: 'pique', X: 'bouffon' };
export const RANK = { 1: 'As', 11: 'Valet', 12: 'Dame', 13: 'Roi' };
export const NAMES = {
  H11: 'Amaury le Tendre', D11: 'Lucre le Page', C11: 'Ronce', S11: 'Estoc',
  H12: 'Ysolde la Saignée', D12: 'Aurélie Sans-Prix', C12: 'Sylve aux Bois', S12: 'Dame Mortelame',
  H13: 'Carmin IV', D13: 'Midas le Creux', C13: 'Le Cornu', S13: 'Nox le Dernier',
};
export const IMMUNE = {
  H: 'le cœur ne soigne pas la pioche', D: 'le carreau ne fait pas piocher',
  C: 'le trèfle ne double pas les dégâts', S: "le pique n'affaiblit pas la riposte",
};
export const EMOTES = ['Bien joué !', 'Courage !', 'Aïe…', 'On y croit !', 'Patience.', 'Oups.', 'Pour le royaume !', 'Merci !'];

const PATH = {
  H: 'M50 94C35 72 6 55 8 32 10 7 43 5 50 29 57 5 90 7 92 32 94 55 65 72 50 94Z',
  D: 'M50 3Q62 34 85 50 62 66 50 97 38 66 15 50 38 34 50 3Z',
  C: 'M50 4a21 21 0 0 1 17 33 21 21 0 1 1-12 32Q56 85 67 96H33Q44 85 45 69A21 21 0 1 1 33 37 21 21 0 0 1 50 4Z',
  S: 'M50 4C62 24 93 40 92 62 90 82 64 84 55 68Q56 85 67 96H33Q44 85 45 68C36 84 10 82 8 62 7 40 38 24 50 4Z',
  X: 'M50 44Q52 14 74 10 66 22 70 34 86 26 95 44 82 44 76 58V74H24V58Q18 44 5 44 14 26 30 34 34 22 26 10 48 14 50 44ZM24 80H76V92H24Z',
};
export const glyph = (s) => `<svg class="glyph" viewBox="0 0 100 100" aria-hidden="true"><path d="${PATH[s]}"/></svg>`;
export const suitOf = (c) => c[0];
export const label = (c) => (c[0] === 'X' ? 'Bouffon' : `${RANK[Number(c.slice(1))] ?? c.slice(1)} de ${SUIT[c[0]]}`);
export const corner = (c) => { const r = Number(c.slice(1)); return c[0] === 'X' ? '' : { 1: 'A', 11: 'V', 12: 'D', 13: 'R' }[r] ?? String(r); };
