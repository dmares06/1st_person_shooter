// Tiny static server: `npm run dev`, then open the printed address (or your computer's LAN address on a phone).
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), port = +process.env.PORT || 5173;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' };
http.createServer(async (q, r) => {
  try {
    const p = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = path.join(root, p === '/' ? 'index.html' : p);
    if (!f.startsWith(root + path.sep) || f.includes(`${path.sep}.`)) throw 0;
    const b = await readFile(f); r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(b);
  } catch { r.writeHead(404); r.end('not found'); }
}).listen(port, () => console.log(`http://localhost:${port}`));
