// The one way a script of this repo serves HTTP and hands out files (docs/specs/003-system-architecture/e2e-smoke.md
// "Where the stack listens and what it serves"): it listens on this machine alone, answers only a loopback name, and
// a request reaches no file outside the folder it is served from.
import { realpathSync, statSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';

export const LOOPBACK_ADDRESS = '127.0.0.1';

// A page elsewhere can point a name of its own at 127.0.0.1, and its requests then carry that name.
const LOOPBACK_HOST = /^(?:localhost|127(?:\.\d{1,3}){3}|\[::1\])(?::\d+)?$/i;

// Quoted, so a request cannot write lines of its own into the log.
const refuse = (what, value) =>
  console.warn(`[loopback] refused ${what}: ${JSON.stringify(value)}`);

function realPathOf(file) {
  try {
    return realpathSync(file);
  } catch {
    return null;
  }
}

function isWithin(realRoot, realFile) {
  const fromRoot = path.relative(realRoot, realFile);
  return fromRoot !== '..' && !fromRoot.startsWith(`..${path.sep}`) && !path.isAbsolute(fromRoot);
}

/**
 * The first of `candidates` that is a file in `root`, or null. Judged by its real path, so neither `..` nor a link
 * leads out, and that real path is what comes back.
 * @param {string} root
 * @param {...string} candidates paths under `root`, decoded
 * @returns {string | null}
 */
export function fileWithin(root, ...candidates) {
  const realRoot = realPathOf(root);
  if (!realRoot) return null;
  for (const candidate of candidates) {
    const file = realPathOf(path.join(realRoot, candidate));
    if (!file) continue;
    if (!isWithin(realRoot, file)) {
      refuse('a path outside the served folder', candidate);
      continue;
    }
    if (statSync(file).isFile()) return file;
  }
  return null;
}

// The path a request asks for, decoded once, or null when it is none.
function decodedPath(target) {
  try {
    const pathname = decodeURIComponent(new URL(target, 'http://localhost').pathname);
    return pathname.includes('\0') ? null : pathname;
  } catch {
    return null;
  }
}

function answer(res, status, text) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(text);
}

/**
 * Serves HTTP to this machine alone; resolves once it listens.
 * @param {{
 *   port: number,
 *   onRequest: (req: http.IncomingMessage, res: http.ServerResponse, pathname: string) => void,
 *   onUpgrade?: (
 *     req: http.IncomingMessage,
 *     socket: import('node:stream').Duplex,
 *     head: Buffer,
 *     pathname: string,
 *   ) => void,
 * }} options `pathname` is the request's path, decoded
 * @returns {Promise<http.Server>}
 */
export function listenOnLoopback({ port, onRequest, onUpgrade }) {
  const server = http.createServer((req, res) => {
    if (!LOOPBACK_HOST.test(req.headers.host ?? '')) {
      refuse('a Host that is not this machine', req.headers.host);
      return answer(res, 403, 'This server answers localhost only');
    }
    const pathname = decodedPath(req.url);
    if (pathname === null) {
      refuse('a path that does not read', req.url);
      return answer(res, 400, 'Bad request');
    }
    onRequest(req, res, pathname);
  });
  if (onUpgrade) {
    server.on('upgrade', (req, socket, head) => {
      const pathname = decodedPath(req.url);
      if (!LOOPBACK_HOST.test(req.headers.host ?? '') || pathname === null) {
        refuse('a WebSocket', { host: req.headers.host, url: req.url });
        socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
        return;
      }
      onUpgrade(req, socket, head, pathname);
    });
  }
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, LOOPBACK_ADDRESS, () => {
      server.off('error', reject);
      resolve(server);
    });
  });
}
