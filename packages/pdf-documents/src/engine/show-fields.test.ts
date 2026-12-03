// fields.md "What a file's fields are" (comb, length), "Filling" (a value filled shows on the page for everyone, drawn
// by the file's own form; a value taken back shows the stored file's; a value the field does not take is not shown),
// "A password field takes no value in LiveDoc".
import { beforeAll, describe, expect, it } from 'vitest';
import type { PageBitmap, PdfEngine, PdfOpened } from '../engine-contract';
import type { FieldValue } from '../field-value';
import type { PageField } from '../file-field';
import { PageView } from '../page-view';
import { combPdf, fillablePdf, formPdf, readerWasm, textPdf } from '../testing/fixtures';
import { createPdfEngine } from './index';

let engine: PdfEngine;
const logged: string[] = [];

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm(), log: (line) => logged.push(line) });
});

const opened = (result: PdfOpened) => {
  if (!result.ok) throw new Error('the fixture did not open');
  return result.pages;
};
const value = (field: string, given: string | readonly string[]): FieldValue => ({
  field,
  value: given,
  by: 'Ada',
  at: 1,
});
const named = (fields: readonly PageField[], name: string, onValue = '') =>
  fields.find((field) => field.name === name && field.onValue === onValue)!;

/** How many pixels of a box of the page (page points: left, bottom, right, top) are not paper. */
function inkIn(bitmap: PageBitmap, [left, bottom, right, top]: readonly number[]): number {
  const from = PageView.toView(bitmap.toView, { x: left!, y: top! });
  const to = PageView.toView(bitmap.toView, { x: right!, y: bottom! });
  let ink = 0;
  for (let y = Math.round(from.y); y < Math.round(to.y); y += 1)
    for (let x = Math.round(from.x); x < Math.round(to.x); x += 1) {
      const at = (y * bitmap.width + x) * 4;
      if (bitmap.rgba[at]! < 200) ink += 1;
    }
  return ink;
}
const TOWN = [72, 660, 272, 680];

describe('reading a field’s length', () => {
  it('reads a comb field and a field’s most characters', async () => {
    opened(await engine.open(combPdf()));
    const fields = await engine.fields(0);
    expect(named(fields, 'postcode')).toMatchObject({ comb: true, maxLength: 6 });
    expect(named(fields, 'town')).toMatchObject({ comb: false, maxLength: 12 });
  });

  it('reads no length where the file gives none', async () => {
    opened(await engine.open(formPdf()));
    expect(named(await engine.fields(0), 'applicant.city')).toMatchObject({
      comb: false,
      maxLength: 0,
    });
  });
});

