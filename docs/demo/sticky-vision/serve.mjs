// Static server for the sticky-vision demo (two files, nothing else), on this machine alone.
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fileWithin, listenOnLoopback } from '../../../scripts/loopback-server.mjs';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.env.PORT ?? 4199);

const FILES = {
  '/': 'index.html',
  '/index.html': 'index.html',
  '/sticky-vision.bundle.js': 'sticky-vision.bundle.js',
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
};

async function onRequest(_req, res, pathname) {
  const name = Object.hasOwn(FILES, pathname) ? FILES[pathname] : null;
  const file = name && fileWithin(ROOT, name);
  if (!file) {
    res.writeHead(404);
    res.end('not found');
    return;
  }
  try {
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[extname(name)] });
    res.end(data);
  } catch (error) {
    console.error(`[sticky-vision demo] ${name} did not read:`, error);
    res.writeHead(500);
    res.end('read failed');
  }
}

await listenOnLoopback({ port: PORT, onRequest });
console.log(`sticky-vision demo at http://localhost:${PORT}`);
