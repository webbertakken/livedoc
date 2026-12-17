import { describe, expect, it } from 'vitest';
import type { TextBox, TextBoxLaidOut } from '@livedoc/pdf-documents';
import { PDF_TEXT_BOX_HOLD_MS, boxHeldOf, textBoxWireName } from './pdf-text-box-hold';

// editing-text.md "Together": a box typed in is its typist's, said as presence by its page and its name there.
describe('textBoxWireName', () => {
  it('names a box of the file by its first fragment, and an added box by its own name', () => {
    expect(textBoxWireName({ fragments: [12, 13] })).toBe('o:12');
    expect(
      textBoxWireName({ fragments: [], added: { name: 'n:7c9e' } } as unknown as TextBox),
    ).toBe('n:7c9e');
  });
});

describe('boxHeldOf', () => {
  const pages = [{ name: 'p:0' }, { name: 'p:4' }] as const;
  const box = { fragments: [12] } as unknown as TextBox;
  const at = { page: 1, box, start: 0, end: 0, laid: {} as TextBoxLaidOut };

  it('holds the caret’s box by its page name and its name there', () => {
    expect(boxHeldOf(at, 1_000, 1_000, pages)).toEqual({ page: 'p:4', name: 'o:12' });
  });

  it('holds it until PDF_TEXT_BOX_HOLD_MS passes without a key', () => {
    expect(boxHeldOf(at, 1_000, 1_000 + PDF_TEXT_BOX_HOLD_MS - 1, pages)).not.toBeNull();
    expect(boxHeldOf(at, 1_000, 1_000 + PDF_TEXT_BOX_HOLD_MS, pages)).toBeNull();
  });

  it('holds nothing with no caret, no key, or a page the file lacks', () => {
    expect(boxHeldOf(null, 1_000, 1_000, pages)).toBeNull();
    expect(boxHeldOf(at, null, 1_000, pages)).toBeNull();
    expect(boxHeldOf({ ...at, page: 2 }, 1_000, 1_000, pages)).toBeNull();
    expect(boxHeldOf(at, 1_000, 1_000, null)).toBeNull();
  });
});
