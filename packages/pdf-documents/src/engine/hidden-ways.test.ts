// redaction-and-protection.md "What each row reads and removes", "Nothing left behind": every way a file hides
// something, found by its row and gone from every byte once removed; and what is shown, which stays as it was.
import { PDF } from '@libpdf/core';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  HIDDEN_KINDS,
  HiddenInformation,
  type HiddenKind,
  type HiddenRemoval,
} from '../hidden-information';
import { pageTextsOf, readerWasm } from '../testing/fixtures';
import {
  allSaid,
  HIDDEN_WAYS,
  HIDDEN_WORD,
  hidingPage,
  SHOWN_WORDS,
  strayBytes,
} from '../testing/hidden-ways';
import { startReader, type Pdfium } from './reader';
import { withReaderFile } from './reader-file';
import { findHidden, removeHidden } from './remove-hidden';
import { areAlike } from './shown-by-drawing';

let pdfium: Pdfium;

beforeAll(async () => {
  pdfium = await startReader(readerWasm());
});

const removal = (kinds: Iterable<HiddenKind>): HiddenRemoval => ({
  kinds: new Set(kinds),
  marks: 'remove',
  keepTitle: true,
});

async function removed(pdf: Uint8Array, kinds: Iterable<HiddenKind> = HIDDEN_KINDS) {
  const file = HiddenInformation.file(await removeHidden(pdfium, pdf, removal(kinds), null));
  if (!file) throw new Error('nothing was removed');
  return file.bytes;
}

const looksTheSame = (one: Uint8Array, other: Uint8Array): boolean | null =>
  withReaderFile(pdfium, one, null, (before) =>
    withReaderFile(pdfium, other, null, (after) =>
      before.withPage(0, (page) =>
        after.withPage(0, (same) => areAlike(before, page, after, same)),
      ),
    ),
  );

describe('hidden information', () => {
  it.each(Object.entries(HIDDEN_WAYS))('finds and removes %s', async (_, [row, pdf]) => {
    expect(allSaid(pdf)).toContain(HIDDEN_WORD);

    const found = await findHidden(pdfium, pdf, null);
    const written = await removed(pdf);

    if (row) expect(found![row].count).toBeGreaterThan(0);
    expect(allSaid(written)).not.toContain(HIDDEN_WORD);
    expect(strayBytes(written)).toBe('');
    expect((await pageTextsOf(written))[0]).toContain(SHOWN_WORDS);
    expect(looksTheSame(pdf, written)).toBe(true);
    const after = await findHidden(pdfium, written, null);
    expect(
      HIDDEN_KINDS.filter((kind) => after![kind].count > (kind === 'metadata' ? 1 : 0)),
    ).toEqual([]);
  });

  it('writes a file whole though nothing is ticked', async () => {
    const pdf = HIDDEN_WAYS['an object nothing reaches'][1];

    const written = await removed(pdf, []);

    expect(allSaid(written)).not.toContain(HIDDEN_WORD);
    expect(strayBytes(written)).toBe('');
  });

  it('keeps what is not ticked', async () => {
    const pdf = HIDDEN_WAYS['an entry nobody knows'][1];

    expect(allSaid(await removed(pdf, ['metadata']))).toContain(HIDDEN_WORD);
  });
});

const SHOWN_LINE = 'BT /F1 12 Tf 20 250 Td (Kept words) Tj ET\n';
const LINE = 'BT /F1 12 Tf 20 110 Td (Pay the sum now) Tj ( and then) Tj ET\n';

