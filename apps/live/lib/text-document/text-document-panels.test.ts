// docs/specs/034-text-documents/links-and-navigation.md "The outline", Its first state: with nothing remembered, the
// outline starts open on a window wider than a tablet (more than 1024 px), and closed on a narrower one.
import { describe, expect, it } from 'vitest';
import { OUTLINE_FIRST_OPEN_MIN_WIDTH, textDocumentFirstPanels } from './text-document-panels';

describe('textDocumentFirstPanels', () => {
  it('opens the outline on a window wider than a tablet, and nothing on a narrower one', () => {
    expect(OUTLINE_FIRST_OPEN_MIN_WIDTH).toBe(1025);
    expect(textDocumentFirstPanels(1280)).toEqual({ left: 'outline', right: null });
    expect(textDocumentFirstPanels(1025)).toEqual({ left: 'outline', right: null });
    expect(textDocumentFirstPanels(1024)).toEqual({ left: null, right: null });
    expect(textDocumentFirstPanels(390)).toEqual({ left: null, right: null });
  });
});
