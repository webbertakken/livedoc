import { describe, expect, it } from 'vitest';
import { PDF_MODES } from './pdf-modes';

// editing-modes.md "Switching": the three modes on the switch, each built, Editing an Editor's to choose.
describe('PDF_MODES', () => {
  it('offers every mode, Editing among them', () => {
    expect(PDF_MODES.map((mode) => [mode.mode, mode.status])).toEqual([
      ['reviewing', 'built'],
      ['editing', 'built'],
      ['viewing', 'built'],
    ]);
  });
});
