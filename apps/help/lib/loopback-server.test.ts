import {
  createReadStream,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { fileWithin, listenOnLoopback } from '../../../scripts/loopback-server.mjs';

// docs/specs/003-system-architecture/e2e-smoke.md "Where the stack listens and what it serves": a local server answers
// this machine alone, by a loopback name, and hands out only files of the folder it serves.

const MARKER = 'a file beside the build';
const parent = realpathSync(mkdtempSync(path.join(tmpdir(), 'loopback-server-')));
const out = path.join(parent, 'out');
let server: http.Server;

beforeAll(async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  mkdirSync(path.join(out, 'docs'), { recursive: true });
  mkdirSync(path.join(parent, 'out-old'));
  writeFileSync(path.join(out, 'new.html'), 'a page');
  writeFileSync(path.join(out, 'a name.txt'), 'a spaced name');
  writeFileSync(path.join(out, 'docs', 'index.html'), 'an index');
  writeFileSync(path.join(parent, 'marker.txt'), MARKER);
  writeFileSync(path.join(parent, 'out-old', 'marker.txt'), MARKER);
  symlinkSync(path.join(parent, 'marker.txt'), path.join(out, 'link-out.txt'));
  symlinkSync(parent, path.join(out, 'folder-out'));
  symlinkSync(path.join(out, 'new.html'), path.join(out, 'link-in.html'));
  server = await listenOnLoopback({
    port: 0,
    onRequest: (_req, res, pathname) => {
      const file = fileWithin(out, pathname, `${pathname}.html`, path.join(pathname, 'index.html'));
      res.writeHead(file ? 200 : 404, { 'Content-Type': 'text/plain; charset=utf-8' });
      if (file) createReadStream(file).pipe(res);
      else res.end('not found');
    },
    onUpgrade: (_req, socket) => socket.end('HTTP/1.1 101 Switching Protocols\r\n\r\n'),
  });
});

afterAll(() => {
  server.close();
  rmSync(parent, { recursive: true, force: true });
  vi.restoreAllMocks();
});

type Answer = { status: number | undefined; body: string };

// `fetch` tidies a path before it sends it; `http.request` sends it as written.
function ask(requestPath: string, headers: http.OutgoingHttpHeaders = {}): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const { port } = server.address() as AddressInfo;
    const req = http.request(
      { host: '127.0.0.1', port, path: requestPath, agent: false, headers },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => (body += chunk));
        res.on('end', () => resolve({ status: res.statusCode, body }));
      },
    );
    req.on('upgrade', (res, socket) => {
      socket.destroy();
      resolve({ status: res.statusCode, body: '' });
    });
    req.on('error', reject);
    req.end();
  });
}

describe('a local server’s files', () => {
  it.each([
    ['/new', 'a page'],
    ['/a%20name.txt', 'a spaced name'],
    ['/docs', 'an index'],
    ['/docs/../new.html', 'a page'],
    ['/link-in.html', 'a page'],
  ])('serves %s from the build', async (requestPath, body) => {
    expect(await ask(requestPath)).toEqual({ status: 200, body });
  });

  it.each([
    ['a plain climb', '/../marker.txt'],
    ['an encoded slash', '/..%2fmarker.txt'],
    ['encoded dots and slash', '/%2e%2e%2fmarker.txt'],
    ['a climb from a folder inside', '/docs%2f..%2f..%2fmarker.txt'],
    ['a backslash', '/..\\marker.txt'],
    ['an encoded backslash', '/..%5cmarker.txt'],
    ['a double encoding', '/..%252fmarker.txt'],
    ['an absolute path', `/${encodeURIComponent(path.join(parent, 'marker.txt'))}`],
    ['a neighbour whose name starts the same', '/..%2fout-old%2fmarker.txt'],
    ['a link that leads out', '/link-out.txt'],
    ['a file under a linked folder that leads out', '/folder-out/marker.txt'],
  ])('answers %s as a missing file', async (_name, requestPath) => {
    expect(await ask(requestPath)).toEqual({ status: 404, body: 'not found' });
  });

  it.each([
    ['a NUL', '/new.html%00.txt'],
    ['a path that does not decode', '/%E0%A4%A'],
    ['a target that is no address', '//'],
  ])('refuses %s and keeps running', async (_name, requestPath) => {
    expect((await ask(requestPath)).status).toBe(400);
    expect((await ask('/new')).status).toBe(200);
  });

  it('finds nothing in a folder that does not exist', () => {
    expect(fileWithin(path.join(parent, 'never-built'), '/new.html')).toBeNull();
  });
});

describe('a local server’s callers', () => {
  it('listens on this machine alone', () => {
    expect((server.address() as AddressInfo).address).toBe('127.0.0.1');
  });

  it.each([
    'localhost',
    'localhost:4002',
    'LOCALHOST:4002',
    '127.0.0.1:4002',
    '127.8.0.1',
    '[::1]:4002',
  ])('answers the Host %s', async (host) => {
    expect((await ask('/new', { host })).status).toBe(200);
  });

  it.each([
    'docs.example',
    'docs.example:4002',
    '192.168.1.2:4002',
    'localhost.docs.example',
    '127.0.0.1.docs.example',
    'user@localhost',
  ])('refuses the Host "%s"', async (host) => {
    expect((await ask('/new', { host })).status).toBe(403);
  });

  it('refuses a WebSocket opened under another name', async () => {
    const upgrade = { connection: 'Upgrade', upgrade: 'websocket' };
    expect((await ask('/api/x', { ...upgrade, host: 'localhost' })).status).toBe(101);
    expect((await ask('/api/x', { ...upgrade, host: 'docs.example' })).status).toBe(403);
  });
});
