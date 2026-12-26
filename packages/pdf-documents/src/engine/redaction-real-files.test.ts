// redaction-and-protection.md "What applying does to the content", over files other programs made (corpus/README.md
// `made/`): a chart LibreOffice exported, and a page Chrome printed with a background picture that repeats, a gradient,
// a shadow and a mask. Under a redaction with no fill one plain colour is left, that of the ground, and all beside it is drawn as it was.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PDF, PdfArray, PdfDict, PdfName, PdfNumber } from '@libpdf/core';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Box } from '../mark';
import { readerWasm } from '../testing/fixtures';
import { applyRedactions } from './apply-redactions';
import { drawPage } from './draw-page';
import { startReader } from './reader';
import { ReaderFile, type Pdfium } from './reader-file';
import { arrayOf } from './scale-annotations';

let pdfium: Pdfium;

beforeAll(async () => {
  pdfium = await startReader(readerWasm());
});

const made = (name: string): Uint8Array =>
  new Uint8Array(
    readFileSync(fileURLToPath(new URL(`../../corpus/made/${name}`, import.meta.url))),
  );

/** `stored` with its first page turned, and a redaction of no fill over each box of it. */
async function marked(stored: Uint8Array, boxes: readonly Box[], turn = 0): Promise<Uint8Array> {
  const pdf = await PDF.load(stored.slice());
  const { dict } = pdf.getPages()[0]!;
  dict.set('Rotate', PdfNumber.of(turn));
  const marks = boxes.map((box) =>
    pdf.register(
      PdfDict.of({
        Type: PdfName.of('Annot'),
        Subtype: PdfName.of('Redact'),
        Rect: arrayOf(box),
      }),
    ),
  );
  dict.set('Annots', new PdfArray(marks));
  return pdf.save();
}

/** The first page at one pixel a point. */
function drawn(bytes: Uint8Array) {
  const file = new ReaderFile(pdfium);
  file.drawIntent = null;
  try {
    if (!file.load(bytes, '')) throw new Error('not opened');
    file.count = pdfium.FPDF_GetPageCount(file.doc);
    const page = drawPage(file, 0, 1);
    if (!page) throw new Error('not drawn');
    return page;
  } finally {
    file.close();
  }
}

/** A pixel this near a box's edge may lie on either side of it. */
const EDGE = 2;
/** How far a channel may lie from what it was: a curve's edge, followed in straight runs. */
const APART = 48;

type Page = ReturnType<typeof drawn>;

const colourAt = ({ rgba, width }: Page, x: number, row: number): readonly number[] => [
  ...rgba.subarray((row * width + x) * 4, (row * width + x) * 4 + 3),
];

/** Whether a colour lies between those a page has at a place and next to it: an edge may be smoothed otherwise. */
function isBetween(page: Page, x: number, row: number, colour: readonly number[]): boolean {
  const near = [-1, 0, 1].flatMap((down) =>
    [-1, 0, 1]
      .filter((along) => x + along >= 0 && x + along < page.width)
      .filter(() => row + down >= 0 && row + down < page.height)
      .map((along) => colourAt(page, x + along, row + down)),
  );
  return colour.every((channel, at) => {
    const channels = near.map((each) => each[at]!);
    return channel >= Math.min(...channels) - APART && channel <= Math.max(...channels) + APART;
  });
}

/** How many colours lie under the boxes, and how many pixels beside them are not as they were. */
function compared(before: Uint8Array, after: Uint8Array, boxes: readonly Box[]) {
  const [was, is] = [drawn(before), drawn(after)];
  expect([is.width, is.height]).toEqual([was.width, was.height]);
  const under = boxes.map(() => new Set<string>());
  let beside = 0;
  for (let row = 0; row < is.height; row += 1)
    for (let x = 0; x < is.width; x += 1) {
      const y = is.height - 1 - row;
      const over = (by: number) =>
        boxes.findIndex(
          ([left, bottom, right, top]) =>
            x >= left - by && x + 1 <= right + by && y >= bottom - by && y + 1 <= top + by,
        );
      const at = (row * is.width + x) * 4;
      const box = over(-EDGE);
      if (box >= 0) under[box]!.add(colourAt(is, x, row).join(' '));
      else if (
        over(EDGE) < 0 &&
        [0, 1, 2].some(
          (channel) => Math.abs(is.rgba[at + channel]! - was.rgba[at + channel]!) > APART,
        ) &&
        !isBetween(was, x, row, colourAt(is, x, row))
      )
        beside += 1;
    }
  return { under: under.map((colours) => colours.size), beside };
}

describe('redactions over files other programs made', () => {
  it.each<[string, string, Box[]]>([
    ['a chart’s line and grid', 'libreoffice-chart.pdf', [[150, 442, 330, 592]]],
    [
      'a heading and the numbers of a chart',
      'libreoffice-chart.pdf',
      [
        [55, 748, 140, 768],
        [160, 684, 190, 740],
      ],
    ],
    ['a page’s background, a gradient and a shadow', 'chrome-page.pdf', [[20, 675, 300, 770]]],
    [
      'repeated pictures, a mask and its words',
      'chrome-page.pdf',
      [
        [80, 400, 300, 560],
        [320, 60, 500, 200],
      ],
    ],
  ])(
    'leaves a plain ground of %s under them, and all beside them as it was',
    async (_, name, boxes) => {
      const stored = made(name);
      const before = compared(stored, stored, boxes);
      const applied = await applyRedactions(pdfium, await marked(stored, boxes), null);
      if (!applied.ok) throw new Error(applied.why);

      for (const colours of before.under) expect(colours).toBeGreaterThan(3);
      expect(compared(stored, applied.bytes, boxes)).toEqual({
        under: boxes.map(() => 1),
        beside: 0,
      });
    },
  );

  it('leaves a repeating background as it was where the page is redacted a second time', async () => {
    const [first, second]: [Box, Box] = [
      [60, 690, 260, 770],
      [80, 400, 300, 560],
    ];
    const once = await applyRedactions(
      pdfium,
      await marked(made('chrome-page.pdf'), [first]),
      null,
    );
    if (!once.ok) throw new Error(once.why);
    const twice = await applyRedactions(pdfium, await marked(once.bytes, [second]), null);
    if (!twice.ok) throw new Error(twice.why);

    expect(compared(once.bytes, twice.bytes, [second])).toEqual({ under: [1], beside: 0 });
  });

  it('takes the same of a page that is turned', async () => {
    const boxes: Box[] = [[150, 442, 330, 592]];
    const stored = made('libreoffice-chart.pdf');
    const applied = await applyRedactions(pdfium, await marked(stored, boxes, 90), null);
    if (!applied.ok) throw new Error(applied.why);
    const upright = await PDF.load(applied.bytes);
    upright.getPages()[0]!.dict.set('Rotate', PdfNumber.of(0));

    expect(compared(stored, await upright.save(), boxes)).toEqual({ under: [1], beside: 0 });
  });
});
