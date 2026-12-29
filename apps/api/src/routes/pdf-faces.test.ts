// The mark faces (docs/specs/035-pdf-documents/files-print-and-sync.md "Repository sync", The mark faces): every face
// MARK_FACE_HASHES names, by its key, from the worker's static assets; immutable, for anyone; nothing else.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MARK_FACE_HASHES } from '@livedoc/pdf-documents/mark-face-hashes';
import type { Env } from '../types';
import { handlePdf } from './pdf';
import { FACE_CACHE_CONTROL } from './pdf-faces';
import { makeTestRouteContext } from './test-route-context';

const KEY = Object.values(MARK_FACE_HASHES)[0]!;
const BYTES = Uint8Array.of(119, 79, 70, 70);

function ask(key: string, faces: Env['MARK_FACES'] | null, method = 'GET') {
  return handlePdf(
    makeTestRouteContext(method, `/api/pdf/faces/${key}`, {
      owner: null,
      env: (faces ? { MARK_FACES: faces } : {}) as unknown as Env,
    }),
  );
}

const assets = (status = 200) => {
  const fetch = vi.fn(async () =>
    status === 200 ? new Response(BYTES) : new Response('', { status }),
  );
  return { fetch } as unknown as NonNullable<Env['MARK_FACES']> & { fetch: typeof fetch };
};

beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

describe('GET /api/pdf/faces/{key}', () => {
  it('answers a face the table names, immutable, to anyone signed in or not', async () => {
    const faces = assets();
    const res = await ask(KEY, faces);
    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(BYTES);
    expect(res.headers.get('Content-Type')).toBe('font/woff2');
    expect(res.headers.get('Cache-Control')).toBe(FACE_CACHE_CONTROL);
    expect(res.headers.get('ETag')).toBe(`"${KEY}"`);
    expect(faces.fetch).toHaveBeenCalledWith(
      expect.objectContaining({ url: `https://mark-faces/${KEY}.woff2` }),
    );
  });

  it('names nothing for any other key, never reaching the assets', async () => {
    const faces = assets();
    for (const key of ['f'.repeat(64), '..%2Fwrangler.toml', 'x']) {
      const res = await ask(key, faces);
      expect([res.status, await res.json()]).toEqual([404, { error: 'face_not_found' }]);
    }
    expect(faces.fetch).not.toHaveBeenCalled();
  });

  it('says a face the build did not write is not found, and logs it', async () => {
    const res = await ask(KEY, assets(404));
    expect([res.status, await res.json()]).toEqual([404, { error: 'face_not_found' }]);
    expect(console.warn).toHaveBeenCalledWith(
      `[pdf] face-missing key=${KEY.slice(0, 8)} status=404`,
    );
  });

  it('answers 503 on a host without the faces', async () => {
    const res = await ask(KEY, null);
    expect([res.status, await res.json()]).toEqual([503, { error: 'faces_unavailable' }]);
  });

  it('takes a GET alone', async () => {
    expect((await ask(KEY, assets(), 'POST')).status).toBe(405);
  });
});
