import { describe, expect, it } from 'vitest';
import type { VerbContext } from '@livedoc/agent-verbs';
import { TEXT_DOCUMENT_FILE_BYTES_MAX } from '@livedoc/agent-verbs';
import { ApiError, createApiClient } from '@livedoc/api-client';
import { tabEtag } from '@livedoc/api-schema';
import { writeZip } from '@livedoc/office-packages';
import { parseLinkFile } from '../link-file';
import { nativeAdapterOf, NATIVE_ADAPTERS } from './registry';
import { TEXT_DOCUMENT_ADAPTER } from './text-document-adapter';

// docs/specs/027-repositories/native-files.md "A text document's form"; agents-and-sync.md "Repository sync": an
// ODF text document is its `.fodt` (or `.odt` as packages), an OOXML one its `.docx`, read at the live revision the
// file answers.

const linkOf = (form?: string) =>
  parseLinkFile(
    `[covers]\nfolder = "f"\n[mirror]\nlevel = "files"\n${form ? `[text-documents]\nform = "${form}"\n` : ''}`,
    '/repo/livedoc.toml',
  );
const flat = linkOf();
const packaged = linkOf('package');
const ref = { documentId: 'd/1', tabId: 't 1' };

function contextOf(answer: (request: Request) => Response | Promise<Response>): {
  ctx: VerbContext;
  asked: string[];
} {
  const asked: string[] = [];
  const api = createApiClient({
    baseUrl: 'https://docs.nu/api',
    fetch: async (request) => {
      asked.push(new URL(request.url).pathname + new URL(request.url).search);
      return answer(request);
    },
    headers: () => ({}),
  });
  const ctx = { api, log: () => {} } as unknown as VerbContext;
  return { ctx, asked };
}

const ODF_TEXT = 'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"';
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const utf8 = (text: string) => new TextEncoder().encode(text);

