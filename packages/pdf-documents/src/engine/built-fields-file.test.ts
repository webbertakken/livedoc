// building-fields.md "In the file": each field built made by its type with one widget, its box, on its page, before
// the values are filled; radio buttons sharing a name one group; written as an addition; a name of another type or a
// page not held passed over.
import { PDF, type PdfDict, type PdfRef } from '@libpdf/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { BuiltField } from '../built-field';
import type { PdfEngine } from '../engine-contract';
import { FieldValue } from '../field-value';
import { PdfLiveChanges } from '../live-changes';
import { PageName } from '../page-name';
import { PdfChange } from '../pdf-change';
import { fieldsPdf, markFaceFiles, readerWasm, textPdf } from '../testing/fixtures';
import { createPdfEngine } from './index';

let engine: PdfEngine;
const logged: string[] = [];

beforeAll(async () => {
  engine = await createPdfEngine({
    wasm: readerWasm(),
    faces: markFaceFiles,
    log: (line) => logged.push(line),
  });
});

afterAll(() => engine.close());

async function baked(stored: Uint8Array<ArrayBuffer>, ...changes: PdfChange[]) {
  const opened = await engine.open(stored);
  if (!opened.ok) throw new Error('not opened');
  const doc = PdfLiveChanges.load();
  for (const change of changes) expect(PdfChange.apply(doc, change)).toBeNull();
  const result = await engine.bake(PdfLiveChanges.encode(doc), new Map());
  if (!result.ok) throw new Error(`not baked: ${JSON.stringify(result)}`);
  return { result, pages: opened.pages };
}

async function fieldsOf(bytes: Uint8Array<ArrayBuffer>) {
  expect((await engine.open(bytes)).ok).toBe(true);
  return engine.fields(0);
}

const field = (over: Partial<BuiltField> & Pick<BuiltField, 'type'>): BuiltField =>
  ({
    name: `${over.type} 1`,
    page: PageName.ofObject(1),
    rect: [72, 700, 272, 724],
    added: 1,
    ...over,
  }) as BuiltField;

