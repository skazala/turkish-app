// Локальний сервер для перевірки: http://localhost:8080/turkish-app/ (підпапка, як на GitHub Pages).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, normalize, extname, sep } from 'node:path';

const root = join(import.meta.dirname, '..');
const port = Number(process.env.PORT ?? 8080);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg' };
createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (!path.startsWith('/turkish-app/')) return res.writeHead(302, { Location: '/turkish-app/' }).end();
  const file = normalize(join(root, path.slice('/turkish-app/'.length) || 'index.html'));
  if (!file.startsWith(root + sep) || file.includes(`${sep}.`)) return res.writeHead(404).end();
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': `${TYPES[extname(file)] ?? 'application/octet-stream'}; charset=utf-8`, 'Cache-Control': 'max-age=600' }).end(body);
  } catch { res.writeHead(404).end('404'); }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}/turkish-app/`));
