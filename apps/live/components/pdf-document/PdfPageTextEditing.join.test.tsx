// @vitest-environment jsdom
import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PageClaims, PdfEngine, TextBox } from '@livedoc/pdf-documents';
import { PDF_TEXT_BOX_CHOSEN } from './PdfPageTextBoxes';
import { PdfPageTextEditing } from './PdfPageTextEditing';
import { box, editsOf, laidOf, MATRIX, press, shown, WORDS } from './PdfPageTextEditing.testing';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/hooks/ui/useConfirm', () => ({ useConfirm: () => vi.fn(async () => true) }));

// editing-text.md "Split and Join": ⇧-press or ⇧Enter takes a box in or out of the boxes to join, outlined as the
// caret's box is, the caret staying where it was; a press without ⇧ and Escape empty them; the caret leaves a box
// split or joined, as the page's boxes are read again.

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    width: 612,
    height: 792,
  } as DOMRect);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const chosenOf = (edits: ReturnType<typeof editsOf>) =>
  edits.join.get()?.boxes.map((each) => each.fragments[0]) ?? [];

describe('boxes chosen to join', () => {
  it('takes a box in and out at a ⇧-press, outlined and described, the caret staying in its box', async () => {
    const { outline, field, edits } = await shown([box(3), box(7)]);
    await press(outline(3), 121, 702);
    vi.useFakeTimers();
    act(() => {
      fireEvent.pointerDown(outline(7), { button: 0, shiftKey: true });
    });
    expect(chosenOf(edits)).toEqual([7]);
    expect(outline(7).getAttribute('data-pdf-text-box-chosen')).toBe('true');
    expect(outline(7).getAttribute('aria-description')).toBe(PDF_TEXT_BOX_CHOSEN);
    // The field's blur to the box pressed leaves the caret in its box; focus comes back to it.
    act(() => {
      fireEvent.blur(field);
    });
    act(() => {
      vi.runAllTimers();
    });
    expect(document.activeElement).toBe(field);
    expect(outline(3).getAttribute('data-pdf-text-box-held')).toBe('true');
    act(() => {
      fireEvent.pointerDown(outline(7), { button: 0, shiftKey: true });
    });
    expect(chosenOf(edits)).toEqual([]);
  });

  it('takes a box in at ⇧Enter, empties at Escape and at a press without ⇧', async () => {
    const { outline, edits } = await shown([box(3), box(7)]);
    act(() => {
      fireEvent.keyDown(outline(7), { key: 'Enter', shiftKey: true });
    });
    act(() => {
      fireEvent.keyDown(outline(3), { key: 'Enter', shiftKey: true });
    });
    expect(chosenOf(edits)).toEqual([3, 7]);
    act(() => {
      fireEvent.keyDown(outline(3), { key: 'Escape' });
    });
    expect(chosenOf(edits)).toEqual([]);
    act(() => {
      fireEvent.keyDown(outline(3), { key: 'Enter', shiftKey: true });
    });
    await press(outline(7), 121, 702);
    expect(chosenOf(edits)).toEqual([]);
  });

  it('empties the page’s choice on leaving Editing', async () => {
    const edits = editsOf();
    const { view, outline } = await shown([box(3)], edits);
    act(() => {
      fireEvent.keyDown(outline(3), { key: 'Enter', shiftKey: true });
    });
    view.rerender(
      <PdfPageTextEditing
        engine={{ pageTextBoxes: async () => null, layTextBox: async () => null }}
        index={2}
        drawn
        editing={false}
        edits={edits}
        matrix={MATRIX}
        width={612}
        height={792}
        gap={24}
      />,
    );
    expect(edits.join.get()).toBeNull();
  });
});

describe('a box split or joined', () => {
  it('reads the page again as its claims change, and the caret leaves the box no longer one of them', async () => {
    const whole: TextBox = { ...box(3), fragments: [3, 4], lines: [[3], [4]] };
    const engine: Pick<PdfEngine, 'pageTextBoxes' | 'layTextBox'> = {
      pageTextBoxes: vi.fn(async (_index: number, claims?: PageClaims) => ({
        source: 'geometry' as const,
        boxes: claims?.length ? [box(3), box(4)] : [whole],
        cut: false,
      })),
      layTextBox: vi.fn(async () => laidOf(WORDS)),
    };
    const edits = editsOf();
    const page = (claims: ReadonlyMap<number, PageClaims>) => (
      <PdfPageTextEditing
        engine={engine}
        index={2}
        drawn
        editing
        edits={{ ...edits, claims }}
        matrix={MATRIX}
        width={612}
        height={792}
        gap={24}
      />
    );
    const view = render(page(new Map()));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    const outline = (first: number) =>
      view.container.querySelector<SVGPolygonElement>(`[data-pdf-text-box="${first}"]`)!;
    await press(outline(3), 121, 702);
    expect(outline(3).getAttribute('data-pdf-text-box-held')).toBe('true');
    view.rerender(page(new Map([[2, [[[3]], [[4]]]]])));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(engine.pageTextBoxes).toHaveBeenLastCalledWith(2, [[[3]], [[4]]]);
    expect(outline(4)).not.toBeNull();
    expect(outline(3).getAttribute('data-pdf-text-box-held')).toBeNull();
    expect(edits.settle).toHaveBeenCalled();
  });
});