describe('showing the values filled', () => {
  it('draws a value into its field, and the stored one again once it is taken back', async () => {
    opened(await engine.open(combPdf()));
    const before = inkIn((await engine.drawPage(0, 1))!, TOWN);
    expect(await engine.showFieldValues([value('town', 'Amsterdam')])).toBe(0);
    expect(named(await engine.fields(0), 'town').value).toBe('Amsterdam');
    expect(inkIn((await engine.drawPage(0, 1))!, TOWN)).toBeGreaterThan(before);
    expect(await engine.showFieldValues([])).toBe(0);
    expect(named(await engine.fields(0), 'town').value).toBe('Delft');
    expect(inkIn((await engine.drawPage(0, 1))!, TOWN)).toBe(before);
  });

  it('sets every type a person fills', async () => {
    opened(await engine.open(formPdf()));
    const refused = await engine.showFieldValues([
      value('applicant.city', 'Leiden'),
      value('agree', 'Off'),
      value('colour', 'red'),
      value('country', 'Option 3'),
      value('languages', ['Option 2']),
    ]);
    expect(refused).toBe(0);
    const fields = await engine.fields(0);
    expect(named(fields, 'applicant.city').value).toBe('Leiden');
    expect(named(fields, 'agree', 'Yes').on).toBe(false);
    expect(named(fields, 'colour', 'red').on).toBe(true);
    expect(named(fields, 'colour', 'blue').on).toBe(false);
    expect(named(fields, 'country').value).toBe('Option 3');
    expect(named(fields, 'languages').options.map((option) => option.chosen)).toEqual([
      false,
      true,
      false,
    ]);
    expect(logged.at(-1)).toBe('[pdf] field-values-shown count=5 refused=0');
  });

  it('takes a value of one’s own into a dropdown that takes one', async () => {
    opened(await engine.open(formPdf()));
    expect(await engine.showFieldValues([value('country', 'Narnia')])).toBe(0);
    expect(named(await engine.fields(0), 'country').value).toBe('Narnia');
  });

  it('turns a tick box back on, and gives every field its stored value back', async () => {
    opened(await engine.open(formPdf()));
    await engine.showFieldValues([value('agree', 'Off'), value('colour', 'red')]);
    await engine.showFieldValues([value('agree', 'Yes')]);
    const fields = await engine.fields(0);
    expect(named(fields, 'agree', 'Yes').on).toBe(true);
    expect(named(fields, 'colour', 'blue').on).toBe(true);
    expect(named(fields, 'colour', 'red').on).toBe(false);
  });

  it('shows none of a value the file’s field does not take', async () => {
    opened(await engine.open(formPdf()));
    const refused = await engine.showFieldValues([
      value('no.such.field', 'x'),
      value('notes', 'read-only'),
      value('signature', 'Ada'),
      value('send', 'pressed'),
      value('secret', 'hunter3'),
      value('country', ['two', 'values']),
      value('colour', 'green'),
      value('languages', 'not a list'),
    ]);
    expect(refused).toBe(8);
    const fields = await engine.fields(0);
    expect(named(fields, 'notes').value).toBe('Line one');
    expect(named(fields, 'colour', 'blue').on).toBe(true);
    expect(named(fields, 'languages').options.map((option) => option.chosen)).toEqual([
      true,
      false,
      true,
    ]);
  });

  it('refuses a value past the field’s length, and shows the stored one in place of one before it', async () => {
    opened(await engine.open(combPdf()));
    await engine.showFieldValues([value('town', 'Leiden')]);
    expect(await engine.showFieldValues([value('town', 'Rotterdam Zuid')])).toBe(1);
    expect(named(await engine.fields(0), 'town').value).toBe('Delft');
  });

  it('leaves a list given none or several options as stored: the reader draws one chosen', async () => {
    opened(await engine.open(formPdf()));
    expect(await engine.showFieldValues([value('languages', ['Option 2', 'Option 3'])])).toBe(1);
    expect(await engine.showFieldValues([value('languages', [])])).toBe(1);
    expect(
      named(await engine.fields(0), 'languages').options.map((option) => option.chosen),
    ).toEqual([true, false, true]);
  });

  it('refuses a list’s value of one’s own', async () => {
    opened(await engine.open(formPdf()));
    // A list takes no value of its own: only its options.
    expect(await engine.showFieldValues([value('languages', ['Narnia'])])).toBe(1);
  });

  it('shows another file as it is stored', async () => {
    opened(await engine.open(combPdf()));
    await engine.showFieldValues([value('town', 'Leiden')]);
    opened(await engine.open(combPdf()));
    expect(named(await engine.fields(0), 'town').value).toBe('Delft');
  });

  it('refuses every value for a file with no form', async () => {
    opened(await engine.open(await textPdf(1)));
    expect(await engine.showFieldValues([value('town', 'Leiden')])).toBe(1);
  });

  it('draws the values for a person’s layers too', async () => {
    opened(await engine.open(combPdf()));
    const before = inkIn((await engine.drawPage(0, 1, 0, []))!, TOWN);
    await engine.showFieldValues([value('town', 'Amsterdam')]);
    const after = inkIn((await engine.drawPage(0, 1, 0, []))!, TOWN);
    expect(after).toBeGreaterThan(before);
    expect(after).toBe(inkIn((await engine.drawPage(0, 1))!, TOWN));
  });
});

describe('a form as people fill it', () => {
  const NAME = [180, 695, 420, 715];
  const AGREE = [180, 515, 196, 531];
  const LARGE = [260, 475, 276, 491];
  const COUNTRY = [180, 435, 330, 455];
  const NOTES = [180, 600, 420, 655];

  it('draws each value filled in its field: words, a tick, a radio button and a choice', async () => {
    opened(await engine.open(fillablePdf()));
    const before = (await engine.drawPage(0, 1))!;
    const refused = await engine.showFieldValues([
      value('name', 'Ada Lovelace'),
      value('agree', 'Yes'),
      value('size', 'Large'),
      value('country', 'Norway'),
      value('postcode', '2611AB'),
      value('notes', 'First line\nSecond line'),
    ]);
    expect(refused).toBe(0);
    const after = (await engine.drawPage(0, 1))!;
    for (const box of [NAME, NOTES, AGREE, LARGE, COUNTRY])
      expect(inkIn(after, box), box.join(' ')).toBeGreaterThan(inkIn(before, box));
    const fields = await engine.fields(0);
    expect(named(fields, 'notes').value).toBe('First line\nSecond line');
    expect(named(fields, 'size', 'Large').on).toBe(true);
    expect(named(fields, 'size', 'Small').on).toBe(false);
  });
});
