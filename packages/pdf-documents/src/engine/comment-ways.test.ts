// files-print-and-sync.md "PDF without comments", document-tools.md "Flattening": every way a file keeps a comment, gone
// from every byte of what leaves without it, wherever the file named it.
import { beforeAll, describe, expect, it } from 'vitest';
import { HIDDEN_KINDS, HiddenInformation } from '../hidden-information';
import { COMMENT_WAYS } from '../testing/comment-ways';
import { pageTextsOf, readerWasm } from '../testing/fixtures';
import { allSaid, HIDDEN_WORD, SHOWN_WORDS } from '../testing/hidden-ways';
import { flatten } from './flatten';
import { startReader, type Pdfium } from './reader';
import { removeHidden } from './remove-hidden';
import { withoutComments } from './without-comments';

let pdfium: Pdfium;

beforeAll(async () => {
  pdfium = await startReader(readerWasm());
});

const bytesOf = (made: { readonly bytes: Uint8Array } | string | null): Uint8Array => {
  if (made === null || typeof made === 'string') throw new Error(`nothing was made: ${made}`);
  return made.bytes;
};

const removed = (marks: 'remove' | 'flatten') => async (pdf: Uint8Array) =>
  HiddenInformation.file(
    await removeHidden(pdfium, pdf, { kinds: new Set(HIDDEN_KINDS), marks, keepTitle: true }, null),
  ) ?? null;

const WAYS_OUT = {
  'PDF without comments': (pdf: Uint8Array) => withoutComments(pdf, null),
  'PDF, flattened': (pdf: Uint8Array) => flatten(pdf, 'both', null),
  'Remove hidden information, marks removed': removed('remove'),
  'Remove hidden information, marks flattened': removed('flatten'),
};

describe.each(Object.entries(WAYS_OUT))('%s', (_, wayOut) => {
  it.each(Object.entries(COMMENT_WAYS))('holds no word of %s', async (_, pdf) => {
    expect(allSaid(pdf)).toContain(HIDDEN_WORD);

    const written = bytesOf(await wayOut(pdf));

    expect(allSaid(written)).not.toContain(HIDDEN_WORD);
    expect((await pageTextsOf(written))[0]).toContain(SHOWN_WORDS);
  });
});