describe('fields built, in the file', () => {
  it('makes a form where the file has none, each field on its page as its type', async () => {
    const stored = await textPdf(1);
    const opened = await engine.open(stored);
    if (!opened.ok) throw new Error('not opened');
    const page = opened.pages[0]!.name;
    const { result } = await baked(
      stored,
      PdfChange.builtField('n:a', field({ type: 'text', name: 'Name', page })),
      PdfChange.builtField(
        'n:b',
        field({ type: 'date', name: 'When', page, rect: [72, 660, 172, 684] }),
      ),
      PdfChange.builtField(
        'n:c',
        field({ type: 'tick-box', name: 'Agree', page, option: 'Yes', rect: [72, 620, 90, 638] }),
      ),
      PdfChange.builtField(
        'n:d',
        field({ type: 'radio', name: 'Pay', page, option: 'Card', rect: [72, 580, 88, 596] }),
      ),
      PdfChange.builtField(
        'n:e',
        field({ type: 'radio', name: 'Pay', page, option: 'Cash', rect: [100, 580, 116, 596] }),
      ),
      PdfChange.builtField(
        'n:f',
        field({
          type: 'dropdown',
          name: 'Size',
          page,
          options: ['S', 'M'],
          rect: [72, 540, 172, 564],
        }),
      ),
      PdfChange.builtField(
        'n:g',
        field({ type: 'list', name: 'Tags', page, options: ['A', 'B'], rect: [72, 480, 172, 530] }),
      ),
      PdfChange.builtField(
        'n:h',
        field({ type: 'signature', name: 'Sign', page, rect: [72, 400, 272, 450] }),
      ),
      PdfChange.builtField(
        'n:i',
        field({ type: 'picture', name: 'Photo', page, rect: [300, 400, 400, 500] }),
      ),
      PdfChange.builtField(
        'n:j',
        field({ type: 'button', name: 'Clear', page, action: 'reset', rect: [300, 360, 400, 384] }),
      ),
    );
    expect(result.kind).toBe('addition');
    expect(result.bytes.subarray(0, stored.length)).toEqual(stored);
    expect(logged).toContain('[pdf] built-fields-written count=10 lost=0');
    const read = await fieldsOf(result.bytes);
    expect(read.map(({ name, type }) => [name, type])).toEqual([
      ['Name', 'text'],
      ['When', 'text'],
      ['Agree', 'tick-box'],
      ['Size', 'dropdown'],
      ['Tags', 'list'],
      ['Sign', 'signature'],
      ['Photo', 'picture'],
      ['Clear', 'button'],
      // A group is made once its buttons are all known: after the others.
      ['Pay', 'radio'],
      ['Pay', 'radio'],
    ]);
    expect(read[0]!.rect).toEqual([72, 700, 272, 724]);
    expect(read.filter(({ type }) => type === 'radio').map(({ onValue }) => onValue)).toEqual([
      'Card',
      'Cash',
    ]);
    expect(read.find(({ name }) => name === 'Size')!.options.map(({ label }) => label)).toEqual([
      'S',
      'M',
    ]);
    // fields.md "Formats and calculations": the date format is recognised as one.
    expect(read.find(({ name }) => name === 'When')!.behaviour.format).toMatchObject({
      kind: 'date',
    });
  });

  it('fills a value given a field built', async () => {
    const stored = await textPdf(1);
    const opened = await engine.open(stored);
    if (!opened.ok) throw new Error('not opened');
    const page = opened.pages[0]!.name;
    const value = FieldValue.parse({ field: 'Name', value: 'Ada', by: 'Ada', at: 1 })!;
    const doc = PdfLiveChanges.load();
    PdfChange.apply(doc, PdfChange.builtField('n:a', field({ type: 'text', name: 'Name', page })));
    PdfChange.apply(doc, PdfChange.fill(value));
    const result = await engine.bake(PdfLiveChanges.encode(doc), new Map());
    if (!result.ok) throw new Error('not baked');
    expect((await fieldsOf(result.bytes))[0]!.value).toBe('Ada');
  });

  it('adds a widget to the file’s field of that name and type, and passes over one of another type', async () => {
    const stored = fieldsPdf();
    const opened = await engine.open(stored);
    if (!opened.ok) throw new Error('not opened');
    const page = opened.pages[0]!.name;
    const { result } = await baked(
      stored,
      PdfChange.builtField(
        'n:a',
        field({ type: 'text', name: 'name', page, rect: [300, 100, 400, 124] }),
      ),
      PdfChange.builtField('n:b', field({ type: 'tick-box', name: 'name', page, option: 'Yes' })),
      PdfChange.builtField(
        'n:c',
        field({ type: 'text', name: 'Elsewhere', page: PageName.ofObject(999) }),
      ),
    );
    expect(logged).toContain('[pdf] built-fields-written count=1 lost=2');
    const read = await fieldsOf(result.bytes);
    expect(read.map(({ name, value, rect }) => [name, value, rect])).toEqual([
      ['name', 'Ada', [72, 700, 272, 720]],
      ['name', 'Ada', [300, 100, 400, 124]],
    ]);
  });
});

