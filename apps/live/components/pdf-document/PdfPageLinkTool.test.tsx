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
import type { PdfLinkPressed } from '@/lib/pdf-document/pdf-link-changes';
import { PdfPageLinkTool } from './PdfPageLinkTool';

// The page shows at one CSS pixel a point, upright: page space's (x, y) shows at (x, 792 - y).
const UPRIGHT: PageMatrix = [1, 0, 0, -1, 0, 792];
const FILE_LINK: PageLink = {
  id: 'o:5',
  rect: [72, 600, 216, 618],
  target: { kind: 'address', address: 'https://example.com/' },
  ...{ look: null, locked: false, drawn: false },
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

function draw(selected: string | null = null) {
  const onDraw = vi.fn<(rect: ObjectBounds, anchor: Box) => void>();
  const onEdit = vi.fn<(pressed: PdfLinkPressed, anchor: Box) => void>();
  const onPlace =
    vi.fn<(pressed: PdfLinkPressed, rect: ObjectBounds, change: 'moved' | 'resized') => void>();
  const onRemove = vi.fn<(pressed: PdfLinkPressed) => void>();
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
      selected={selected}
      onPlace={onPlace}
      onRemove={onRemove}
    />,
  );
  const layer = document.querySelector<HTMLElement>('[data-pdf-link-tool]')!;
  return { onDraw, onEdit, onPlace, onRemove, layer };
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
    fireEvent.pointerDown(link, { button: 0, pointerId: 1 });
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
    fireEvent.pointerDown(link, { button: 0, pointerId: 1 });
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
        onPlace={vi.fn()}
        onRemove={vi.fn()}
      />,
    );
    const outline = document.querySelector<HTMLElement>('[data-pdf-file-link-outline]')!;
    fireEvent.pointerDown(outline, { button: 0, clientX: 80, clientY: 180, pointerId: 1 });
    fireEvent.pointerUp(outline, { clientX: 80, clientY: 180, pointerId: 1 });
    expect(screen.queryByRole('button')).toBeNull();
    expect(onDraw).not.toHaveBeenCalled();
    expect(onEdit).not.toHaveBeenCalled();
  });

  // objects.md "Links": Moving and resizing.
  it('moves a link with a drag, opening no editor, and hands on its rectangle in page space', () => {
    const { onEdit, onPlace } = draw();
    const link = screen.getByRole('button', { name: 'Edit link to page 2' });
    fireEvent.pointerDown(link, { button: 0, clientX: 350, clientY: 682, pointerId: 1 });
    fireEvent.pointerMove(link, { clientX: 360, clientY: 662, pointerId: 1 });
    fireEvent.pointerUp(link, { clientX: 360, clientY: 662, pointerId: 1 });
    fireEvent.click(link);
    expect(onPlace).toHaveBeenCalledWith(
      { kind: 'added', link: ADDED },
      [310, 120, 410, 140],
      'moved',
    );
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('resizes the selected link by a handle, and shows no handles on another', () => {
    const { onPlace } = draw(ADDED.name);
    const handles = document.querySelectorAll<HTMLElement>('[data-pdf-link-handle]');
    expect(handles).toHaveLength(8);
    const corner = document.querySelector<HTMLElement>('[data-pdf-link-handle="se"]')!;
    fireEvent.pointerDown(corner, { button: 0, clientX: 400, clientY: 692, pointerId: 1 });
    fireEvent.pointerMove(corner, { clientX: 450, clientY: 712, pointerId: 1 });
    fireEvent.pointerUp(corner, { clientX: 450, clientY: 712, pointerId: 1 });
    const [pressed, rect, change] = onPlace.mock.calls[0]!;
    expect(pressed).toEqual({ kind: 'added', link: ADDED });
    expect(rect.map((side) => Math.round(side * 1e6) / 1e6)).toEqual([300, 80, 450, 120]);
    expect(change).toBe('resized');
  });

  it('moves a focused link with the arrow keys, further with shift, and deletes it with Delete', () => {
    const { onPlace, onRemove } = draw();
    const link = screen.getByRole('button', { name: 'Edit link to page 2' });
    fireEvent.keyDown(link, { key: 'ArrowRight' });
    fireEvent.keyDown(link, { key: 'ArrowUp', shiftKey: true });
    expect(onPlace.mock.calls.map(([, rect]) => rect)).toEqual([
      [301, 100, 401, 120],
      [300, 110, 400, 130],
    ]);
    fireEvent.keyDown(link, { key: 'Delete' });
    expect(onRemove).toHaveBeenCalledWith({ kind: 'added', link: ADDED });
  });

  // objects.md "Links": Locked.
  it('names a locked link so, shows it no handles, never moves it, and opens it on a press', () => {
    const locked = { ...FILE_LINK, locked: true };
    const onPlace = vi.fn();
    const onEdit = vi.fn();
    render(
      <PdfPageLinkTool
        matrix={UPRIGHT}
        width={612}
        height={792}
        fileLinks={[locked]}
        added={[]}
        nameOf={() => 'Link to an address'}
        onDraw={vi.fn()}
        onEdit={onEdit}
        selected={FILE_LINK.id}
        onPlace={onPlace}
        onRemove={vi.fn()}
      />,
    );
    const link = screen.getByRole('button', { name: 'Link to an address, locked' });
    expect(document.querySelector('[data-pdf-link-handle]')).toBeNull();
    fireEvent.pointerDown(link, { button: 0, clientX: 100, clientY: 180, pointerId: 1 });
    fireEvent.pointerMove(link, { clientX: 140, clientY: 200, pointerId: 1 });
    fireEvent.pointerUp(link, { clientX: 140, clientY: 200, pointerId: 1 });
    fireEvent.keyDown(link, { key: 'ArrowRight' });
    expect(onPlace).not.toHaveBeenCalled();
    fireEvent.click(link);
    expect(onEdit).toHaveBeenCalledWith({ kind: 'file', link: locked }, expect.anything());
  });

  it('never moves a link of the file to an action, only opens it', () => {
    const onPlace = vi.fn();
    const onEdit = vi.fn();
    const action: PageLink = {
      id: 'o:9',
      rect: [72, 600, 216, 618],
      target: { kind: 'action', action: 'launch' },
      ...{ look: null, locked: false, drawn: false },
    };
    render(
      <PdfPageLinkTool
        matrix={UPRIGHT}
        width={612}
        height={792}
        fileLinks={[action]}
        added={[]}
        nameOf={() => 'Link to an action'}
        onDraw={vi.fn()}
        onEdit={onEdit}
        selected="o:9"
        onPlace={onPlace}
        onRemove={vi.fn()}
      />,
    );
    const link = screen.getByRole('button', { name: 'Edit link to an action' });
    expect(document.querySelectorAll('[data-pdf-link-handle]')).toHaveLength(0);
    fireEvent.pointerDown(link, { button: 0, clientX: 100, clientY: 180, pointerId: 1 });
    fireEvent.pointerMove(link, { clientX: 160, clientY: 180, pointerId: 1 });
    fireEvent.pointerUp(link, { clientX: 160, clientY: 180, pointerId: 1 });
    fireEvent.keyDown(link, { key: 'ArrowRight' });
    fireEvent.click(link);
    expect(onPlace).not.toHaveBeenCalled();
    expect(onEdit).toHaveBeenCalledTimes(1);
  });
});
