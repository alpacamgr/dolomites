#!/usr/bin/env node
/**
 * Serve a finished build the way the host does: brotli for text and vector tiles, the rules of the build's own
 * `_headers`, a 304 without a body for a file the browser already has. Use it for byte budgets; `astro preview`
 * sends everything uncompressed.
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

/** `_headers`: a path with `*` or `:name`, then indented `Name: value`, or `! Name` to drop what earlier rules set. */
const rules = [];
for (const line of (await readFile(join(dist, '_headers'), 'utf8')).split(/\r?\n/)) {
  if (!line.trim() || line.startsWith('#')) continue;
  if (line.startsWith('/')) rules.push([new RegExp(`^${line.trim().replace(/[.+?^$()[\]{}|\\]/g, '\\$&').replace(/\*/g, '.*').replace(/:[a-z]\w*/gi, '[^/]+')}$`), []]);
  else rules.at(-1)[1].push(line.trim());
}
function headersOf(path) {
  const h = {};
  for (const [pattern, lines] of rules) {
    if (!pattern.test(path)) continue;
    for (const l of lines) {
      if (l.startsWith('!')) { delete h[l.slice(1).trim().toLowerCase()]; continue; }
      const [name, value] = [l.slice(0, l.indexOf(':')).toLowerCase(), l.slice(l.indexOf(':') + 1).trim()];
      h[name] = name in h ? `${h[name]}, ${value}` : value;
    }
  }
  return h;
}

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
    const etag = `"${hit.body.length}-${Math.round(mtimeMs)}"`;
    const headers = { 'cache-control': 'public, max-age=0, must-revalidate', etag, ...headersOf(path) };
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers).end(); return; }
    res.writeHead(200, {
      'content-type': TYPES[ext] ?? 'application/octet-stream', 'content-length': hit.body.length, ...(hit.br ? { 'content-encoding': 'br' } : {}),
      ...headers,
    });
    res.end(req.method === 'HEAD' ? undefined : hit.body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(port, '127.0.0.1', () => console.log(`${dist} on http://127.0.0.1:${port} (pid ${process.pid})`));
