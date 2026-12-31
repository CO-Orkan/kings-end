// Petit serveur local pour développer. En ligne, GitHub Pages sert docs/ tel quel.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs');
const PORT = Number(process.env.PORT) || 3000;
const BASE = process.env.BASE ?? '/'; // ex. /kings-end/ pour imiter github.io/kings-end/
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' };

createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (!path.startsWith(BASE)) throw new Error();
    const file = normalize(join(ROOT, '/' + path.slice(BASE.length) + (path.endsWith('/') ? 'index.html' : '')));
    if (!file.startsWith(ROOT + sep)) throw new Error();
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(body);
  } catch { res.writeHead(404).end('Introuvable'); }
}).listen(PORT, '127.0.0.1', () => console.log(`King's End : http://localhost:${PORT}${BASE}`));
