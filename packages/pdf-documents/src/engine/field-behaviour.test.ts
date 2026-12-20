// fields.md "Formats and calculations" (F11): a field's scripts read as LiveDoc's own functions, never run; each value
// shows in its format and is held as typed; the calculations run in the file's own order over the values shown, in
// every reader and at the bake; "In the file" (a calculated value written into a read-only field); "Telemetry and
// observability" (`[pdf] fields-read`, `[pdf] calculation-skipped`).
import { beforeAll, describe, expect, it } from 'vitest';
import type { PdfEngine, PdfOpened } from '../engine-contract';
import type { FieldValue } from '../field-value';
import type { PageField } from '../file-field';
import { PdfLiveChanges } from '../live-changes';
import { PdfChange, PdfChangeset } from '../pdf-change';
import { readerWasm, scriptedPdf } from '../testing/fixtures';
import { createPdfEngine } from './index';

let engine: PdfEngine;
const logged: string[] = [];

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm(), log: (line) => logged.push(line) });
});

const opened = async () => {
  const result: PdfOpened = await engine.open(scriptedPdf());
  if (!result.ok) throw new Error('the fixture did not open');
};
const value = (field: string, given: string): FieldValue => ({
  field,
  value: given,
  by: 'Ada',
  at: 1,
});
const valueOf = (fields: readonly PageField[], name: string) =>
  fields.find((field) => field.name === name)!.value;

describe('a field’s scripts', () => {
  it('are read as LiveDoc’s own functions, a script of its own counted', async () => {
    await opened();
    const fields = await engine.fields(0);
    const of = (name: string) => fields.find((field) => field.name === name)!.behaviour;
    expect(of('price')).toMatchObject({
      format: { kind: 'number', currency: '$', currencyFirst: true },
      check: { kind: 'number', sepStyle: 0 },
      range: { least: 0, most: 1000 },
      scripted: 0,
    });
    expect(of('total').calculation).toEqual({
      kind: 'simple',
      fn: 'PRD',
      fields: ['qty', 'price'],
    });
    expect(of('double').calculation).toMatchObject({ kind: 'notation' });
    expect(of('due').format).toEqual({ kind: 'date', format: 'dd/mm/yyyy' });
    expect(of('shout').scripted).toBe(1);
  });
});

describe('calculations as values are shown', () => {
  it('run in the file’s order over the values filled, a form nobody filled left as stored', async () => {
    await opened();
    logged.length = 0;
    await engine.showFieldValues([value('qty', '3')]);
    let fields = await engine.fields(0);
    expect(valueOf(fields, 'total')).toBe('37.5');
    // The file's order reckons double before total: it reads the total as it was.
    expect(valueOf(fields, 'double')).toBe('50');
    expect(logged).toContain('[pdf] fields-read count=7 scripted=1 understood=6 xfa=false');
    expect(logged).toContain('[pdf] calculation-skipped reason=absent-field');
    // Shown again: double now reads the total reckoned before.
    await engine.showFieldValues([value('qty', '3'), value('price', '10')]);
    fields = await engine.fields(0);
    expect(valueOf(fields, 'total')).toBe('30');
    expect(valueOf(fields, 'double')).toBe('75');
    await engine.showFieldValues([]);
    fields = await engine.fields(0);
    expect(valueOf(fields, 'total')).toBe('25');
    expect(valueOf(fields, 'double')).toBe('50');
  });

  it('holds a value as typed while its field shows it in its format', async () => {
    await opened();
    await engine.showFieldValues([value('price', '1234.5')]);
    expect(valueOf(await engine.fields(0), 'price')).toBe('1234.5');
  });
});

describe('the bake', () => {
  it('writes the values as typed, drawn in their format, and the calculations into read-only fields', async () => {
    await opened();
    const doc = PdfLiveChanges.load();
    const made = PdfChangeset.apply(doc, [
      PdfChange.fill(value('qty', '4')),
      PdfChange.fill(value('price', '1234.5')),
    ]);
    if (!made.ok) throw new Error(made.refusal);
    const baked = await engine.bake(PdfLiveChanges.encode(doc));
    if (!baked.ok) throw new Error(baked.refusal);
    expect(baked.fieldsLost).toBe(0);
    const text = new TextDecoder('latin1').decode(baked.bytes);
    expect(text).toContain('$1,234.50');
    const reopened = await engine.open(baked.bytes);
    if (!reopened.ok) throw new Error('the bake did not open');
    const fields = await engine.fields(0);
    expect(valueOf(fields, 'price')).toBe('1234.5');
    expect(valueOf(fields, 'total')).toBe('4938');
    expect(fields.find((field) => field.name === 'total')!.readOnly).toBe(true);
  });
});

// building-fields.md "Tab order and calculation order": the calculated fields in the order they calculate; an order
// set first, the values shown reckoned again in it, and a bake writing it as the form's CO.
describe('the calculation order', () => {
  const setOrder = async (order: readonly string[] | null) => {
    const result = await engine.open(scriptedPdf());
    if (!result.ok) throw new Error('the fixture did not open');
    const names = result.pages.map(({ name }) => name);
    await engine.arrangePages(names, {}, { calculationOrder: order });
    return names;
  };

  it('lists the file’s own calculated fields in its order', async () => {
    await opened();
    logged.length = 0;
    const order = await engine.calculationOrder();
    expect(order.map(({ name }) => name)).toEqual(['double', 'total', 'broken']);
    expect(order[1]!.calculation).toEqual({ kind: 'simple', fn: 'PRD', fields: ['qty', 'price'] });
    expect(logged).toContain('[pdf] calculation-order count=3 set=no');
  });

  it('puts an order set first and reckons the values shown again in it', async () => {
    await setOrder(null);
    await engine.showFieldValues([value('qty', '3')]);
    expect(valueOf(await engine.fields(0), 'double')).toBe('50');
    await setOrder(['total', 'double']);
    await engine.showFieldValues([value('qty', '3')]);
    expect(valueOf(await engine.fields(0), 'double')).toBe('75');
    expect((await engine.calculationOrder()).map(({ name }) => name)).toEqual([
      'total',
      'double',
      'broken',
    ]);
  });

  it('reckons the values shown again when only the order changes', async () => {
    const names = await setOrder(null);
    await engine.showFieldValues([value('qty', '3')]);
    expect(valueOf(await engine.fields(0), 'double')).toBe('50');
    await engine.arrangePages(names, {}, { calculationOrder: ['total', 'double'] });
    expect(valueOf(await engine.fields(0), 'double')).toBe('75');
  });

  it('is written by a bake as the form’s CO', async () => {
    await opened();
    const doc = PdfLiveChanges.load();
    PdfChange.apply(doc, PdfChange.setCalculationOrder(null, ['total', 'double'])!);
    logged.length = 0;
    const baked = await engine.bake(PdfLiveChanges.encode(doc));
    if (!baked.ok) throw new Error(baked.refusal);
    expect(logged).toContain('[pdf] calculation-order-written count=3');
    const reopened = await engine.open(baked.bytes);
    if (!reopened.ok) throw new Error('the bake did not open');
    expect((await engine.calculationOrder()).map(({ name }) => name)).toEqual([
      'total',
      'double',
      'broken',
    ]);
  });
});
