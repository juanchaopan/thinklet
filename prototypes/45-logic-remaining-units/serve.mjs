import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)));
const REPO_CONTENT = resolve(ROOT, '..', '..', 'content');
const PORT = Number(process.env.PORT || 4390);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.yaml': 'text/yaml; charset=utf-8',
};

const server = createServer((req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/components-index.html';
  const safe = normalize(rel).replace(/^(\.\.(\/|\\|$))+/, '');
  let file = join(ROOT, safe);
  if (existsSync(file) && statSync(file).isDirectory()) {
    file = join(file, 'index.html');
  }
  // Fallback to repo content/ worktree for existing Units 1-7 items & narrations
  if ((!file.startsWith(ROOT) || !existsSync(file) || !statSync(file).isFile()) && safe.replace(/\\/g, '/').startsWith('/content/')) {
    const sub = safe.replace(/\\/g, '/').slice('/content/'.length);
    const fb = join(REPO_CONTENT, sub);
    if (fb.startsWith(REPO_CONTENT) && existsSync(fb) && statSync(fb).isFile()) {
      file = fb;
    }
  }
  if (!existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  const type = MIME[extname(file).toLowerCase()] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
  });
  createReadStream(file).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Prototype server listening at http://127.0.0.1:${PORT}/components-index.html`);
});
