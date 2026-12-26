// redaction-and-protection.md "Nothing is left behind", "What shows": files other software made, of every kind the
// corpus holds, rid of what they hide: each opens after, with its pages, and looks as it did.
import { beforeAll, describe, expect, it } from 'vitest';
import { HiddenInformation, type HiddenKind } from '../hidden-information';
import { corpusBytes, corpusFiles } from '../testing/corpus';
import { readerWasm } from '../testing/fixtures';
import { strayBytes } from '../testing/hidden-ways';
import { startReader, type Pdfium } from './reader';
import { withReaderFile } from './reader-file';
import { findHidden, removeHidden } from './remove-hidden';
import { areAlike } from './shown-by-drawing';

/** Every row but those a reader sees go: marks, links, fields' values and pinned files. */
const UNSEEN: ReadonlySet<HiddenKind> = new Set<HiddenKind>([
  ...(['metadata', 'hiddenLayers', 'hiddenText', 'croppedContent'] as const),
  ...(['earlierSaves', 'privateData', 'otherData'] as const),
]);

let pdfium: Pdfium;

beforeAll(async () => {
  pdfium = await startReader(readerWasm());
});

describe('a file of the corpus rid of what it hides', () => {
  const files = corpusFiles().filter(({ pages, unwritable }) => pages !== undefined && !unwritable);

  it.each(files)('opens and looks as it did: $file', async (file) => {
    const stored = corpusBytes(file);
    const password = file.password ?? null;

    const removed = await removeHidden(
      pdfium,
      stored,
      { kinds: UNSEEN, marks: 'remove', keepTitle: true },
      password,
    );

    const written = HiddenInformation.file(removed);
    // One the writer cannot read is not handed over, and never said to hide nothing.
    if (!written) {
      expect(await findHidden(pdfium, stored, password)).toBeNull();
      return;
    }
    if (!password) expect(strayBytes(written.bytes)).toBe('');
    const alike = withReaderFile(pdfium, stored, password, (before) =>
      withReaderFile(pdfium, written.bytes, password, (after) => {
        if (after.count !== before.count) return false;
        return Array.from({ length: before.count }, (_, at) => at).every(
          (at) =>
            before.withPage(at, (page) =>
              after.withPage(at, (same) => areAlike(before, page, after, same)),
            ) !== false,
        );
      }),
    );
    expect(alike).toBe(true);
  });
});
