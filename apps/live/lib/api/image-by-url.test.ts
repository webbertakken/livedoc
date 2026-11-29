// docs/specs/009-elements/images.md "A picture by its address": the api's picture as a file named by its address, with
// the type its bytes show; each refusal by its name; anything else, and no answer, as unreachable.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiImageByUrl } from './images';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);

afterEach(() => vi.unstubAllGlobals());

describe('apiImageByUrl', () => {
  it('asks for the address, and answers a file of the picture named by it', async () => {
    const fetchSpy = vi.fn(
      async () =>
        new Response(PNG, {
          headers: { 'content-type': 'image/png', 'X-Image-Original-Name': 'b%C3%A9%20cat.png' },
        }),
    );
    vi.stubGlobal('fetch', fetchSpy);
    const got = await apiImageByUrl('owner-1', 'https://pics.example/b%C3%A9 cat.png?x=1');
    expect(got.ok).toBe(true);
    if (got.ok) {
      expect(got.file.name).toBe('bé cat.png');
      expect(got.file.type).toBe('image/png');
      expect(new Uint8Array(await got.file.arrayBuffer())).toEqual(PNG);
    }
    const asked = new URL(String((fetchSpy.mock.calls[0] as unknown[])[0]), 'https://docs.nu');
    expect(asked.pathname).toMatch(/\/images\/by-url$/);
    expect(asked.searchParams.get('url')).toBe('https://pics.example/b%C3%A9 cat.png?x=1');
  });

  it('names a picture with no name, or one that does not decode', async () => {
    vi.stubGlobal(
      'fetch',
      async () => new Response(PNG, { headers: { 'content-type': 'image/png' } }),
    );
    const plain = await apiImageByUrl('owner-1', 'https://pics.example/');
    expect(plain.ok && plain.file.name).toBe('image');
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(PNG, {
          headers: { 'content-type': 'image/png', 'X-Image-Original-Name': '100%' },
        }),
    );
    const raw = await apiImageByUrl('owner-1', 'https://pics.example/100%');
    expect(raw.ok && raw.file.name).toBe('100%');
  });

  it.each(['url_refused', 'host_refused', 'not_an_image', 'rate_limited', 'timeout'])(
    'answers the refusal %s',
    async (error) => {
      vi.stubGlobal('fetch', async () => Response.json({ error }, { status: 422 }));
      expect(await apiImageByUrl('owner-1', 'https://pics.example/a.png')).toEqual({
        ok: false,
        reason: error,
      });
    },
  );

  it('answers unreachable for an unknown refusal, a body that is not one, and no answer', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ error: 'teapot' }, { status: 418 }));
    expect(await apiImageByUrl('o', 'https://p.example/a.png')).toEqual({
      ok: false,
      reason: 'unreachable',
    });
    vi.stubGlobal('fetch', async () => new Response('<html>', { status: 502 }));
    expect((await apiImageByUrl('o', 'https://p.example/a.png')).ok).toBe(false);
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('offline');
    });
    expect(await apiImageByUrl('o', 'https://p.example/a.png')).toEqual({
      ok: false,
      reason: 'unreachable',
    });
  });
});
