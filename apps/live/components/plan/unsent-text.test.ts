import { describe, expect, it } from 'vitest';
import { createUnsentTexts, unsentClipboardText } from './unsent-text';

// docs/specs/026-plan/plan-board.md "Open an item": text typed in the panel and not yet saved is kept when the card goes.

describe('createUnsentTexts', () => {
  it('keeps what each field has unsent, the newest per field, and forgets a field once it is sent', () => {
    const unsent = createUnsentTexts();
    unsent.note('title', 'Title', 'Half a ti');
    unsent.note('title', 'Title', 'Half a title');
    unsent.note('comment', 'Comment', 'A thought');
    unsent.note('label', 'Label', 'urgent');
    unsent.note('label', 'Label', null);
    unsent.note('blank', 'Checklist item', '   ');
    expect(unsent.take()).toEqual([
      { label: 'Title', text: 'Half a title' },
      { label: 'Comment', text: 'A thought' },
    ]);
  });

  it('is discarded once taken, so no field sends to the gone card, until a card opens again', () => {
    const unsent = createUnsentTexts();
    expect(unsent.discarded()).toBe(false);
    unsent.take();
    expect(unsent.discarded()).toBe(true);
    unsent.note('title', 'Title', 'late');
    unsent.reset();
    expect(unsent.discarded()).toBe(false);
    expect(unsent.take()).toEqual([]);
  });
});

describe('unsentClipboardText', () => {
  it('copies one piece as it is, and many each under its field name', () => {
    expect(unsentClipboardText([{ label: 'Comment', text: 'A thought' }])).toBe('A thought');
    expect(
      unsentClipboardText([
        { label: 'Title', text: 'Ship it' },
        { label: 'Description', text: 'Line one\nLine two' },
      ]),
    ).toBe('Title:\nShip it\n\nDescription:\nLine one\nLine two');
  });
});
