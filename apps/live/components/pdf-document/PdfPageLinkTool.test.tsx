// @vitest-environment jsdom
// docs/specs/035-pdf-documents/objects.md "Links": The Link tool. Every link of the page shows its rectangle; a drag
// from where no link is draws one, a press alone one of its usual size; a press on a link LiveDoc added opens its
// editor; a link of the file is shown, not changed.
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PageName,
  PDF_LINK_NEW_HEIGHT_PT,
  PDF_LINK_NEW_WIDTH_PT,
  type ObjectBounds,
  type PageLink,
  type PageMatrix,
} from '@livedoc/pdf-documents';
import type { Box } from '@/lib/office/popup-place';
import type { PdfAddedLink } from '@/lib/pdf-document/usePdfLinkEdits';
import type { PdfLinkPressed } from '@/lib/pdf-document/usePdfLinkTool';
import { PdfPageLinkTool } from './PdfPageLinkTool';

// The page shows at one CSS pixel a point, upright: page space's (x, y) shows at (x, 792 - y).
const UPRIGHT: PageMatrix = [1, 0, 0, -1, 0, 792];
const FILE_LINK: PageLink = {
  id: 'o:5',
  rect: [72, 600, 216, 618],
  target: { kind: 'address', address: 'https://example.com/' },
};
const ADDED: PdfAddedLink = {
  name: 'n:one',
  rect: [300, 100, 400, 120],
  to: { page: PageName.ofObject(9) },
  target: { kind: 'place', page: PageName.ofObject(9), x: null, y: null },
};

let restore: () => void;
beforeEach(() => {
  const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    right: 612,
    bottom: 792,
    width: 612,
    height: 792,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
  restore = () => spy.mockRestore();
});
afterEach(() => restore());

function draw() {
  const onDraw = vi.fn<(rect: ObjectBounds, anchor: Box) => void>();
  const onEdit = vi.fn<(pressed: PdfLinkPressed, anchor: Box) => void>();
  render(
    <PdfPageLinkTool
      matrix={UPRIGHT}
      width={612}
      height={792}
      fileLinks={[FILE_LINK]}
      added={[ADDED]}
      nameOf={(target) => (target.kind === 'place' ? 'Link to page 2' : 'Link to an address')}
      onDraw={onDraw}
      onEdit={onEdit}
    />,
  );
  const layer = document.querySelector<HTMLElement>('[data-pdf-link-tool]')!;
  return { onDraw, onEdit, layer };
}

describe('the Link tool over a page', () => {
  it('draws a rectangle with a drag, in page space, and hands on where it shows', () => {
    const { onDraw, layer } = draw();
    fireEvent.pointerDown(layer, { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(layer, { clientX: 250, clientY: 140, pointerId: 1 });
    expect(document.querySelector('[data-pdf-link-drawing]')).not.toBeNull();
    fireEvent.pointerUp(layer, { clientX: 250, clientY: 140, pointerId: 1 });
    const [rect, anchor] = onDraw.mock.calls[0]!;
    expect(rect).toEqual([100, 652, 250, 692]);
    expect(anchor.left).toBeCloseTo(100);
    expect(anchor.top).toBeCloseTo(100);
    expect(anchor.bottom).toBeCloseTo(140);
  });

  it('draws one of its usual size from a press alone', () => {
    const { onDraw, layer } = draw();
    fireEvent.pointerDown(layer, { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(layer, { clientX: 100, clientY: 100, pointerId: 1 });
    expect(onDraw).toHaveBeenCalledWith(
      [100, 692 - PDF_LINK_NEW_HEIGHT_PT, 100 + PDF_LINK_NEW_WIDTH_PT, 692],
      expect.anything(),
    );
  });

  it('draws nothing narrower than an object may be', () => {
    const { onDraw, layer } = draw();
    fireEvent.pointerDown(layer, { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(layer, { clientX: 300, clientY: 101, pointerId: 1 });
    fireEvent.pointerUp(layer, { clientX: 300, clientY: 101, pointerId: 1 });
    expect(onDraw).not.toHaveBeenCalled();
  });

  it('opens a link LiveDoc added on a press, named for editing it, and draws nothing', () => {
    const { onDraw, onEdit } = draw();
    const link = screen.getByRole('button', { name: 'Edit link to page 2' });
    fireEvent.pointerDown(link, { button: 0 });
    fireEvent.click(link);
    expect(onEdit).toHaveBeenCalledWith(
      { kind: 'added', link: ADDED },
      { left: 0, top: 0, bottom: 792 },
    );
    expect(onDraw).not.toHaveBeenCalled();
  });

  it('opens a link of the file on a press, by its name', () => {
    const { onDraw, onEdit } = draw();
    const link = screen.getByRole('button', { name: 'Edit link to an address' });
    fireEvent.pointerDown(link, { button: 0 });
    fireEvent.click(link);
    expect(onEdit).toHaveBeenCalledWith({ kind: 'file', link: FILE_LINK }, expect.anything());
    expect(onDraw).not.toHaveBeenCalled();
  });

  it('shows a link of the file it cannot name, and changes nothing on a press on it', () => {
    const onDraw = vi.fn();
    const onEdit = vi.fn();
    render(
      <PdfPageLinkTool
        matrix={UPRIGHT}
        width={612}
        height={792}
        fileLinks={[{ ...FILE_LINK, id: null }]}
        added={[]}
        nameOf={() => 'Link to an address'}
        onDraw={onDraw}
        onEdit={onEdit}
      />,
    );
    const outline = document.querySelector<HTMLElement>('[data-pdf-file-link-outline]')!;
    fireEvent.pointerDown(outline, { button: 0, clientX: 80, clientY: 180 });
    fireEvent.pointerUp(outline, { clientX: 80, clientY: 180 });
    expect(screen.queryByRole('button')).toBeNull();
    expect(onDraw).not.toHaveBeenCalled();
    expect(onEdit).not.toHaveBeenCalled();
  });
});
