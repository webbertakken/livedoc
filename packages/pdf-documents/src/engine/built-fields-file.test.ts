// building-fields.md "In the file": each field built made by its type with one widget, its box, on its page, before
// the values are filled; radio buttons sharing a name one group; written as an addition; a name of another type or a
// page not held passed over.
import {
  PDF,
  type PdfArray,
  type PdfDict,
  type PdfNumber,
  type PdfRef,
  type PdfStream,
} from '@libpdf/core';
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

// building-fields.md "In the file": the Look as each box's MK and BS and the field's DA, every appearance drawn with it.
describe('a field built’s Look, in the file', () => {
  it('writes the border, width, fill, rotation, size and text colour, drawn in every appearance', async () => {
    const stored = await textPdf(1);
    const opened = await engine.open(stored);
    if (!opened.ok) throw new Error('not opened');
    const page = opened.pages[0]!.name;
    const look = {
      border: '#ff0000',
      lineWidth: 3,
      fill: '#ffff00',
      fontSize: 18,
      textColour: '#0000ff',
      rotation: 90,
    } as const;
    const { result } = await baked(
      stored,
      PdfChange.builtField('n:a', field({ type: 'text', name: 'Name', page, ...look })),
      PdfChange.builtField(
        'n:b',
        field({
          type: 'button',
          name: 'Go',
          page,
          action: 'reset',
          rect: [72, 600, 172, 624],
          ...look,
        }),
      ),
      PdfChange.builtField(
        'n:c',
        field({
          type: 'tick-box',
          name: 'Bare',
          page,
          option: 'Yes',
          rect: [72, 500, 86, 514],
          border: 'none',
        }),
      ),
      PdfChange.builtField(
        'n:d',
        field({ type: 'signature', name: 'Sign', page, rect: [72, 400, 272, 448], fontSize: 0 }),
      ),
    );
    const pdf = await PDF.load(result.bytes);
    const form = pdf.getForm()!;
    const widget = (name: string) => form.getField(name)!.getWidgets()[0]!;
    const numbers = (array: PdfArray | undefined) =>
      array
        ? Array.from({ length: array.length }, (_, at) => (array.at(at) as PdfNumber).value)
        : null;
    for (const name of ['Name', 'Go']) {
      const mk = widget(name).dict.getDict('MK')!;
      expect(numbers(mk.getArray('BC'))).toEqual([1, 0, 0]);
      expect(numbers(mk.getArray('BG'))).toEqual([1, 1, 0]);
      expect(mk.getNumber('R')?.value).toBe(90);
      expect(widget(name).dict.getDict('BS')!.getNumber('W')?.value).toBe(3);
    }
    expect(form.getField('Name')!.defaultAppearance).toMatch(/18 Tf 0 0 1 rg/);
    expect(widget('Go').dict.getString('DA')?.asString()).toBe('/Helv 18 Tf 0 0 1 rg');
    expect(widget('Bare').dict.getDict('MK')?.getArray('BC')).toBeUndefined();
    const ap = (name: string) =>
      new TextDecoder().decode(
        (
          pdf.getObject(widget(name).dict.getDict('AP')!.getRef('N')!) as PdfStream
        ).getDecodedData(),
      );
    expect(ap('Go')).toContain('1 0 0 RG 3 w');
    expect(ap('Go')).toContain('1 1 0 rg 0 0 24 100 re f');
    expect(ap('Go')).toContain('/Helv 18 Tf 0 0 1 rg');
    expect(ap('Sign')).not.toContain('Tf');
  });

  it('writes each border style and font, drawn in every appearance and again once filled', async () => {
    const stored = await textPdf(1);
    const opened = await engine.open(stored);
    if (!opened.ok) throw new Error('not opened');
    const page = opened.pages[0]!.name;
    const doc = PdfLiveChanges.load();
    for (const change of [
      PdfChange.builtField(
        'n:a',
        field({ type: 'text', name: 'Name', page, borderStyle: 'dashed', font: 'Courier' }),
      ),
      PdfChange.builtField(
        'n:b',
        field({
          type: 'dropdown',
          name: 'Pick',
          page,
          options: ['One'],
          rect: [72, 660, 272, 684],
          border: '#ff0000',
          fill: '#ffff00',
          borderStyle: 'bevelled',
        }),
      ),
      PdfChange.builtField(
        'n:c',
        field({
          type: 'list',
          name: 'Many',
          page,
          options: ['One'],
          rect: [72, 560, 272, 640],
          borderStyle: 'inset',
          lineWidth: 2,
        }),
      ),
      PdfChange.builtField(
        'n:d',
        field({
          type: 'tick-box',
          name: 'Agree',
          page,
          option: 'Yes',
          rect: [72, 520, 90, 538],
          borderStyle: 'underline',
        }),
      ),
      PdfChange.builtField(
        'n:e',
        field({
          type: 'button',
          name: 'Go',
          page,
          action: 'reset',
          rect: [72, 480, 172, 504],
          borderStyle: 'inset',
          font: 'Times-Bold',
        }),
      ),
      PdfChange.fill(FieldValue.parse({ field: 'Name', value: 'Ada', by: 'Ada', at: 1 })!),
    ])
      expect(PdfChange.apply(doc, change)).toBeNull();
    const result = await engine.bake(PdfLiveChanges.encode(doc), new Map());
    if (!result.ok) throw new Error('not baked');
    // No working key of the writer's is left in the file.
    expect(new TextDecoder('latin1').decode(result.bytes)).not.toMatch(/\/_B[CGWS]|\/_R\b/);
    const pdf = await PDF.load(result.bytes);
    const form = pdf.getForm()!;
    const widget = (name: string) => form.getField(name)!.getWidgets()[0]!;
    const style = (name: string) => widget(name).dict.getDict('BS')!.getName('S')?.value;
    expect(['Name', 'Pick', 'Many', 'Agree', 'Go'].map(style)).toEqual(['D', 'B', 'I', 'U', 'I']);
    expect((widget('Name').dict.getDict('BS')!.getArray('D')!.at(0) as PdfNumber).value).toBe(3);
    const ap = (name: string, state?: string) => {
      const normal = widget(name).dict.getDict('AP')!;
      const ref = state ? normal.getDict('N')!.getRef(state)! : normal.getRef('N')!;
      return new TextDecoder().decode((pdf.getObject(ref) as PdfStream).getDecodedData());
    };
    // Filled, the text field is drawn again with its dash and its font.
    expect(ap('Name')).toMatch(/\[3\] 0 d/);
    expect(ap('Name')).toMatch(/\/Cour 12 Tf/);
    expect(ap('Name')).toContain('(Ada) Tj');
    expect(form.getField('Name')!.defaultAppearance).toBe('/Cour 12 Tf 0 0 0 rg');
    // Bevelled: the fill, the border, then the band white and the fill at half.
    expect(ap('Pick')).toMatch(/1 1 0 rg[\s\S]*1 0 0 RG[\s\S]*1 g[\s\S]*0\.5 0\.5 0 rg/);
    // Inset: grey and light grey, past a border of 2.
    expect(ap('Many')).toMatch(/2 w[\s\S]*0\.5 g[\s\S]*0\.75 g/);
    expect(ap('Agree', 'Yes')).toMatch(/0 0\.5 m\s+18 0\.5 l\s+S/);
    expect(ap('Go')).toContain('0.5 0.5 0.5 rg');
    expect(ap('Go')).toContain('/TiBo 12 Tf');
    const fonts = form
      .acroForm()
      .getDefaultResources()!
      .getDict('Font', (ref) => pdf.getObject(ref))!;
    const face = (name: string) =>
      fonts.getDict(name, (ref) => pdf.getObject(ref))?.getName('BaseFont')?.value;
    expect([face('Cour'), face('TiBo'), face('Helv')]).toEqual([
      'Courier',
      'Times-Bold',
      'Helvetica',
    ]);
  });
});

