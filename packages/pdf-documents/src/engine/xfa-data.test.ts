// fields.md "XFA": an XFA form's data is kept untouched, and removed only where a bake writes a field a value that
// would contradict it, logged `[pdf] xfa-removed`; saving.md "Addition or rewrite": a rewrite keeps it.
import { beforeAll, describe, expect, it } from 'vitest';
import type { BakeResult, PdfEngine, PdfOpened } from '../engine-contract';
import { PdfLiveChanges } from '../live-changes';
import { PdfChange, PdfChangeset } from '../pdf-change';
import { readerWasm, xfaFieldsPdf } from '../testing/fixtures';
import { createPdfEngine } from './index';

let engine: PdfEngine;
const logged: string[] = [];

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm(), log: (line) => logged.push(line) });
});

const opened = (result: PdfOpened) => {
  if (!result.ok) throw new Error('the fixture did not open');
  return result;
};
const baked = (result: BakeResult) => {
  if (!result.ok) throw new Error(result.refusal);
  return result;
};
const fill = (field: string, value: string) =>
  PdfChange.fill({ field, value, by: 'Ada', at: Date.UTC(2026, 11, 4) });

/** The file given, opened and baked with the changes; what the bake logged, and the form of the file written. */
async function bakeOf(stored: Uint8Array<ArrayBuffer>, changes: readonly PdfChange[]) {
  opened(await engine.open(stored));
  const doc = PdfLiveChanges.load();
  const made = PdfChangeset.apply(doc, changes);
  if (!made.ok) throw new Error(made.refusal);
  logged.length = 0;
  const result = baked(await engine.bake(PdfLiveChanges.encode(doc)));
  const log = [...logged];
  const written = opened(await engine.open(result.bytes));
  return { result, log, form: written.document.form, fields: await engine.fields(0) };
}

const startsWith = (bytes: Uint8Array, prefix: Uint8Array) =>
  bytes.length >= prefix.length && prefix.every((byte, at) => bytes[at] === byte);

describe('an XFA form’s data at the bake', () => {
  it.each([
    ['held in the catalogue', false],
    ['an object of its own', true],
  ])(
    'is removed where a field is filled with a value other than its own, the AcroForm %s',
    async (_, apart) => {
      const stored = xfaFieldsPdf(apart);
      const { result, log, form, fields } = await bakeOf(stored, [fill('name', 'Grace')]);
      expect(result.kind).toBe('addition');
      expect(startsWith(result.bytes, stored)).toBe(true);
      expect(form).toBe('fields');
      expect(fields.find((field) => field.name === 'name')!.value).toBe('Grace');
      expect(log).toContain('[pdf] xfa-removed');
    },
  );

  it('is kept where the value filled is the field’s own', async () => {
    const { form, log } = await bakeOf(xfaFieldsPdf(), [fill('name', 'Ada')]);
    expect(form).toBe('xfa');
    expect(log).not.toContain('[pdf] xfa-removed');
  });

  it('is kept where nothing is written into a field, a page turned and the file rewritten', async () => {
    const pages = opened(await engine.open(xfaFieldsPdf())).pages;
    const { result, form, log } = await bakeOf(xfaFieldsPdf(), [
      PdfChange.turnPage(pages[0]!.name, null, 90)!,
      fill('no.such.field', 'x'),
    ]);
    expect(result).toMatchObject({ kind: 'rewrite', fieldsLost: 1 });
    expect(form).toBe('xfa');
    expect(log).not.toContain('[pdf] xfa-removed');
  });
});