// building-fields.md "In the file": General as the standard keys, the field's own only onto a field made here.
describe('a field built’s General properties, in the file', () => {
  it('writes the tooltip, read-only, required and each box’s visibility', async () => {
    const stored = await textPdf(1);
    const opened = await engine.open(stored);
    if (!opened.ok) throw new Error('not opened');
    const page = opened.pages[0]!.name;
    const at = (n: number): BuiltField['rect'] => [72, 700 - n * 40, 172, 724 - n * 40];
    const { result } = await baked(
      stored,
      PdfChange.builtField(
        'n:a',
        field({ type: 'text', name: 'Name', page, tooltip: 'Your name', required: true }),
      ),
      PdfChange.builtField(
        'n:b',
        field({
          type: 'tick-box',
          name: 'Agree',
          page,
          option: 'Yes',
          rect: at(1),
          readOnly: true,
        }),
      ),
      PdfChange.builtField(
        'n:c',
        field({ type: 'radio', name: 'Pay', page, option: 'Card', rect: at(2), tooltip: 'How' }),
      ),
      PdfChange.builtField(
        'n:d',
        field({ type: 'button', name: 'Go', page, action: 'reset', rect: at(3), readOnly: true }),
      ),
      PdfChange.builtField(
        'n:e',
        field({ type: 'text', name: 'Hidden', page, rect: at(4), visibility: 'hidden' }),
      ),
      PdfChange.builtField(
        'n:f',
        field({ type: 'text', name: 'Screen', page, rect: at(5), visibility: 'no-print' }),
      ),
      PdfChange.builtField(
        'n:g',
        field({ type: 'text', name: 'Paper', page, rect: at(6), visibility: 'print-only' }),
      ),
    );
    const read = await fieldsOf(result.bytes);
    const of = (name: string) => read.find((one) => one.name === name)!;
    expect(of('Name')).toMatchObject({ label: 'Your name', required: true, readOnly: false });
    expect(of('Agree')).toMatchObject({ label: '', readOnly: true, required: false });
    expect(of('Pay')).toMatchObject({ label: 'How' });
    expect(of('Go')).toMatchObject({ readOnly: true });
    expect(read.filter(({ hidden }) => hidden).map(({ name }) => name)).toEqual([
      'Hidden',
      'Paper',
    ]);
    const pdf = await PDF.load(result.bytes);
    const flags = new Map(
      pdf
        .getForm()!
        .getFields()
        .map((one) => [one.name, one.getWidgets()[0]!.dict.getNumber('F')?.value]),
    );
    expect(Object.fromEntries(flags)).toMatchObject({
      Name: 4,
      Go: 4,
      Hidden: 2,
      Screen: 0,
      Paper: 36,
    });
    // A push button keeps its own flag beside read-only.
    expect(pdf.getForm()!.getField('Go')!.flags).toBe((1 << 16) | 1);
  });

  it('writes nothing of the field’s own onto a field of the file a box joins', async () => {
    const stored = fieldsPdf();
    const opened = await engine.open(stored);
    if (!opened.ok) throw new Error('not opened');
    const page = opened.pages[0]!.name;
    const { result } = await baked(
      stored,
      PdfChange.builtField(
        'n:a',
        field({
          type: 'text',
          name: 'name',
          page,
          rect: [300, 100, 400, 124],
          tooltip: 'Not mine',
          readOnly: true,
          visibility: 'no-print',
        }),
      ),
    );
    const read = await fieldsOf(result.bytes);
    expect(read.map(({ label, readOnly }) => [label, readOnly])).toEqual([
      ['', false],
      ['', false],
    ]);
    const pdf = await PDF.load(result.bytes);
    // The box added is the page's last annotation; its visibility is its own.
    const annots = pdf.getPage(0)!.dict.getArray('Annots')!;
    const last = pdf.getObject(annots.at(annots.length - 1) as PdfRef) as PdfDict;
    expect(last.getNumber('F')?.value).toBe(0);
  });
});

describe('fields built, in the file shown', () => {
  it('shows each field built on its page, fillable, and takes it away once none is asked', async () => {
    const stored = await textPdf(1);
    const opened = await engine.open(stored);
    if (!opened.ok) throw new Error('not opened');
    const order = opened.pages.map(({ name }) => name);
    const page = order[0]!;
    const builtFields = new Map([
      ['n:a', field({ type: 'text', name: 'Name', page })],
      ['n:b', field({ type: 'picture', name: 'Photo', page, rect: [72, 500, 168, 596] })],
    ]);
    logged.length = 0;
    expect(await engine.arrangePages(order, {}, { builtFields })).not.toBeNull();
    expect(logged).toContain('[pdf] built-fields-shown count=2 lost=0');
    const shown = await engine.fields(0);
    expect(shown.map(({ name, type }) => [name, type])).toEqual([
      ['Name', 'text'],
      ['Photo', 'picture'],
    ]);
    const value = FieldValue.parse({ field: 'Name', value: 'Ada', by: 'Ada', at: 1 })!;
    expect(await engine.showFieldValues([value])).toBe(0);
    expect((await engine.fields(0))[0]!.value).toBe('Ada');

    expect(await engine.arrangePages(order, {}, {})).not.toBeNull();
    expect(await engine.fields(0)).toEqual([]);
  });

  it('writes the file shown again only when the fields built change', async () => {
    const stored = await textPdf(1);
    const opened = await engine.open(stored);
    if (!opened.ok) throw new Error('not opened');
    const order = opened.pages.map(({ name }) => name);
    const builtFields = new Map([['n:a', field({ type: 'text', name: 'Name', page: order[0]! })]]);
    await engine.arrangePages(order, {}, { builtFields });
    logged.length = 0;
    await engine.arrangePages(order, {}, { builtFields: new Map(builtFields) });
    expect(logged.filter((line) => line.startsWith('[pdf] built-fields-shown'))).toEqual([]);
  });
});