describe('a field built’s Options, in the file', () => {
  it('writes a text field’s alignment, default value, limit, comb and scrolling, and a date field’s', async () => {
    const stored = await textPdf(1);
    const opened = await engine.open(stored);
    if (!opened.ok) throw new Error('not opened');
    const page = opened.pages[0]!.name;
    const { result } = await baked(
      stored,
      PdfChange.builtField(
        'n:a',
        field({
          type: 'text',
          name: 'Code',
          page,
          alignment: 'right',
          defaultValue: 'AB12',
          limit: 6,
          comb: true,
          scrolls: false,
        }),
      ),
      PdfChange.builtField(
        'n:b',
        field({
          type: 'text',
          name: 'Notes',
          page,
          rect: [72, 560, 272, 640],
          multiLine: true,
          password: true,
        }),
      ),
      PdfChange.builtField(
        'n:c',
        field({
          type: 'date',
          name: 'When',
          page,
          rect: [72, 500, 172, 524],
          alignment: 'centre',
          defaultValue: '2026-12-21',
        }),
      ),
      PdfChange.fill(FieldValue.parse({ field: 'When', value: '2027-01-01', by: 'Ada', at: 1 })!),
    );
    const read = new Map((await fieldsOf(result.bytes)).map((one) => [one.name, one]));
    expect(read.get('Code')).toMatchObject({ value: 'AB12', comb: true, maxLength: 6 });
    expect(read.get('Notes')).toMatchObject({ multiline: true, password: true, comb: false });
    expect(read.get('When')).toMatchObject({ value: '2027-01-01' });
    const pdf = await PDF.load(result.bytes);
    const form = pdf.getForm()!;
    const dict = (name: string) => form.getField(name)!.acroField();
    expect(dict('Code').getNumber('Q')?.value).toBe(2);
    expect(dict('Code').getString('DV')?.asString()).toBe('AB12');
    const flags = dict('Code').getNumber('Ff')!.value;
    expect(flags & (1 << 23)).not.toBe(0);
    expect(flags & (1 << 24)).not.toBe(0);
    expect(dict('Notes').getNumber('Ff')!.value & (1 << 23)).toBe(0);
    expect(dict('When').getNumber('Q')?.value).toBe(1);
    // A value filled replaces the value shown, the default value kept.
    expect(dict('When').getString('DV')?.asString()).toBe('2026-12-21');
    expect(dict('When').getString('V')?.asString()).toBe('2027-01-01');
  });
});

