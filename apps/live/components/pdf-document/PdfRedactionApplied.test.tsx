// @vitest-environment jsdom
// docs/specs/035-pdf-documents/redaction-and-protection.md "A redaction mark": hovering a redaction mark draws it as it
// will look applied, its fill over what it covers and its overlay words over that.
import { act, render, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Mark, PageName, RedactionLook, type PageMatrix } from '@livedoc/pdf-documents';
import { usePdfRedactionHover } from '@/lib/pdf-document/usePdfRedactionHover';
import { PdfRedactionApplied } from './PdfRedactionApplied';

const IDENTITY: PageMatrix = [1, 0, 0, -1, 0, 792];
const redaction = (over: Record<string, unknown> = {}) =>
  Mark.redaction({
    id: 'r1',
    page: PageName.ofObject(1),
    quads: [Mark.quadOf([100, 100, 300, 140])],
    text: 'Ada',
    colour: '#d93025',
    opacity: 1,
    author: 'Ada',
    createdAt: 0,
    ...RedactionLook.first(),
    ...over,
  })!;

describe('PdfRedactionApplied', () => {
  it('fills each box in its fill and sets its overlay words over it', () => {
    const mark = redaction({ overlay: RedactionLook.overlay('Exemption 6')! });
    const { container } = render(
      <PdfRedactionApplied matrix={IDENTITY} width={612} height={792} mark={mark} />,
    );
    const fill = container.querySelector('polygon')!;
    expect(fill.getAttribute('fill')).toBe('#000000');
    expect(fill.getAttribute('points')).toBe('100,652 300,652 300,692 100,692');
    const words = container.querySelector('text')!;
    expect(words.textContent).toBe('Exemption 6');
    expect(words.parentElement!.getAttribute('fill')).toBe('#ffffff');
  });

  it('sets the overlay words in their font', () => {
    const overlay = { ...RedactionLook.overlay('Exemption 6')!, font: 'Roboto' };
    const { container } = render(
      <PdfRedactionApplied
        matrix={IDENTITY}
        width={612}
        height={792}
        mark={redaction({ overlay })}
      />,
    );
    expect(container.querySelector('g')!.getAttribute('font-family')).toBe(
      '"Roboto", Helvetica, Arial, sans-serif',
    );
  });

  it('draws nothing over a mark of no fill and no overlay', () => {
    const { fill: _none, ...bare } = redaction();
    const { container } = render(
      <PdfRedactionApplied matrix={IDENTITY} width={612} height={792} mark={bare as never} />,
    );
    expect(container.querySelectorAll('polygon, text')).toHaveLength(0);
  });
});

describe('usePdfRedactionHover', () => {
  it('holds the redaction mark under the pointer, and none once it leaves', () => {
    const mark = redaction();
    const highlight = Mark.highlight({ ...mark, id: 'h1', colour: '#ffeb3b' })!;
    const hook = renderHook(() => usePdfRedactionHover([highlight, mark]));
    act(() => hook.result.current.move({ x: 200, y: 120 }));
    expect(hook.result.current.hovered).toBe(mark);
    act(() => hook.result.current.move({ x: 50, y: 50 }));
    expect(hook.result.current.hovered).toBeNull();
    act(() => hook.result.current.move({ x: 200, y: 120 }));
    act(() => hook.result.current.move(null));
    expect(hook.result.current.hovered).toBeNull();
  });
});
