// docs/specs/035-pdf-documents/signing.md "Changes after a signature": the signed versions a rewrite left behind are
// those whose file the stored file no longer starts with, newest first; one still carried, or unread, is no row.
import { describe, expect, it } from 'vitest';
import type { PdfVersionDto } from '@livedoc/api-schema';
import type { BlobKey } from '@livedoc/document';
import { carriesSigned, earlierSignedRows, signedVersionsElsewhere } from './pdf-earlier-signed';

const key = (c: string) => c.repeat(64) as BlobKey;
const NOW = key('a');
const version = (over: Partial<PdfVersionDto>): PdfVersionDto => ({
  ...{
    id: 'v',
    kind: 'named',
    name: null,
    takenAt: 1_797_811_200_000,
    takenBy: { key: 'k', name: 'Ada', color: null },
  },
  ...{ restoredFrom: null, editors: [], term: 1, blob: key('b'), reason: 'signed', pinned: true },
  ...over,
});

describe('signedVersionsElsewhere', () => {
  it('keeps pinned signed versions on another file, newest first', () => {
    const versions = [
      version({ id: 'old', takenAt: 1 }),
      version({ id: 'new', takenAt: 2 }),
      version({ id: 'here', blob: NOW }),
      version({ id: 'unpinned', pinned: false }),
      version({ id: 'flattened', reason: 'flattened' }),
      version({ id: 'no-file', blob: null }),
    ];
    expect(signedVersionsElsewhere(versions, NOW).map((v) => v.id)).toEqual(['new', 'old']);
  });
});

describe('carriesSigned', () => {
  it('says whether the stored file starts with the signed bytes', () => {
    expect(carriesSigned(Uint8Array.of(1, 2), Uint8Array.of(1, 2, 3))).toBe(true);
    expect(carriesSigned(Uint8Array.of(1, 2), Uint8Array.of(1, 9, 3))).toBe(false);
    expect(carriesSigned(Uint8Array.of(1, 2, 3), Uint8Array.of(1, 2))).toBe(false);
  });
});

describe('earlierSignedRows', () => {
  const files = new Map<string, Uint8Array>([
    [key('b'), Uint8Array.of(1, 2)],
    [key('c'), Uint8Array.of(7, 7)],
  ]);
  const readBlob = async (blob: BlobKey) => {
    const bytes = files.get(blob);
    if (!bytes) throw new Error('gone');
    return bytes;
  };

  it('lists a signed file the stored file no longer carries, titled for its signer, or by its name', async () => {
    const read = await earlierSignedRows({
      versions: [
        version({ id: 'kept', blob: key('b') }),
        version({ id: 'lost', blob: key('c'), takenAt: 3 }),
        version({ id: 'renamed', blob: key('c'), name: 'Lease as signed', takenAt: 2 }),
        version({ id: 'unread', blob: key('d') }),
      ],
      stored: NOW,
      readStored: async () => Uint8Array.of(1, 2, 3),
      readBlob,
      locale: 'en-GB',
    });
    expect(read).toEqual({
      rows: [
        { id: 'lost', title: 'Signed by Ada, 1 January 1970' },
        { id: 'renamed', title: 'Lease as signed' },
      ],
      unread: 1,
    });
  });

  it('reads nothing where no signed version stands elsewhere', async () => {
    const read = await earlierSignedRows({
      versions: [version({ blob: NOW })],
      stored: NOW,
      readStored: async () => {
        throw new Error('not read');
      },
      readBlob,
    });
    expect(read).toEqual({ rows: [], unread: 0 });
  });
});