describe('a tick box’s and a radio button’s Options, in the file', () => {
  it('writes the glyph as MK CA, drawn on, and the default as DV, V and AS', async () => {
    const stored = await textPdf(1);
    const opened = await engine.open(stored);
    if (!opened.ok) throw new Error('not opened');
    const page = opened.pages[0]!.name;
    const { result } = await baked(
      stored,
      PdfChange.builtField(
        'n:a',
        field({
          type: 'tick-box',
          name: 'Agree',
          page,
          option: 'Sure',
          glyph: 'star',
          ticked: true,
        }),
      ),
      PdfChange.builtField(
        'n:b',
        field({ type: 'radio', name: 'Pay', page, option: 'Card', rect: [72, 600, 86, 614] }),
      ),
      PdfChange.builtField(
        'n:c',
        field({
          type: 'radio',
          name: 'Pay',
          page,
          option: 'Cash',
          rect: [72, 580, 86, 594],
          glyph: 'cross',
          ticked: true,
        }),
      ),
    );
    // No working key of the writer's is left in the file.
    expect(new TextDecoder('latin1').decode(result.bytes)).not.toMatch(
      /\/_CA|\/_Symbol|\/_OnValue/,
    );
    const read = new Map((await fieldsOf(result.bytes)).map((one) => [one.onValue, one]));
    expect(read.get('Sure')).toMatchObject({ on: true });
    expect(read.get('Cash')).toMatchObject({ on: true });
    expect(read.get('Card')).toMatchObject({ on: false });
    const pdf = await PDF.load(result.bytes);
    const form = pdf.getForm()!;
    const widgets = (name: string) => form.getField(name)!.getWidgets();
    const caption = (name: string, at = 0) =>
      widgets(name)[at]!.dict.getDict('MK')?.getString('CA')?.asString();
    // The glyph is the field's: the first button built gives the group's.
    expect([caption('Agree'), caption('Pay', 0), caption('Pay', 1)]).toEqual(['H', 'l', 'l']);
    expect(form.getField('Agree')!.acroField().getName('DV')?.value).toBe('Sure');
    expect(form.getField('Pay')!.acroField().getName('DV')?.value).toBe('Cash');
    const on = widgets('Agree')[0]!.dict.getDict('AP')!.getDict('N')!.getRef('Sure')!;
    const drawn = new TextDecoder().decode((pdf.getObject(on) as PdfStream).getDecodedData());
    expect(drawn).toContain('(H) Tj');
  });
});

