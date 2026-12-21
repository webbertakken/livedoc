// building-fields.md "Detecting fields": the blanks of a flat form read from its lines, boxes and text: a line a text
// field standing on it, labelled by the words on its left end; a tick box labelled on its right; a comb row one text
// field; a frame passed over; underscores typed; a blank a field already covers passed over.
import { beforeAll, describe, expect, it } from 'vitest';
import type { PdfEngine } from '../engine-contract';
import { FieldDetection } from '../field-detection';
import { PageRules } from '../page-rules';
import { PageText } from '../page-text';
import {
  combFormPdf,
  flatFormPdf,
  radioFormPdf,
  rawPdf,
  readerWasm,
  stream,
} from '../testing/fixtures';
import { createPdfEngine } from './index';

let engine: PdfEngine;

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm(), log: () => {} });
});

const blanksOf = async (bytes: Uint8Array<ArrayBuffer>) => {
  if (!(await engine.open(bytes)).ok) throw new Error('not opened');
  const rules = (await engine.pageRules(0)) ?? PageRules.none();
  return FieldDetection.blanks(rules, await engine.pageText(0));
};
const rounded = (rect: readonly number[]) => rect.map((n) => Math.round(n));

describe('the blanks of a flat form', () => {
  it('reads lines, tick boxes and the form drawn in, each labelled where words stand by it', async () => {
    const blanks = await blanksOf(flatFormPdf());
    const summary = blanks.map(({ type, label, rect, comb }) => ({
      type,
      label,
      at: rounded(rect.slice(0, 2)),
      comb,
    }));
    // The tick box at 300,600 is labelled "Ref" on its right; the 100-point frame is no blank.
    expect(summary).toContainEqual({ type: 'tick-box', label: 'Ref', at: [300, 600], comb: null });
    // The underline at 72,500: "Name" stands on its left end, the field starting after it.
    const name = blanks.find(({ label }) => label === 'Name')!;
    expect(name.type).toBe('text');
    expect(name.rect[0]).toBeGreaterThan(90);
    expect(rounded([name.rect[1], name.rect[2]])).toEqual([500, 272]);
    // The filled rule at 72,450 is a line, unlabelled; the closed box at 300,450 a tick box; the form's 20-point box.
    expect(summary).toContainEqual({ type: 'text', label: '', at: [72, 450], comb: null });
    expect(summary).toContainEqual({ type: 'tick-box', label: '', at: [300, 450], comb: null });
    expect(summary).toContainEqual({ type: 'tick-box', label: '', at: [100, 100], comb: null });
    expect(blanks.some(({ rect }) => rect[2] - rect[0] > 99 && rect[3] - rect[1] > 99)).toBe(false);
    expect(blanks).toHaveLength(5);
  });

  it('reads a row of boxes alike as one comb field, labelled above', async () => {
    const blanks = await blanksOf(combFormPdf());
    expect(blanks).toHaveLength(1);
    expect(blanks[0]).toMatchObject({ type: 'text', label: 'Postcode', comb: 6 });
    expect(rounded(blanks[0]!.rect)).toEqual([72, 600, 180, 620]);
  });

  it('reads underscores typed as a blank, labelled on its left', async () => {
    const typed = rawPdf([
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /H 5 0 R >> >> /Contents 4 0 R >>',
      stream('', 'BT /H 12 Tf 72 600 Td (Town: ____________) Tj ET'),
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ]);
    const blanks = await blanksOf(typed);
    expect(blanks).toHaveLength(1);
    expect(blanks[0]).toMatchObject({ type: 'text', label: 'Town', comb: null });
  });
});

describe('the radio buttons of a flat form', () => {
  it('reads circles in a row, in a column and alone as radio groups, each standing for the words on its right', async () => {
    // "circles alike side by side on one line ... are one radio group, and the circles left alike one under another
    // ... are one too; a circle left alone is a group of its own"; "named by the words to the left of its first
    // button, else just above the group; each button stands for the words to its right".
    const blanks = await blanksOf(radioFormPdf());
    const radios = blanks.map(({ type, label, group, option, rect }) => ({
      type,
      label,
      group,
      option,
      at: rounded(rect.slice(0, 2)),
    }));
    expect(radios).toEqual([
      { type: 'radio', label: 'Size', group: 0, option: 'S', at: [115, 599] },
      { type: 'radio', label: 'Size', group: 0, option: 'M', at: [165, 599] },
      { type: 'radio', label: 'Size', group: 0, option: 'L', at: [215, 599] },
      { type: 'radio', label: 'Pay by', group: 1, option: 'Card', at: [72, 500] },
      { type: 'radio', label: 'Pay by', group: 1, option: 'Cash', at: [72, 484] },
      { type: 'radio', label: '', group: 2, option: 'I agree', at: [295, 395] },
    ]);
  });

  it('reads the circles of the page, an oval none', async () => {
    // fields.md "The page's lines and boxes": "A circle is a closed run of curves alone ... as wide as it is high".
    if (!(await engine.open(radioFormPdf())).ok) throw new Error('not opened');
    const rules = await engine.pageRules(0);
    expect(rules?.circles.map(rounded)).toEqual([
      [115, 599, 125, 609],
      [165, 599, 175, 609],
      [215, 599, 225, 609],
      [72, 500, 82, 510],
      [72, 484, 82, 494],
      [295, 395, 305, 405],
    ]);
  });
});

describe('FieldDetection.blanks', () => {
  const NO_TEXT = null;

  it('passes over a blank a field already covers, and a line under words', () => {
    const rules: PageRules = { lines: [[72, 500, 272, 500]], boxes: [], circles: [], cut: false };
    expect(FieldDetection.blanks(rules, NO_TEXT, [[72, 498, 272, 520]])).toEqual([]);
    const words = 'Heading';
    const text: PageText = {
      text: words,
      boxes: new Float32Array(
        [...words].flatMap((_, at) => [72 + at * 28, 501, 72 + (at + 1) * 28, 515]),
      ),
      unmapped: [],
      cut: false,
      marked: null,
    };
    expect(FieldDetection.blanks(rules, text)).toEqual([]);
  });

  it('passes over a box holding words, and reads a text box', () => {
    const rules: PageRules = {
      lines: [],
      boxes: [
        [72, 600, 272, 624],
        [300, 600, 500, 624],
      ],
      circles: [],
      cut: false,
    };
    const text: PageText = {
      text: 'In',
      boxes: new Float32Array([310, 605, 316, 615, 316, 605, 320, 615]),
      unmapped: [],
      cut: false,
      marked: null,
    };
    expect(FieldDetection.blanks(rules, text)).toEqual([
      { type: 'text', rect: [72, 600, 272, 624], label: '', comb: null, group: null, option: '' },
    ]);
  });

  it('names a field from its label', () => {
    expect(FieldDetection.nameOf('Date of birth:')).toBe('Date of birth');
    expect(FieldDetection.nameOf('No. of items __')).toBe('No of items');
    expect(FieldDetection.nameOf('x'.repeat(300))).toHaveLength(255);
  });
});
