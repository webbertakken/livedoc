import { describe, expect, it } from 'vitest';
import type { VerbContext } from '@livedoc/agent-verbs';
import { createApiClient } from '@livedoc/api-client';
import { blobKeyOf } from '@livedoc/document';
import { sendBlob } from './blob-send';

// docs/specs/006-document/blob-store.md "Getting bytes in": asked first, then sent whole or in parts, an unfinished
// upload resumed from the parts storage has; for a document, its owner's.

type Asked = { method: string; path: string; bytes: number };

function contextOf(answer: (asked: Asked) => Response) {
  const asked: Asked[] = [];
  const lines: string[] = [];
  const api = createApiClient({
    baseUrl: 'https://docs.nu/api',
    fetch: async (request) => {
      const url = new URL(request.url);
      const one = {
        method: request.method,
        path: url.pathname.replace(/^\/api/, '') + url.search,
        bytes: (await request.arrayBuffer()).byteLength,
      };
      asked.push(one);
      return answer(one);
    },
    headers: () => ({}),
  });
  const ctx = { api, log: (line: string) => lines.push(line) } as unknown as VerbContext;
  return { ctx, asked, lines };
}

const BYTES = new Uint8Array([1, 2, 3, 4, 5, 6, 7]);

describe('sendBlob', () => {
  it('sends nothing the store holds already', async () => {
    const key = await blobKeyOf(BYTES);
    const { ctx, asked } = contextOf(() => Response.json({ held: true }));
    expect(await sendBlob(ctx, key, BYTES, 'd/1')).toEqual({ held: true });
    expect(asked).toEqual([{ method: 'GET', path: `/files/${key}?document=d%2F1`, bytes: 0 }]);
  });

  it('sends a small file in one request, the caller’s own without a document', async () => {
    const key = await blobKeyOf(BYTES);
    const { ctx, asked, lines } = contextOf((a) =>
      a.method === 'GET' ? Response.json({ held: false }) : Response.json({}, { status: 201 }),
    );
    expect(await sendBlob(ctx, key, BYTES, null)).toEqual({ held: false });
    expect(asked.map((a) => `${a.method} ${a.path} ${a.bytes}`)).toEqual([
      `GET /files/${key} 0`,
      `PUT /files/${key} 7`,
    ]);
    expect(lines).toEqual([`blob-sent ${key.slice(0, 8)} bytes=7 parts=1`]);
  });

  it('sends a larger file in parts, resuming the parts storage has', async () => {
    const key = await blobKeyOf(BYTES);
    const { ctx, asked, lines } = contextOf((a) => {
      if (a.method === 'GET') return Response.json({ held: false });
      if (a.path.includes('/uploads?'))
        return Response.json({ upload: 'u 1', partBytes: 3, parts: [2] }, { status: 201 });
      return Response.json({ parts: [] });
    });
    expect(await sendBlob(ctx, key, BYTES, 'd', 4)).toEqual({ held: false });
    expect(asked.map((a) => `${a.method} ${a.path} ${a.bytes}`)).toEqual([
      `GET /files/${key}?document=d 0`,
      `POST /files/${key}/uploads?size=7&document=d 0`,
      `PUT /files/${key}/uploads/u%201/parts/1?document=d 3`,
      `PUT /files/${key}/uploads/u%201/parts/3?document=d 1`,
      `POST /files/${key}/uploads/u%201/complete?document=d 0`,
    ]);
    expect(lines).toEqual([`blob-sent ${key.slice(0, 8)} bytes=7 parts=3 resumed=1`]);
  });

  it('answers held when an upload in parts finds the bytes held', async () => {
    const key = await blobKeyOf(BYTES);
    const { ctx } = contextOf((a) =>
      a.method === 'GET' ? Response.json({ held: false }) : Response.json({ held: true }),
    );
    expect(await sendBlob(ctx, key, BYTES, null, 4)).toEqual({ held: true });
  });
});