describe('a dropdown’s and a list’s Options, in the file', () => {
  it('writes stored values beside shown names, sorted, the default, typing and several', async () => {
    const stored = await textPdf(1);
    const opened = await engine.open(stored);
    if (!opened.ok) throw new Error('not opened');
    const page = opened.pages[0]!.name;
    const { result } = await baked(
      stored,
      PdfChange.builtField(
        'n:a',
        field({
          type: 'dropdown',
          name: 'Fruit',
          page,
          options: ['Pear', 'Apple'],
          optionValues: ['P', ''],
          sorted: true,
          defaultOption: 'Pear',
          typing: true,
        }),
      ),
      PdfChange.builtField(
        'n:b',
        field({
          type: 'list',
          name: 'Many',
          page,
          options: ['One', 'Two'],
          optionValues: ['1', '2'],
          several: true,
          rect: [72, 560, 272, 640],
        }),
      ),
      PdfChange.fill(FieldValue.parse({ field: 'Many', value: ['Two'], by: 'Ada', at: 1 })!),
    );
    const read = new Map((await fieldsOf(result.bytes)).map((one) => [one.name, one]));
    // LiveDoc holds an option by its shown name; the file by its stored value.
    expect(read.get('Fruit')).toMatchObject({ value: 'Pear', ownValue: true });
    expect(read.get('Fruit')!.options.map(({ label }) => label)).toEqual(['Apple', 'Pear']);
    expect(read.get('Many')).toMatchObject({ severalChoices: true });
    expect(read.get('Many')!.options).toEqual([
      { label: 'One', chosen: false },
      { label: 'Two', chosen: true },
    ]);
    const pdf = await PDF.load(result.bytes);
    const form = pdf.getForm()!;
    const fruit = form.getField('Fruit')!.acroField();
    expect(fruit.getString('DV')?.asString()).toBe('P');
    expect(fruit.getNumber('Ff')!.value & (1 << 19)).not.toBe(0);
    expect(form.getListBox('Many')!.getOptions()).toEqual([
      { value: '1', display: 'One' },
      { value: '2', display: 'Two' },
    ]);
    expect(form.getListBox('Many')!.getValue()).toEqual(['2']);
  });
});

describe('a button’s Options, in the file', () => {
  it('writes its label as MK CA and its words; a picture field keeps its look beside its icon layout', async () => {
    const stored = await textPdf(1);
    const opened = await engine.open(stored);
    if (!opened.ok) throw new Error('not opened');
    const page = opened.pages[0]!.name;
    const { result } = await baked(
      stored,
      PdfChange.builtField(
        'n:a',
        field({ type: 'button', name: 'Again', page, action: 'reset', label: 'Start again' }),
      ),
      PdfChange.builtField(
        'n:b',
        field({ type: 'picture', name: 'Photo', page, rect: [72, 500, 168, 596], fill: '#ffff00' }),
      ),
      PdfChange.builtField(
        'n:c',
        field({
          type: 'button',
          name: 'Gone',
          page,
          action: { page: PageName.ofObject(999) },
          rect: [72, 400, 168, 424],
        }),
      ),
    );
    const pdf = await PDF.load(result.bytes);
    const form = pdf.getForm()!;
    const mk = (name: string) => form.getField(name)!.getWidgets()[0]!.dict.getDict('MK')!;
    expect(mk('Again').getString('CA')?.asString()).toBe('Start again');
    expect(mk('Photo').getNumber('TP')?.value).toBe(1);
    expect(mk('Photo').getArray('BG')).toBeDefined();
    const widget = form.getField('Again')!.getWidgets()[0]!;
    const drawn = new TextDecoder().decode(
      (pdf.getObject(widget.dict.getDict('AP')!.getRef('N')!) as PdfStream).getDecodedData(),
    );
    expect(drawn).toContain('(Start again) Tj');
    // A button going to a page no longer held goes nowhere.
    expect(form.getField('Gone')!.getWidgets()[0]!.dict.has('A')).toBe(false);
    expect(form.getField('Again')!.getWidgets()[0]!.dict.getDict('A')?.getName('S')?.value).toBe(
      'ResetForm',
    );
  });
});