/** Lines of which some is not seen, each written in its own way: what is left of one must stand where it stood. */
const LINES = {
  'words one after another': '(Pay ) Tj 3 Tr (SECRETWORD) Tj 0 Tr ( now) Tj (, then) Tj',
  'words moved apart':
    '[(Pay ) -500] TJ 3 Tr [-900 (SECRET) 40 (WORD)] TJ [-300] TJ 0 Tr [-200 (now)] TJ',
  'several hidden in a row': '(Pay) Tj 3 Tr (SECRET) Tj [120] TJ (WORD) Tj 0 Tr (now) Tj',
  'words spaced and squeezed':
    '3 Tc 5 Tw 60 Tz (Pay the) Tj 3 Tr (SECRETWORD a) Tj 0 Tr (now or) Tj',
  'words of two sizes': '(Pay) Tj 3 Tr [250 (SECRETWORD)] TJ 0 Tr /F1 20 Tf (now) Tj',
  'a line turned': '.8 .6 -.6 .8 60 60 Tm (Pay) Tj 3 Tr (SECRETWORD) Tj 0 Tr (now) Tj',
  'a line of its own': "14 TL (Pay) Tj 3 Tr (SECRETWORD) ' (SECRETWORD) Tj 0 Tr (now) Tj (then) '",
  'a line that sets its spacing':
    '14 TL (Pay it) Tj 3 Tr 2 1 (SECRETWORD) " 0 Tr (now or) Tj (then or) \'',
  'a line read otherwise':
    '/Span << /ActualText (SECRETWORD) >> BDC 3 Tr (SECRETWORD) Tj 0 Tr EMC (now) Tj',
} as const;

describe('a line some of which is hidden', () => {
  it.each(Object.entries(LINES))('keeps the rest where it stood: %s', async (_, line) => {
    const pdf = hidingPage(`${SHOWN_LINE}BT /F1 12 Tf 20 110 Td ${line} ET\n`);

    const written = await removed(pdf);

    expect(allSaid(written)).not.toMatch(/SECRET|WORD/);
    expect(looksTheSame(pdf, written)).toBe(true);
  });

  it('goes on clipping by a path that is painted off the page', async () => {
    const pdf = hidingPage('0 0 10 10 re m 400 400 9 9 re W f 0 0 300 300 re f\n');

    expect(looksTheSame(pdf, await removed(pdf))).toBe(true);
  });

  it('is not taken where what follows is clipped to it: the page would show what it hides', async () => {
    const clipping =
      'q BT /F1 48 Tf 7 Tr 400 400 Td (Secret) Tj ET 1 0 0 rg 100 100 80 80 re f Q\n';
    const pdf = hidingPage(`${SHOWN_LINE}${clipping}`);
    const logged: string[] = [];

    const written = await removeHidden(pdfium, pdf, removal(['hiddenText']), null, {
      log: (line) => logged.push(line),
    });

    expect(written).toBeNull();
    expect(logged).toContain('[pdf] hidden-unlike glyphs=false');
  });
});

describe('a page of many hidden texts', () => {
  const at = (x: number, y: number, words: string) =>
    `BT /F1 12 Tf ${x} ${y} Td (${words}) Tj ET\n`;

  it('finds each, small and large, one over another', async () => {
    const hidden = Array.from({ length: 12 }, (_, line) => at(20, 20 + line * 6, HIDDEN_WORD));
    const small = `BT /F1 2 Tf 200 200 Td (${HIDDEN_WORD}) Tj ET\n`;
    const pdf = hidingPage(`${at(20, 250, 'Shown')}1 g ${hidden.join('')}${small}`);

    const found = await findHidden(pdfium, pdf, null);
    const written = await removed(pdf);

    expect(found!.hiddenText.count).toBe(13);
    expect(allSaid(written)).not.toContain(HIDDEN_WORD);
    expect(looksTheSame(pdf, written)).toBe(true);
  });

  it('leaves one of many texts drawn one over another', async () => {
    const pdf = hidingPage(Array.from({ length: 12 }, () => at(20, 100, 'Shown')).join(''));

    const written = await removed(pdf);

    expect((await pageTextsOf(written))[0]).toContain('Shown');
    expect(looksTheSame(pdf, written)).toBe(true);
  });
});