describe('the text document adapter', () => {
  it('reads a file’s text by paragraph, for how alike two files are', async () => {
    const body = `\n<text:h>Plan</text:h>\n<text:p>One <text:span>two</text:span></text:p><text:p/>`;
    const fodt = `<office:document xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" ${ODF_TEXT}>${body}</office:document>`;
    expect(await TEXT_DOCUMENT_ADAPTER.textOf(utf8(fodt), '.fodt')).toEqual([
      'Plan',
      'One two',
      '',
    ]);
    const odt = writeZip([{ name: 'content.xml', data: utf8(fodt) }]);
    expect(await TEXT_DOCUMENT_ADAPTER.textOf(odt, '.odt')).toEqual(['Plan', 'One two', '']);
    const document = `<w:document ${W}><w:body><w:p><w:r><w:t>Hello</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Cell</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>`;
    const docx = writeZip([{ name: 'word/document.xml', data: utf8(document) }]);
    expect(await TEXT_DOCUMENT_ADAPTER.textOf(docx, '.docx')).toEqual(['Hello', 'Cell']);
  });

  it('reads no text from a file that does not read', async () => {
    expect(await TEXT_DOCUMENT_ADAPTER.textOf(utf8('<not xml'), '.fodt')).toBeNull();
    expect(await TEXT_DOCUMENT_ADAPTER.textOf(utf8('not a zip'), '.odt')).toBeNull();
    expect(await TEXT_DOCUMENT_ADAPTER.textOf(writeZip([]), '.docx')).toBeNull();
    const bodiless = writeZip([{ name: 'word/styles.xml', data: utf8('<w:styles/>') }]);
    expect(await TEXT_DOCUMENT_ADAPTER.textOf(bodiless, '.docx')).toBeNull();
    const broken = writeZip([{ name: 'content.xml', data: utf8('<x') }]);
    expect(await TEXT_DOCUMENT_ADAPTER.textOf(broken, '.odt')).toBeNull();
  });

  it('is the registry’s adapter for text document tabs, and only theirs', () => {
    expect(nativeAdapterOf('text-document')).toBe(TEXT_DOCUMENT_ADAPTER);
    expect(nativeAdapterOf('diagram')).toBeNull();
    expect(NATIVE_ADAPTERS).toContain(TEXT_DOCUMENT_ADAPTER);
    expect(TEXT_DOCUMENT_ADAPTER.extensions).toEqual(['.fodt', '.odt', '.docx']);
  });

  it('reads the extension from a recorded path under the link’s form', () => {
    const of = TEXT_DOCUMENT_ADAPTER.extensionFromPath;
    expect(of('a/Plan.fodt', flat)).toBe('.fodt');
    expect(of('a/Plan.fodt', packaged)).toBe('.odt');
    expect(of('a/Plan.ODT', flat)).toBe('.fodt');
    expect(of('a/Plan.docx', packaged)).toBe('.docx');
    expect(of('a/Plan.md', flat)).toBeNull();
  });

  it('asks the tab’s format for its extension', async () => {
    for (const [format, link, extension] of [
      ['ooxml', flat, '.docx'],
      ['odf', flat, '.fodt'],
      ['odf', packaged, '.odt'],
      [undefined, flat, '.fodt'],
    ] as const) {
      const { ctx, asked } = contextOf(() =>
        Response.json({ tab: { id: 't 1', kind: 'text-document', ...(format ? { format } : {}) } }),
      );
      expect(await TEXT_DOCUMENT_ADAPTER.extensionOf(ctx, ref, link)).toBe(extension);
      expect(asked).toEqual(['/api/documents/d%2F1/tabs/t%201']);
    }
  });

  it('reads the file’s bytes and the revision its ETag names', async () => {
    const bytes = new TextEncoder().encode('<office:document/>');
    const { ctx, asked } = contextOf(() => new Response(bytes, { headers: { ETag: tabEtag(12) } }));
    const read = await TEXT_DOCUMENT_ADAPTER.read(ctx, ref, '.fodt');
    expect(read).toEqual({ bytes, rev: 12 });
    expect(asked).toEqual(['/api/documents/d%2F1/text-documents/t%201/file?type=fodt']);
  });

  it('throws the api’s refusal as an ApiError, and a file without a revision as one too', async () => {
    const refused = contextOf(() => Response.json({ error: 'document_trashed' }, { status: 410 }));
    await expect(TEXT_DOCUMENT_ADAPTER.read(refused.ctx, ref, '.docx')).rejects.toMatchObject({
      status: 410,
      code: 'document_trashed',
    });
    const bare = contextOf(() => new Response('x'));
    const failure = TEXT_DOCUMENT_ADAPTER.read(bare.ctx, ref, '.odt');
    await expect(failure).rejects.toBeInstanceOf(ApiError);
    await expect(failure).rejects.toMatchObject({ status: 502, code: 'native_no_revision' });
  });
  it('adopts a .fodt of ODF XML and a .odt or .docx package, within the size an agent opens', () => {
    const adopts = (path: string, bytes: Uint8Array | null) =>
      TEXT_DOCUMENT_ADAPTER.adopts({ path, bytes });
    const xml = new TextEncoder().encode(
      '<?xml version="1.0"?>\n<office:document office:version="1.3">',
    );
    const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2]);
    expect(adopts('a/Plan.fodt', xml)).toBe(true);
    expect(adopts('a/Plan.FODT', xml)).toBe(true);
    expect(adopts('Plan.odt', zip)).toBe(true);
    expect(adopts('Plan.docx', zip)).toBe(true);
    expect(adopts('Plan.fodt', zip)).toBe(false);
    expect(adopts('Plan.odt', xml)).toBe(false);
    expect(adopts('Plan.docx', new Uint8Array([0x50, 0x4b]))).toBe(false);
    expect(adopts('Plan.md', xml)).toBe(false);
    expect(adopts('Plan.odt', null)).toBe(false);
    const huge = new Uint8Array(TEXT_DOCUMENT_FILE_BYTES_MAX + 1);
    huge.set(zip);
    expect(adopts('Plan.docx', huge)).toBe(false);
  });

  it('opens an adopted file in its folder as File › Open does, or answers the api’s words', async () => {
    const bodies: Record<string, unknown>[] = [];
    const { ctx } = contextOf(async (request) => {
      bodies.push((await request.json()) as Record<string, unknown>);
      return Response.json({});
    });
    let n = 0;
    const made = await TEXT_DOCUMENT_ADAPTER.adopt(
      { ...ctx, newId: () => `id-${(n += 1)}` },
      {
        fileName: 'Plan.docx',
        name: 'Plan',
        bytes: new Uint8Array([1]),
        placement: { teamId: null, folderId: 'f-1' },
      },
    );
    expect(made).toEqual({ ok: true, documentId: 'id-1', tabId: 'id-2' });
    expect(bodies[0]).toMatchObject({
      id: 'id-1',
      name: 'Plan',
      folderId: 'f-1',
      teamId: null,
      tabs: [{ id: 'id-2', kind: 'text-document', format: 'ooxml' }],
    });
    const refused = contextOf(() => Response.json({ error: 'package_encrypted' }, { status: 400 }));
    expect(
      await TEXT_DOCUMENT_ADAPTER.adopt(
        { ...refused.ctx, newId: () => 'x' },
        {
          fileName: 'a.odt',
          name: 'a',
          bytes: new Uint8Array(),
          placement: { teamId: null, folderId: 'f' },
        },
      ),
    ).toEqual({
      ok: false,
      message: 'This file is protected by a password. Remove the password, then open it again.',
    });
  });

  it('sends a changed file back whole, from its revision, and reads the answers', async () => {
    const bodies: Record<string, unknown>[] = [];
    const sent = contextOf(async (request) => {
      bodies.push((await request.json()) as Record<string, unknown>);
      return Response.json({
        dryRun: false,
        changeset: { id: 'tc_1' },
        results: [],
        file: {
          threadsResolved: 2,
          threadsRemoved: 0,
          repliesRemoved: [{ author: 'Bo', words: 'Old.' }],
          conflicts: [{ paragraph: 1, kind: 'comment' }],
        },
      });
    });
    const input = {
      bytes: new Uint8Array([1, 2]),
      baseRev: 4,
      path: 'docs/Plan.fodt',
      take: false,
      summary: 'From docs/Plan.fodt',
    };
    expect(await TEXT_DOCUMENT_ADAPTER.sendWhole(sent.ctx, ref, input)).toEqual({
      ok: true,
      threadsResolved: 2,
      threadsRemoved: 0,
      repliesRemoved: [{ author: 'Bo', words: 'Old.' }],
      conflicts: [{ at: '¶1', kind: 'comment' }],
    });
    expect(sent.asked).toEqual(['/api/documents/d%2F1/tabs/t%201/changesets']);
    expect(bodies[0]).toEqual({
      file: 'AQI=',
      baseRev: 4,
      path: 'docs/Plan.fodt',
      summary: 'From docs/Plan.fodt',
    });
    await TEXT_DOCUMENT_ADAPTER.sendWhole(sent.ctx, ref, { ...input, baseRev: null, take: true });
    expect(bodies[1]).not.toHaveProperty('baseRev');
    expect(bodies[1]).toHaveProperty('take', true);
    // An api older than kept threads answers no `file`.
    const older = contextOf(() => Response.json({ dryRun: false, changeset: null, results: [] }));
    expect(await TEXT_DOCUMENT_ADAPTER.sendWhole(older.ctx, ref, input)).toEqual({
      ok: true,
      threadsResolved: 0,
      threadsRemoved: 0,
      repliesRemoved: [],
      conflicts: [],
    });

    const stale = contextOf(() => Response.json({ error: 'stale_tab' }, { status: 412 }));
    expect(await TEXT_DOCUMENT_ADAPTER.sendWhole(stale.ctx, ref, input)).toEqual({
      ok: false,
      stale: true,
    });
    const unread = contextOf(() => Response.json({ error: 'package_encrypted' }, { status: 400 }));
    expect(await TEXT_DOCUMENT_ADAPTER.sendWhole(unread.ctx, ref, input)).toEqual({
      ok: false,
      stale: false,
      status: 400,
      message: 'This file is protected by a password. Remove the password, then open it again.',
    });
    for (const status of [401, 503]) {
      const failing = contextOf(() => Response.json({ error: 'x' }, { status }));
      await expect(TEXT_DOCUMENT_ADAPTER.sendWhole(failing.ctx, ref, input)).rejects.toMatchObject({
        status,
      });
    }
    const bare = contextOf(() => new Response('no', { status: 403 }));
    expect(await TEXT_DOCUMENT_ADAPTER.sendWhole(bare.ctx, ref, input)).toMatchObject({
      status: 403,
      message: 'The api refused the file (http_403).',
    });
    const network = contextOf(() => {
      throw new TypeError('fetch failed');
    });
    await expect(TEXT_DOCUMENT_ADAPTER.sendWhole(network.ctx, ref, input)).rejects.toThrow();
  });

  it('merges a changed file by its text, from its base, and reads the answers', async () => {
    const bodies: Record<string, unknown>[] = [];
    const merge = {
      conflicts: [{ paragraph: 2, kind: 'formatting' }],
      unapplied: [{ kind: 'a table', paragraph: 3 }, { kind: 'a comment' }],
      baseless: false,
    };
    const merged = contextOf(async (request) => {
      bodies.push((await request.json()) as Record<string, unknown>);
      return Response.json({ dryRun: false, changeset: null, results: [], text: '', merge });
    });
    const input = {
      bytes: new Uint8Array([1, 2]),
      base: new Uint8Array([3]),
      path: 'docs/Plan.fodt',
      summary: 'From docs/Plan.fodt',
    };
    expect(await TEXT_DOCUMENT_ADAPTER.merge!(merged.ctx, ref, input)).toEqual({
      ok: true,
      conflicts: [{ at: '¶2', kind: 'formatting' }],
      unapplied: [{ kind: 'a table', at: '¶3' }, { kind: 'a comment' }],
      baseless: false,
      threadsResolved: 0,
      repliesRemoved: [],
    });
    expect(bodies[0]).toEqual({
      file: 'AQI=',
      merge: true,
      base: 'Aw==',
      path: 'docs/Plan.fodt',
      summary: 'From docs/Plan.fodt',
    });
    await TEXT_DOCUMENT_ADAPTER.merge!(merged.ctx, ref, { ...input, base: null });
    expect(bodies[1]).not.toHaveProperty('base');
    const resolving = contextOf(() =>
      Response.json({
        changeset: null,
        results: [],
        merge: { ...merge, threadsResolved: 3, repliesRemoved: [{ author: 'Bo', words: 'x' }] },
      }),
    );
    expect(await TEXT_DOCUMENT_ADAPTER.merge!(resolving.ctx, ref, input)).toMatchObject({
      threadsResolved: 3,
      repliesRemoved: [{ author: 'Bo', words: 'x' }],
    });

    const unread = contextOf(() => Response.json({ error: 'package_encrypted' }, { status: 400 }));
    expect(await TEXT_DOCUMENT_ADAPTER.merge!(unread.ctx, ref, input)).toEqual({
      ok: false,
      status: 400,
      message: 'This file is protected by a password. Remove the password, then open it again.',
    });
    const bare = contextOf(() => new Response('no', { status: 403 }));
    expect(await TEXT_DOCUMENT_ADAPTER.merge!(bare.ctx, ref, input)).toMatchObject({
      message: 'The api refused the file (http_403).',
    });
    for (const status of [401, 503]) {
      const failing = contextOf(() => Response.json({ error: 'x' }, { status }));
      await expect(TEXT_DOCUMENT_ADAPTER.merge!(failing.ctx, ref, input)).rejects.toMatchObject({
        status,
      });
    }
    const network = contextOf(() => {
      throw new TypeError('fetch failed');
    });
    await expect(TEXT_DOCUMENT_ADAPTER.merge!(network.ctx, ref, input)).rejects.toThrow();
  });
});
