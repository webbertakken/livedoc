import { describe, expect, it, vi } from 'vitest';
import { box } from '@/components/pdf-document/PdfPageTextEditing.testing';
import { PdfTextJoinChoice } from './pdf-text-join-choice';

// editing-text.md "Split and Join": ⇧-press or ⇧Enter takes a box in or out of the boxes to join, joined in the page's
// order of boxes.
const firsts = (choice: PdfTextJoinChoice) => choice.get()?.boxes.map((each) => each.fragments[0]);

describe('the boxes chosen to join', () => {
  it('takes a box in, and out again, in the page’s order, telling whoever listens', () => {
    const read = [box(4), box(9), box(1)];
    const choice = PdfTextJoinChoice.create();
    const listener = vi.fn();
    choice.subscribe(listener);
    choice.toggle(2, read[1]!, read);
    choice.toggle(2, read[0]!, read);
    expect(firsts(choice)).toEqual([4, 9]);
    choice.toggle(2, read[0]!, read);
    expect(firsts(choice)).toEqual([9]);
    choice.toggle(2, read[1]!, read);
    expect(choice.get()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(4);
  });

  it('starts afresh on another page, and empties', () => {
    const choice = PdfTextJoinChoice.create();
    choice.toggle(2, box(4), [box(4)]);
    const other = [box(1)];
    choice.toggle(5, other[0]!, other);
    expect(choice.get()).toEqual({ page: 5, boxes: other, read: other });
    choice.clear();
    expect(choice.get()).toBeNull();
    const listener = vi.fn();
    choice.subscribe(listener);
    choice.clear();
    expect(listener).not.toHaveBeenCalled();
  });

  it('keeps each chosen box as its page reads again, and leaves out one no longer there', () => {
    const read = [box(4), box(9)];
    const choice = PdfTextJoinChoice.create();
    choice.toggle(2, read[0]!, read);
    choice.toggle(2, read[1]!, read);
    choice.keep(5, []);
    expect(choice.get()?.boxes).toHaveLength(2);
    const again = [box(4)];
    choice.keep(2, again);
    expect(choice.get()?.boxes).toEqual(again);
    expect(choice.get()?.boxes[0]).toBe(again[0]);
    const listener = vi.fn();
    choice.subscribe(listener);
    choice.keep(2, again);
    expect(listener).not.toHaveBeenCalled();
    choice.keep(2, []);
    expect(choice.get()).toBeNull();
  });
});
