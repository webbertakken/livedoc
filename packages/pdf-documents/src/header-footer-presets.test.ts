// document-tools.md "Presets": a preset is a set's settings given a name; what a set holds of its document is never
// in one; what is sent is read by the set's own parser, its name trimmed and bounded; names are unique, case aside.
import { describe, expect, it } from 'vitest';
import type { HeaderFooterSet } from './header-footer';
import { HeaderFooterPresets } from './header-footer-presets';
import { PDF_HEADER_PRESET_NAME_MAX_CHARS } from './limits';

const ID = 'preset-0b6c2d1e-3f4a-4b5c-8d6e-7f8091a2b3c4';

const set: HeaderFooterSet = {
  boxes: { footerCentre: 'Page <<page>> of <<pages>>' },
  evenBoxes: { headerLeft: '<<name>>' },
  numbers: { style: 'i', start: 3 },
  font: 'Arimo',
  size: 10,
  colour: '#112233',
  underline: true,
  margins: [36, 36, 72, 72],
  pages: { from: 2, only: 'odd', notFirst: true },
  date: '2026-12-20',
  dateFormat: 'd mmmm yyyy',
  name: 'Annual report',
  title: 'Report',
  added: 1,
};

const settings = HeaderFooterPresets.of(set);

describe('HeaderFooterPresets', () => {
  it('keeps a set’s settings and none of what its document gave it', () => {
    expect(settings).not.toHaveProperty('date');
    expect(settings).not.toHaveProperty('name');
    expect(settings).not.toHaveProperty('title');
    expect(settings).not.toHaveProperty('added');
    expect(settings.boxes).toEqual(set.boxes);
    expect(settings.numbers).toEqual({ style: 'i', start: 3 });
  });

  it('makes a set from a preset with what its document gives it now', () => {
    const now = { date: '2027-01-02', name: 'Lease', title: '', added: 9 };
    expect(HeaderFooterPresets.set(settings, now)).toEqual({ ...set, ...now });
  });

  it('reads a preset to make, its name trimmed, its settings as a set’s', () => {
    const read = HeaderFooterPresets.input({ id: ID, name: '  Report footer ', settings });
    expect(read).toEqual({ ok: true, value: { id: ID, name: 'Report footer', settings } });
  });

  it('drops what of a document the settings were sent with', () => {
    const read = HeaderFooterPresets.input({ id: ID, name: 'A', settings: set });
    expect(read.ok && read.value.settings).toEqual(settings);
  });

  it('refuses an id that is no preset’s, a name empty or too long, and settings no set’s', () => {
    const refused = { ok: false, refusal: 'header_footer_preset_invalid' };
    const long = 'x'.repeat(PDF_HEADER_PRESET_NAME_MAX_CHARS + 1);
    for (const sent of [
      null,
      { id: 'codes-1', name: 'A', settings },
      { id: ID, name: '  ', settings },
      { id: ID, name: long, settings },
      { id: ID, name: 'A', settings: { ...settings, boxes: {}, evenBoxes: undefined } },
      { id: ID, name: 'A', settings: { ...settings, size: 500 } },
      { id: ID, name: 'A', settings: [] },
    ])
      expect(HeaderFooterPresets.input(sent)).toEqual(refused);
  });

  it('reads kept settings back, and none where what is kept is no set’s', () => {
    expect(HeaderFooterPresets.kept(JSON.parse(JSON.stringify(settings)))).toEqual(settings);
    expect(HeaderFooterPresets.kept({ boxes: 'x' })).toBeNull();
  });

  it('mints ids it reads as a preset’s', () => {
    expect(HeaderFooterPresets.isId(HeaderFooterPresets.freshId())).toBe(true);
    expect(HeaderFooterPresets.isId('preset-x')).toBe(false);
  });

  it('finds a name taken, case and spaces aside', () => {
    const presets = [{ name: 'Report footer' }];
    expect(HeaderFooterPresets.named(presets, ' report FOOTER ')).toBe(true);
    expect(HeaderFooterPresets.named(presets, 'Other')).toBe(false);
    expect(HeaderFooterPresets.name('  x ')).toBe('x');
  });
});