describe('what is shown', () => {
  it('leaves the words around those a shape covers where they stood', async () => {
    const pdf = HIDDEN_WAYS['words of a line under a filled shape'][1];

    const [text] = await pageTextsOf(await removed(pdf));

    expect(text).toContain('Pay');
    expect(text).toContain('now and then');
  });

  it('lists a text every letter of which shows in part, and leaves it', async () => {
    const pdf = hidingPage(`${LINE}0 g 10 100 200 12 re f\n`);

    const found = await findHidden(pdfium, pdf, null);
    const [text] = await pageTextsOf(await removed(pdf));

    expect(found!.hiddenText.count).toBe(0);
    expect(found!.overlapping).toEqual({ count: 2, pages: [0] });
    expect(text).toContain('Pay the sum now');
  });

  it('does not take a text under a picture that is seen through', async () => {
    const pdf = hidingPage(`${LINE}q 200 0 0 60 10 90 cm /I1 Do Q\n`, {
      resources: '/XObject << /I1 6 0 R >>',
      more: [
        '<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /SMask 7 0 R /Length 1 >>\nstream\nx\nendstream',
        '<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length 1 >>\nstream\n@\nendstream',
      ],
    });

    const found = await findHidden(pdfium, pdf, null);

    expect(found!.hiddenText.count).toBe(0);
    expect((await pageTextsOf(await removed(pdf)))[0]).toContain('Pay the sum now');
  });

  it('does not take white text on a dark shape', async () => {
    const pdf = hidingPage(`0 g 10 90 200 60 re f 1 g ${LINE}`);

    const found = await findHidden(pdfium, pdf, null);

    expect(found!.hiddenText.count).toBe(0);
  });

  it('leaves one of two texts that hide each other', async () => {
    const pdf = hidingPage(LINE + LINE);

    const [text] = await pageTextsOf(await removed(pdf));

    expect(text).toContain('Pay the sum now');
  });

  it('leaves a text of a form hidden in one place and shown in another', async () => {
    const pdf = hidingPage('/X1 Do 0 g 10 90 200 60 re f q 1 0 0 1 0 -80 cm /X1 Do Q\n', {
      resources: '/XObject << /X1 6 0 R >>',
      more: [
        `<< /Type /XObject /Subtype /Form /BBox [0 0 300 300] /Resources << /Font << /F1 5 0 R >> >> /Length ${LINE.length} >>\nstream\n${LINE}\nendstream`,
      ],
    });

    const found = await findHidden(pdfium, pdf, null);

    expect(found!.hiddenText.count).toBe(0);
    expect(looksTheSame(pdf, await removed(pdf))).toBe(true);
  });
});

describe('what cannot be taken away', () => {
  const read = (words: string) =>
    hidingPage(`1 g ${LINE}`, {
      more: [
        '<< /Type /StructTreeRoot /K [7 0 R] >>',
        `<< /Type /StructElem /S /P /P 6 0 R /Pg 3 0 R /ActualText (${words}) >>`,
      ],
      catalogue: '/StructTreeRoot 6 0 R',
    });

  it('names words for screen readers that repeat hidden ones, and keeps them', async () => {
    const pdf = read('Pay the sum now');

    const found = await findHidden(pdfium, pdf, null);

    expect(found!.accessibility.count).toBe(1);
    expect(allSaid(await removed(pdf))).toContain('Pay the sum now');
  });

  it('names none that say something else', async () => {
    expect((await findHidden(pdfium, read('A heading'), null))!.accessibility.count).toBe(0);
  });

  it('names a page whose content it cannot read', async () => {
    const pdf = hidingPage(LINE, { page: '/Contents 6 0 R' });
    const broken = hidingPage('q /X1 Do Q\n', {
      resources: '/XObject << /X1 6 0 R >>',
      more: [
        '<< /Type /XObject /Subtype /Form /BBox [0 0 300 300] /Filter /NoSuchDecode /Length 4 >>\nstream\nnone\nendstream',
      ],
    });

    expect((await findHidden(pdfium, pdf, null))!.unread.count).toBe(0);
    expect((await findHidden(pdfium, broken, null))!.unread).toEqual({ count: 1, pages: [0] });
  });
});

describe('a file written whole', () => {
  it('opens in the writer and holds its pages', async () => {
    const written = await removed(HIDDEN_WAYS['bytes after the end'][1]);

    expect((await PDF.load(written)).getPageCount()).toBe(1);
  });
});
