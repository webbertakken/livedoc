// The wider corpus rid of what it hides (docs/specs/035-pdf-documents/redaction-and-protection.md "What shows"): every
// file that opens is searched and written without it, and its first page is then drawn the same by the second renderer,
// PDF.js, which shares nothing with the reader that judged it. Run by
// `pnpm --filter @livedoc/pdf-documents validate:files`, in CI's Office files job.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { startReader, type Pdfium } from '../engine/reader';
import { findHidden, removeHidden } from '../engine/remove-hidden';
import { HiddenInformation, type HiddenKind } from '../hidden-information';
import { readerWasm } from '../testing/fixtures';
import { fetchPdfCorpus, fetchedBytes, fetchedFiles, fetchedPath } from './fetched-corpus';
import { RENDER_TOLERANCE_PERCENT, differingShare, drawnByPdfjs } from './second-renderer';

const UNSEEN: ReadonlySet<HiddenKind> = new Set<HiddenKind>([
  ...(['hiddenLayers', 'hiddenText', 'croppedContent'] as const),
  ...(['earlierSaves', 'privateData', 'otherData'] as const),
]);
/** A longer file says no more of its kind, and takes minutes. */
const MOST_PAGES = 60;
const WIDTH = 600;
const HEIGHT = 800;

let pdfium: Pdfium;
let folder: string;

beforeAll(async () => {
  fetchPdfCorpus();
  pdfium = await startReader(readerWasm());
  folder = mkdtempSync(join(tmpdir(), 'livedoc-hidden-'));
});

describe('a file of the wider corpus rid of what it hides', () => {
  const files = fetchedFiles().filter(({ pages }) => pages !== undefined && pages <= MOST_PAGES);

  it.each(files)('is drawn as it was by the second renderer: $file', async (file) => {
    const password = file.password ?? null;
    const stored = fetchedBytes(file);

    const removed = await removeHidden(
      pdfium,
      stored,
      { kinds: UNSEEN, marks: 'remove', keepTitle: true },
      password,
    );

    const written = HiddenInformation.file(removed);
    if (!written) {
      // Nothing is handed over of a file that could not be rid of it: it is unreadable, or says pages are not read.
      const found = await findHidden(pdfium, stored, password);
      expect(found === null || found.unread.count > 0).toBe(true);
      return;
    }
    const after = join(folder, 'after.pdf');
    writeFileSync(after, written.bytes);
    const size = { width: WIDTH, height: HEIGHT };
    const one = drawnByPdfjs(fetchedPath(file), size, file.password);
    const other = drawnByPdfjs(after, size, file.password);
    if (typeof one === 'string') return;
    if (typeof other === 'string') throw new Error(`no longer drawn: ${other}`);
    expect(differingShare(one, other)).toBeLessThan(RENDER_TOLERANCE_PERCENT);
  });
});
