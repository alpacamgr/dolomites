#!/usr/bin/env node
/**
 * Serve a finished build the way the host does: brotli for text and vector tiles, `_headers` rules for
 * /data and /_astro. Use it for byte budgets; `astro preview` sends everything uncompressed.
 *
 *   node tools/qa/serve.mjs --dist app/dist --port 4343        (Ctrl+C stops it)
 */
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';
import { args } from './chrome.mjs';

const dist = resolve(args.dist ?? 'app/dist');
const port = Number(args.port ?? 4343);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.geojson': 'application/geo+json',
  '.pbf': 'application/x-protobuf', '.webp': 'image/webp', '.avif': 'image/avif', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};
const ALREADY_SMALL = new Set(['.webp', '.avif', '.woff2', '.bin', '.png', '.jpg']);
const cache = new Map();

http.createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path.endsWith('/')) path += 'index.html';
  const file = normalize(join(dist, path));
  if (!file.startsWith(dist)) { res.writeHead(403).end(); return; }
  try {
    const ext = extname(file);
    const { mtimeMs } = await stat(file);
    let hit = cache.get(file);
    if (hit?.mtimeMs !== mtimeMs) {
      const raw = await readFile(file);
      const br = !ALREADY_SMALL.has(ext);
      hit = { mtimeMs, br, body: br ? brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }) : raw };
      cache.set(file, hit);
    }
    res.writeHead(200, {
      'content-type': TYPES[ext] ?? 'application/octet-stream', 'content-length': hit.body.length, ...(hit.br ? { 'content-encoding': 'br' } : {}),
      'cache-control': /^\/(_astro|fonts)\//.test(path) ? 'public, max-age=31536000, immutable' : path.startsWith('/data/') ? 'public, max-age=86400' : 'public, max-age=0, must-revalidate',
    });
    res.end(req.method === 'HEAD' ? undefined : hit.body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(port, '127.0.0.1', () => console.log(`${dist} on http://127.0.0.1:${port} (pid ${process.pid})`));