describe('a field built’s Format, in the file', () => {
  it('writes a text field’s Format and a date field’s pattern as Acrobat’s calls, read back as understood', async () => {
    const stored = await textPdf(1);
    const opened = await engine.open(stored);
    if (!opened.ok) throw new Error('not opened');
    const page = opened.pages[0]!.name;
    const { result } = await baked(
      stored,
      PdfChange.builtField(
        'n:a',
        field({
          type: 'text',
          name: 'Price',
          page,
          format: {
            kind: 'number',
            decimals: 2,
            separator: 2,
            negatives: 2,
            currency: '€',
            currencyFirst: true,
          },
        }),
      ),
      PdfChange.builtField(
        'n:b',
        field({
          type: 'text',
          name: 'Code',
          page,
          rect: [72, 600, 272, 624],
          format: { kind: 'mask', mask: 'AA-99' },
        }),
      ),
      PdfChange.builtField(
        'n:c',
        field({
          type: 'date',
          name: 'When',
          page,
          rect: [72, 500, 172, 524],
          datePattern: 'dd/mm/yyyy',
        }),
      ),
      PdfChange.fill(FieldValue.parse({ field: 'Price', value: '1234.5', by: 'Ada', at: 1 })!),
    );
    const read = new Map((await fieldsOf(result.bytes)).map((one) => [one.name, one]));
    for (const name of ['Price', 'Code', 'When'])
      expect(read.get(name)!.behaviour.scripted).toBe(0);
    expect(read.get('Price')!.behaviour.format).toEqual({
      kind: 'number',
      decimals: 2,
      sepStyle: 2,
      negStyle: 2,
      currency: '€',
      currencyFirst: true,
    });
    expect(read.get('Code')!.behaviour.check).toEqual({ kind: 'mask', mask: 'AA-99' });
    expect(read.get('When')!.behaviour.format).toEqual({ kind: 'date', format: 'dd/mm/yyyy' });
    expect(new TextDecoder('latin1').decode(result.bytes)).toContain(
      '(AFDate_FormatEx\\("dd/mm/yyyy"\\);)',
    );
  });
});

