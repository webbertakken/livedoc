// docs/specs/035-pdf-documents/redaction-and-protection.md "Writing it": a protection purges every earlier stored
// file of the tab, the one it replaces included, with its previous versions; a blob another document still names is
// that document's, and stays; the browser's thumbnail of the earlier file goes. Removing protection keeps them.
// docs/specs/006-document/blob-store.md "Holds and retention": Purging.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import { PdfLiveChanges } from '@livedoc/pdf-documents';
import { testFilesBucket, type TestFilesBucket } from '../blob-store/test-files-bucket';
import { browserThumbnailKey } from '../db/snapshot-keys';
import { getTab } from '../db';
import { storedUpdates } from '../live-tabs/live-tab-store';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { testImagesBucket } from '../test-images-bucket';
import { PDF_LIVE_TAB } from './pdf-live-tab';
import { previousStoredFiles } from './pdf-previous';
import { dropPdfBrowserThumbnail, purgeEarlierFiles } from './pdf-purge';
import { inRoom, makePdfDocument, pdfRoom, storeBlob } from './pdf-room-test-kit';

const bytesOf = (text: string) => Uint8Array.from(new TextEncoder().encode(text));
const FIRST = bytesOf('%PDF-1.7\nthe file as it came\n%%EOF\n');
const SECOND = bytesOf('%PDF-1.7\nreduced\n%%EOF\n');
const THIRD = bytesOf('%PDF-1.7\nprotected\n%%EOF\n');

let db: SqliteD1;
let files: TestFilesBucket;
let first: BlobKey;
let second: BlobKey;
let third: BlobKey;
let info: ReturnType<typeof vi.spyOn>;

const editor = inRoom('edit');

async function asking(from: BlobKey, blob: BlobKey, size: number, reason: string) {
  const held = PdfLiveChanges.load(await storedUpdates(db.env, PDF_LIVE_TAB, 't1'));
  return {
    kind: 'pdf-stored',
    tabId: 't1',
    from,
    blob,
    size,
    pages: 1,
    reason,
    at: await PdfLiveChanges.fingerprint(held),
  };
}

const ownerHolds = (key: BlobKey) =>
  db.sql.prepare("SELECT 1 FROM blobs WHERE owner_id = 'ada' AND key = ?").all(key).length > 0;

beforeEach(async () => {
  db = sqliteD1();
  files = testFilesBucket();
  db.env.FILES = files;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  info = vi.spyOn(console, 'info').mockImplementation(() => {});
  first = await storeBlob(db.env, FIRST);
  second = await storeBlob(db.env, SECOND);
  third = await storeBlob(db.env, THIRD);
  expect(await makePdfDocument(db.env, first, FIRST.byteLength)).toBe(201);
  const { tabs } = pdfRoom(db.env);
  // Reduced once: the first file is a previous version.
  expect(
    await tabs.replace(editor, await asking(first, second, SECOND.byteLength, 'reduced')),
  ).toBe(true);
  await db.flush();
});
afterEach(() => vi.restoreAllMocks());

