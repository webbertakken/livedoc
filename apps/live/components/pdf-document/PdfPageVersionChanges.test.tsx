// @vitest-environment jsdom
// docs/specs/035-pdf-documents/version-history.md "Show changes"; editing-text.md "Together": on a version's page, the
// page ringed, a mark outlined and tinted, a text box tinted under its words, a field's places outlined, each in its
// writer's colour; the change gone to drawn stronger and scrolled to.
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Mark, type PageField, type PageMatrix, type TextBox } from '@livedoc/pdf-documents';
import type { PdfVersionChangesShown } from '@/lib/pdf-document/pdf-version-changes';
import { PdfPageVersionChanges } from './PdfPageVersionChanges';

afterEach(cleanup);

const MATRIX: PageMatrix = [1, 0, 0, -1, 0, 100];
const corners: TextBox['corners'] = [
  { x: 10, y: 10 },
  { x: 40, y: 10 },
  { x: 40, y: 20 },
  { x: 10, y: 20 },
];
const box = (fragments: number[], added?: string): TextBox => ({
  fragments,
  lines: [fragments],
  corners,
  angle: 0,
  text: 'Hello',
  runs: [{ text: 'Hello', look: fragments[0] ?? 0 }],
  readable: true,
  ...(added ? { added: { name: added } as TextBox['added'] } : {}),
});
const mark = (id: string) =>
  Mark.highlight({
    ...{ id, page: 'p:1', quads: [[10, 90, 50, 90, 10, 80, 50, 80]], text: 'words' },
    ...{ colour: '#fdf1a9', opacity: 1, author: 'Ada', createdAt: 1 },
  })!;
const field = (name: string, hidden = false): PageField =>
  ({ id: null, name, type: 'text', rect: [5, 5, 30, 15], value: '', on: null, hidden }) as never;

const shown = (over: Partial<PdfVersionChangesShown> = {}): PdfVersionChangesShown => ({
  marks: new Map([['m1', '#aa0000']]),
  markPlaces: new Map([['m1', { page: 'p:1', top: 90 }]]),
  boxes: new Map([
    ['p:1/o:4', '#00aa00'],
    ['p:1/n:added', '#00aa00'],
    ['p:2/o:4', '#00aa00'],
  ]),
  fields: new Map([
    ['city', '#0000bb'],
    ['hidden', '#0000bb'],
  ]),
  pages: new Map(),
  deleted: [],
  current: null,
  ...over,
});

function draw(changes: PdfVersionChangesShown) {
  const engine = {
    pageTextBoxes: vi.fn(async () => ({
      source: 'geometry' as const,
      cut: false,
      boxes: [box([4]), box([9]), box([], 'n:added')],
    })),
  };
  const drawn = render(
    <PdfPageVersionChanges
      shown={changes}
      engine={engine}
      index={0}
      name="p:1"
      matrix={MATRIX}
      width={100}
      height={100}
      marks={[mark('m1'), mark('m2')]}
      fields={[field('city'), field('town'), field('hidden', true)]}
      drawn
    />,
  );
  const at = (stop: string) =>
    drawn.container.querySelectorAll<SVGElement>(`[data-pdf-version-change="${stop}"]`);
  return { ...drawn, engine, at };
}

describe('PdfPageVersionChanges', () => {
  it("draws each change of the page in its writer's colour, and nothing else", async () => {
    const { at, container, engine } = draw(shown());
    expect(at('mark:m1')[0]!.getAttribute('stroke')).toBe('#aa0000');
    expect(at('mark:m1')[0]!.getAttribute('fill')).toBe('#aa0000');
    expect(at('mark:m2')).toHaveLength(0);
    expect(at('field:city')[0]!.getAttribute('fill')).toBe('none');
    expect(at('field:city')[0]!.getAttribute('stroke')).toBe('#0000bb');
    expect(at('field:hidden')).toHaveLength(0);
    await waitFor(() => expect(at('box:p:1/o:4')).toHaveLength(1));
    expect(at('box:p:1/o:4')[0]!.getAttribute('stroke')).toBe('none');
    expect(at('box:p:1/n:added')).toHaveLength(1);
    expect(engine.pageTextBoxes).toHaveBeenCalledWith(0, []);
    expect(container.querySelectorAll('[data-pdf-version-change]')).toHaveLength(4);
  });

  it('reads no text boxes where the page has none changed', () => {
    const { engine } = draw(shown({ boxes: new Map([['p:2/o:4', '#00aa00']]) }));
    expect(engine.pageTextBoxes).not.toHaveBeenCalled();
  });

  it('rings a page changed, and draws the change gone to stronger, scrolled to', () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    const { at } = draw(shown({ pages: new Map([['p:1', '#aa0000']]), current: 'mark:m1' }));
    expect(at('page:p:1')[0]!.getAttribute('stroke')).toBe('#aa0000');
    expect(at('mark:m1')[0]!.hasAttribute('data-pdf-version-change-current')).toBe(true);
    expect(at('mark:m1')[0]!.getAttribute('stroke-width')).toBe('4');
    expect(scrolled).toHaveBeenCalledWith({ block: 'center', inline: 'center' });
    cleanup();
    const page = draw(shown({ pages: new Map([['p:1', '#aa0000']]), current: 'page:p:1' }));
    expect(page.at('page:p:1')[0]!.getAttribute('stroke-width')).toBe('8');
  });
});
