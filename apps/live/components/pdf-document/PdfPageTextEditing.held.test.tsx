// @vitest-environment jsdom
import { act, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PdfPeerTyping } from '@/lib/pdf-document/pdf-presence-held';
import { PDF_PRESENCE_FRESH_MS } from '@/lib/pdf-document/pdf-presence-store';
import { PdfPageTextEditing } from './PdfPageTextEditing';
import { box, editsOf, laidOf, MATRIX, press, shown, WORDS } from './PdfPageTextEditing.testing';

const logged = vi.hoisted(() => ({ debugLog: vi.fn() }));
vi.mock('@/lib/debug-log', () => logged);
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/hooks/ui/useConfirm', () => ({ useConfirm: () => async () => true }));

// editing-text.md "Together": a box someone types in is theirs while they type. Outlined in their colour with their
// name, it takes no caret, no Enter, no drag from its edge and no keys from the others; assistive technology hears it
// unavailable, and who is typing.

const ADA: PdfPeerTyping = { id: 'ada', name: 'Ada', color: '#2563eb', box: 'o:3' };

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
  logged.debugLog.mockClear();
});

describe('a text box another person types in', () => {
  it('is outlined in their colour, with their name over it', async () => {
    const { view, outline } = await shown([box(3), box(9)], editsOf(), laidOf(WORDS), [ADA]);
    expect(outline(3).getAttribute('data-pdf-text-box-taken')).toBe('ada');
    expect(outline(3).style.stroke).toBe('rgb(37, 99, 235)');
    expect(outline(9).getAttribute('data-pdf-text-box-taken')).toBeNull();
    const tag = view.container.querySelector('[data-pdf-peer-typing="3"]');
    expect(tag?.getAttribute('data-pdf-peer')).toBe('ada');
    expect(tag?.textContent).toBe('Ada');
  });

  it('is a text field unavailable, described by who is typing in it', async () => {
    const { outline } = await shown([box(3)], editsOf(), laidOf(WORDS), [ADA]);
    expect(outline(3).getAttribute('role')).toBe('textbox');
    expect(outline(3).getAttribute('aria-disabled')).toBe('true');
    expect(outline(3).getAttribute('aria-description')).toBe('Ada is typing here.');
  });

  it('takes no caret at a press, and says so in the log', async () => {
    const { engine, field, outline } = await shown([box(3)], editsOf(), laidOf(WORDS), [ADA]);
    await press(outline(3), 121, 702);
    expect(engine.layTextBox).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(field);
    expect(logged.debugLog).toHaveBeenCalledWith('[pdf] text-box-held page=3');
  });

  it('opens at no Enter, takes no keys that move or delete it, and has no edge to drag', async () => {
    const { view, engine, edits, outline } = await shown([box(3)], editsOf(), laidOf(WORDS), [ADA]);
    fireEvent.keyDown(outline(3), { key: 'Enter' });
    fireEvent.keyDown(outline(3), { key: 'Delete' });
    fireEvent.keyDown(outline(3), { key: 'ArrowLeft' });
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(engine.layTextBox).not.toHaveBeenCalled();
    expect(edits.restyle).not.toHaveBeenCalled();
    expect(edits.rewrite).not.toHaveBeenCalled();
    expect(view.container.querySelector('[data-pdf-text-box-edge="3"]')).toBeNull();
  });

  it('takes a caret again once they let go', async () => {
    const { view, engine, edits, field, outline } = await shown(
      [box(3)],
      editsOf(),
      laidOf(WORDS),
      [ADA],
    );
    view.rerender(
      <PdfPageTextEditing
        engine={engine}
        index={2}
        drawn
        editing
        edits={edits}
        matrix={MATRIX}
        width={612}
        height={792}
        gap={24}
        peerTyping={[]}
      />,
    );
    expect(outline(3).getAttribute('aria-disabled')).toBeNull();
    await press(outline(3), 121, 702);
    expect(engine.layTextBox).toHaveBeenCalled();
    expect(document.activeElement).toBe(field);
  });
});

describe('the name over a box typed in', () => {
  it('shows for PDF_PRESENCE_FRESH_MS, and again while the pointer is over the box', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { view, outline } = await shown([box(3)], editsOf(), laidOf(WORDS), [ADA]);
      act(() => {
        vi.advanceTimersByTime(PDF_PRESENCE_FRESH_MS);
      });
      expect(view.container.querySelector('[data-pdf-peer-typing="3"]')?.textContent).toBe('');
      fireEvent.pointerEnter(outline(3));
      expect(view.container.querySelector('[data-pdf-peer-typing="3"]')?.textContent).toBe('Ada');
      fireEvent.pointerLeave(outline(3));
      expect(view.container.querySelector('[data-pdf-peer-typing="3"]')?.textContent).toBe('');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('a text box this person types in', () => {
  it('is held again at each key and each text put in with the caret there', async () => {
    const { field, outline, edits } = await shown([box(3)]);
    await press(outline(3), 121, 702);
    const keyed = vi.spyOn(edits.caret, 'keyed');
    fireEvent.keyDown(field, { key: 'ArrowRight' });
    fireEvent.change(field, { target: { value: 'aaX bb cc' } });
    expect(keyed).toHaveBeenCalledTimes(2);
    expect(edits.caret.keyedAt()).not.toBeNull();
  });
});