describe('a field built’s Validate and Calculate, in the file', () => {
  it('writes the range and the calculation, the field calculated joining the form’s order', async () => {
    const stored = await textPdf(1);
    const opened = await engine.open(stored);
    if (!opened.ok) throw new Error('not opened');
    const page = opened.pages[0]!.name;
    const { result } = await baked(
      stored,
      PdfChange.builtField(
        'n:a',
        field({ type: 'text', name: 'A', page, range: { least: 0, most: 10 } }),
      ),
      PdfChange.builtField(
        'n:b',
        field({ type: 'text', name: 'B', page, rect: [72, 600, 272, 624] }),
      ),
      PdfChange.builtField(
        'n:c',
        field({
          type: 'text',
          name: 'Total',
          page,
          rect: [72, 500, 272, 524],
          calculation: { kind: 'formula', formula: 'A + B * 2' },
        }),
      ),
      PdfChange.fill(FieldValue.parse({ field: 'A', value: '2', by: 'Ada', at: 1 })!),
      PdfChange.fill(FieldValue.parse({ field: 'B', value: '3', by: 'Ada', at: 1 })!),
    );
    const read = new Map((await fieldsOf(result.bytes)).map((one) => [one.name, one]));
    expect(read.get('A')!.behaviour.range).toEqual({ least: 0, most: 10 });
    expect(read.get('Total')!.behaviour).toMatchObject({
      scripted: 0,
      calculation: { kind: 'notation' },
    });
    const pdf = await PDF.load(result.bytes);
    const acro = pdf.getCatalog().getDict('AcroForm', (ref) => pdf.getObject(ref))!;
    const order = acro.getArray('CO')!;
    expect(order.length).toBe(1);
    expect(order.at(0)).toEqual(pdf.getForm()!.getField('Total')!.getRef());

    // Opened again, a field built calculates after the file's own order.
    const again = await engine.open(result.bytes);
    if (!again.ok) throw new Error('not opened');
    const pages = again.pages.map(({ name }) => name);
    const builtFields = new Map([
      [
        'n:d',
        field({
          type: 'text',
          name: 'Double',
          page: pages[0]!,
          rect: [300, 500, 500, 524],
          calculation: { kind: 'formula', formula: 'Total * 2' },
        }),
      ],
    ]);
    expect(await engine.arrangePages(pages, {}, { builtFields })).not.toBeNull();
    const values = ['A', 'B'].map((name, at) =>
      FieldValue.parse({ field: name, value: String(at + 2), by: 'Ada', at: 1 })!,
    );
    expect(await engine.showFieldValues(values)).toBe(0);
    const shown = new Map((await engine.fields(0)).map((one) => [one.name, one.value]));
    expect([shown.get('Total'), shown.get('Double')]).toEqual(['8', '16']);
  });

  // building-fields.md "Tab order and calculation order": the order set, reckoned in and written as the form's CO.
  it('reckons and writes the calculation order set, the fields it names first', async () => {
    const stored = await textPdf(1);
    const opened = await engine.open(stored);
    if (!opened.ok) throw new Error('not opened');
    const page = opened.pages[0]!.name;
    const text = (id: string, name: string, bottom: number, formula?: string) =>
      PdfChange.builtField(
        id,
        field({
          type: 'text',
          name,
          page,
          rect: [72, bottom, 272, bottom + 24],
          ...(formula ? { calculation: { kind: 'formula', formula } } : {}),
        }),
      );
    const doc = PdfLiveChanges.load();
    for (const change of [
      text('n:a', 'A', 700),
      text('n:b', 'Total', 600, 'Sub * 2'),
      text('n:c', 'Sub', 500, 'A + 1'),
      PdfChange.setCalculationOrder(null, ['Sub', 'Total'])!,
      PdfChange.fill(FieldValue.parse({ field: 'A', value: '4', by: 'Ada', at: 1 })!),
    ])
      expect(PdfChange.apply(doc, change)).toBeNull();
    // As the pages shown hold them: the fields built written in, the order set reckoned in.
    const builtFields = PdfLiveChanges.builtFields(doc);
    const calculationOrder = PdfLiveChanges.calculationOrder(doc);
    const pages = opened.pages.map(({ name }) => name);
    expect(await engine.arrangePages(pages, {}, { builtFields, calculationOrder })).not.toBeNull();
    expect(await engine.showFieldValues(PdfLiveChanges.fieldValues(doc))).toBe(0);
    const shown = new Map((await engine.fields(0)).map((one) => [one.name, one.value]));
    expect([shown.get('Sub'), shown.get('Total')]).toEqual(['5', '10']);
    logged.length = 0;
    const result = await engine.bake(PdfLiveChanges.encode(doc), new Map());
    if (!result.ok) throw new Error(result.refusal);
    expect(logged).toContain('[pdf] calculation-order-written count=2');
    const pdf = await PDF.load(result.bytes);
    const acro = pdf.getCatalog().getDict('AcroForm', (ref) => pdf.getObject(ref))!;
    const order = acro.getArray('CO')!;
    const refOf = (name: string) => pdf.getForm()!.getField(name)!.getRef();
    expect([order.at(0), order.at(1)]).toEqual([refOf('Sub'), refOf('Total')]);
    const read = new Map((await fieldsOf(result.bytes)).map((one) => [one.name, one.value]));
    expect([read.get('Sub'), read.get('Total')]).toEqual(['5', '10']);
  });

  it('calculates a field built in the pages shown, after the file’s own order', async () => {
    const opened = await engine.open(await textPdf(1));
    if (!opened.ok) throw new Error('not opened');
    const order = opened.pages.map(({ name }) => name);
    const page = order[0]!;
    const builtFields = new Map([
      ['n:a', field({ type: 'text', name: 'A', page })],
      ['n:b', field({ type: 'text', name: 'B', page, rect: [72, 600, 272, 624] })],
      [
        'n:c',
        field({
          type: 'text',
          name: 'Total',
          page,
          rect: [72, 500, 272, 524],
          calculation: { kind: 'simple', fn: 'SUM', fields: ['A', 'B'] },
        }),
      ],
    ]);
    expect(await engine.arrangePages(order, {}, { builtFields })).not.toBeNull();
    const values = ['A', 'B'].map((name, at) =>
      FieldValue.parse({ field: name, value: String(at + 2), by: 'Ada', at: 1 })!,
    );
    expect(await engine.showFieldValues(values)).toBe(0);
    const shown = new Map((await engine.fields(0)).map((one) => [one.name, one.value]));
    expect(shown.get('Total')).toBe('5');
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
