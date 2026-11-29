import { describe, expect, it } from 'vitest';
import type { VerbContext } from '@livedoc/agent-verbs';
import { ApiError, createApiClient } from '@livedoc/api-client';
import { tabEtag } from '@livedoc/api-schema';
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

function contextOf(answer: (request: Request) => Response): {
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

describe('the text document adapter', () => {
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
});