describe('protecting the stored file', () => {
  it('purges every earlier stored file of the tab, its bytes and its holds, at once', async () => {
    const { tabs } = pdfRoom(db.env);
    expect(
      await tabs.replace(editor, await asking(second, third, THIRD.byteLength, 'protected')),
    ).toBe(true);
    expect((await getTab(db.env, 'D', 't1'))?.blob).toBe(third);
    expect(await previousStoredFiles(db.env, 't1')).toEqual([]);
    for (const gone of [first, second]) {
      expect(ownerHolds(gone)).toBe(false);
      expect(files.blob('ada', gone)).toBeUndefined();
    }
    expect(files.blob('ada', third)).toEqual(THIRD);
    await db.flush();
    const holds = db.sql.prepare("SELECT key FROM document_blobs WHERE document_id = 'D'").all();
    expect(holds.map((hold) => (hold as { key: string }).key)).toEqual([third]);
    expect(info).toHaveBeenCalledWith(expect.stringMatching(/^\[pdf\] purged files=2 versions=2 /));
  });

  it('keeps a blob another document of the owner still names, as that document’s', async () => {
    expect(await makePdfDocument(db.env, first, FIRST.byteLength, 'E')).toBe(201);
    // What E's room pushes of the tab that names the file.
    db.sql
      .prepare(
        "INSERT INTO document_blobs (document_id, tab_id, key, until) VALUES ('E', 'E-t1', ?, NULL)",
      )
      .run(first);
    const { tabs } = pdfRoom(db.env);
    expect(
      await tabs.replace(editor, await asking(second, third, THIRD.byteLength, 'protected')),
    ).toBe(true);
    expect(ownerHolds(first)).toBe(true);
    expect(files.blob('ada', first)).toEqual(FIRST);
    expect(ownerHolds(second)).toBe(false);
    expect(info).toHaveBeenCalledWith(expect.stringMatching(/^\[pdf\] purged files=1 versions=2 /));
  });

  it('drops the browser’s thumbnail of the earlier file, so a list shows the lock', async () => {
    const images = testImagesBucket();
    db.env.IMAGES = images;
    await images.put(browserThumbnailKey('D'), new Uint8Array([1]), {
      customMetadata: { tab: 't1' },
    });
    const { tabs } = pdfRoom(db.env);
    expect(
      await tabs.replace(editor, await asking(second, third, THIRD.byteLength, 'protected')),
    ).toBe(true);
    expect(await images.head(browserThumbnailKey('D'))).toBeNull();
  });

  it('keeps a picture of another tab, and minds no picture at all', async () => {
    const images = testImagesBucket();
    db.env.IMAGES = images;
    await dropPdfBrowserThumbnail(images, 'D', 't1');
    await images.put(browserThumbnailKey('D'), new Uint8Array([1]), {
      customMetadata: { tab: 't2' },
    });
    await dropPdfBrowserThumbnail(images, 'D', 't1');
    expect(await images.head(browserThumbnailKey('D'))).not.toBeNull();
  });
});

// redaction-and-protection.md "What applying removes": removing hidden information, and redacting in place, purge as
// a protection does.
describe.each(['hidden-removed', 'redacted'])('a replacement for %s', (reason) => {
  it('purges every earlier stored file of the tab, an Editor’s alone', async () => {
    const { tabs } = pdfRoom(db.env);
    expect(
      await tabs.replace(
        inRoom('participate'),
        await asking(second, third, THIRD.byteLength, reason),
      ),
    ).toBe(false);
    expect(await tabs.replace(editor, await asking(second, third, THIRD.byteLength, reason))).toBe(
      true,
    );
    expect(await previousStoredFiles(db.env, 't1')).toEqual([]);
    expect(ownerHolds(first)).toBe(false);
    expect(ownerHolds(second)).toBe(false);
  });
});

describe('a purge that fails', () => {
  it('logs its failure, and the replacement stands', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failing = {
      ...db.env,
      DB: { prepare: () => ({ bind: () => ({ all: () => Promise.reject(new Error('down')) }) }) },
    } as unknown as typeof db.env;
    await purgeEarlierFiles(failing, files, { documentId: 'D', tabId: 't1' }, [first], 1);
    expect(error).toHaveBeenCalledWith('[pdf] purge-failed document=D tab=t1', expect.any(Error));
    expect(files.blob('ada', first)).toEqual(FIRST);
  });
});

describe('removing protection', () => {
  it('keeps the file it replaces as a previous version, as any replacement does', async () => {
    const { tabs } = pdfRoom(db.env);
    expect(
      await tabs.replace(editor, await asking(second, third, THIRD.byteLength, 'unprotected')),
    ).toBe(true);
    expect((await previousStoredFiles(db.env, 't1')).map((p) => p.blob)).toEqual([second, first]);
    expect(ownerHolds(second)).toBe(true);
  });

  it('is an Editor’s, as setting it is', async () => {
    const { tabs } = pdfRoom(db.env);
    for (const reason of ['protected', 'unprotected'])
      expect(
        await tabs.replace(
          inRoom('participate'),
          await asking(second, third, THIRD.byteLength, reason),
        ),
      ).toBe(false);
  });
});
