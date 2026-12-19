// @vitest-environment jsdom
// docs/specs/035-pdf-documents/objects.md "Named places": the Places tab, its keys, Add place, Rename and Delete.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PageName, type NamedPlace, type PlaceId } from '@livedoc/pdf-documents';
import type { PdfPlaceEditing } from '@/lib/pdf-document/usePdfPlaceEditing';
import type { PdfPlaces } from '@/lib/pdf-document/usePdfPlaces';
import { PLACES_COPY, PdfPlacesList } from './PdfPlacesList';

const PAGES = [
  { name: PageName.ofObject(1), label: 'i' },
  { name: PageName.ofObject(2), label: null },
];
const LISTED: NamedPlace[] = [
  { id: 'f:intro', name: 'Intro', page: PAGES[0]!.name, at: null },
  { id: 'n:a', name: 'Middle', page: PAGES[1]!.name, at: [1, 2] },
  { id: 'n:b', name: 'Last', page: PAGES[1]!.name, at: null },
];
const ready = (listed = LISTED, cut = false): PdfPlaces => ({ phase: 'ready', listed, cut });

function show(places: PdfPlaces, editing: PdfPlaceEditing | null = null) {
  const onGo = vi.fn();
  const view = render(
    <PdfPlacesList places={places} pages={PAGES} editing={editing} onGo={onGo} />,
  );
  return { ...view, onGo };
}

function editing(overrides: Partial<PdfPlaceEditing> = {}): PdfPlaceEditing {
  return {
    add: vi.fn(async () => null),
    rename: vi.fn(() => null),
    remove: vi.fn(),
    ...overrides,
  };
}

const options = () => screen.getAllByRole('option');

describe('the Places tab', () => {
  it('says what it is doing, and what there is not', () => {
    show({ phase: 'reading', listed: [], cut: false });
    expect(screen.getByRole('status').textContent).toBe(PLACES_COPY.reading);
  });

  it('says where the places could not be read, or that there are none', () => {
    const { unmount } = show({ phase: 'failed', listed: [], cut: false });
    expect(screen.getByRole('alert').textContent).toBe(PLACES_COPY.failed);
    unmount();
    show(ready([]));
    expect(screen.getByText(PLACES_COPY.none)).toBeTruthy();
  });

  it('lists each place’s name over its page, and says where the file holds more', () => {
    show(ready(LISTED, true));
    expect(options().map((option) => option.getAttribute('aria-label'))).toEqual([
      'Intro, Page i',
      'Middle, Page 2',
      'Last, Page 2',
    ]);
    expect(screen.getByText(PLACES_COPY.cut)).toBeTruthy();
  });

  it('goes to a place pressed, or chosen with Enter', () => {
    const { onGo } = show(ready());
    fireEvent.click(options()[1]!);
    expect(onGo).toHaveBeenCalledWith(LISTED[1]);
    fireEvent.keyDown(options()[0]!, { key: 'Enter' });
    expect(onGo).toHaveBeenCalledWith(LISTED[0]);
  });

  it('takes one Tab stop, and moves with the arrows, Home and End', () => {
    show(ready());
    const stops = () => options().map((option) => option.tabIndex);
    expect(stops()).toEqual([0, -1, -1]);
    fireEvent.keyDown(options()[0]!, { key: 'ArrowDown' });
    expect(stops()).toEqual([-1, 0, -1]);
    fireEvent.keyDown(options()[1]!, { key: 'End' });
    expect(stops()).toEqual([-1, -1, 0]);
    fireEvent.keyDown(options()[2]!, { key: 'Home' });
    expect(stops()).toEqual([0, -1, -1]);
    fireEvent.keyDown(options()[0]!, { key: 'ArrowUp' });
    expect(stops()).toEqual([0, -1, -1]);
  });

  it('offers no change outside Editing: no Add place, and F2 and Delete do nothing', () => {
    show(ready());
    expect(screen.queryByText(PLACES_COPY.add)).toBeNull();
    fireEvent.keyDown(options()[0]!, { key: 'F2' });
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});

describe('the Places tab in Editing', () => {
  it('renames with F2: Enter applies, and the name the editing answers is shown under a refusal', () => {
    const rename = vi.fn((_id: PlaceId, typed: string) =>
      typed === 'Last' ? 'Another place has this name.' : null,
    );
    show(ready(), editing({ rename }));
    fireEvent.keyDown(options()[0]!, { key: 'F2' });
    const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Place name' });
    expect(field.value).toBe('Intro');
    fireEvent.change(field, { target: { value: 'Last' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(screen.getByRole('alert').textContent).toBe('Another place has this name.');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(field, { target: { value: 'Opening' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(rename).toHaveBeenLastCalledWith('f:intro', 'Opening');
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('puts the name back with Escape, and applies it on leaving the field', () => {
    const rename = vi.fn(() => null);
    show(ready(), editing({ rename }));
    fireEvent.keyDown(options()[1]!, { key: 'F2' });
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });
    expect(rename).not.toHaveBeenCalled();
    expect(screen.queryByRole('textbox')).toBeNull();
    fireEvent.keyDown(options()[0]!, { key: 'F2' });
    fireEvent.blur(screen.getByRole('textbox'));
    expect(rename).toHaveBeenCalledWith('f:intro', 'Intro');
  });

  it('gives focus back to the renamed place, unless another place was focused meanwhile', async () => {
    show(ready(), editing());
    act(() => options()[1]!.focus());
    fireEvent.keyDown(options()[1]!, { key: 'F2' });
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });
    await act(() => new Promise((done) => requestAnimationFrame(() => done(null))));
    expect(document.activeElement).toBe(options()[1]);

    fireEvent.keyDown(options()[1]!, { key: 'F2' });
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });
    act(() => options()[2]!.focus());
    await act(() => new Promise((done) => requestAnimationFrame(() => done(null))));
    expect(document.activeElement).toBe(options()[2]);
  });

  it('deletes the place focused with Delete', () => {
    const remove = vi.fn();
    show(ready(), editing({ remove }));
    fireEvent.keyDown(options()[1]!, { key: 'ArrowDown' });
    fireEvent.keyDown(options()[1]!, { key: 'Delete' });
    expect(remove).toHaveBeenCalledWith('n:a');
  });

  it('opens a place’s menu from its button or Shift+F10, to rename or delete it', () => {
    const remove = vi.fn();
    const { container } = show(ready(), editing({ remove }));
    fireEvent.click(container.querySelectorAll('[data-pdf-place-more]')[1]!);
    fireEvent.click(screen.getByRole('menuitem', { name: /Delete/ }));
    expect(remove).toHaveBeenCalledWith('n:a');
    fireEvent.keyDown(options()[0]!, { key: 'F10', shiftKey: true });
    fireEvent.click(screen.getByRole('menuitem', { name: /Rename/ }));
    expect(screen.getByRole('textbox', { name: 'Place name' })).toBeTruthy();
  });

  it('adds a place, and opens its name to rename once it is listed', async () => {
    const add = vi.fn(async (): Promise<PlaceId | null> => 'n:new');
    const view = show(ready(), editing({ add }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: PLACES_COPY.add }));
    });
    expect(add).toHaveBeenCalled();
    const added: NamedPlace = { id: 'n:new', name: 'Place 1', page: PAGES[0]!.name, at: null };
    view.rerender(
      <PdfPlacesList
        places={ready([added, ...LISTED])}
        pages={PAGES}
        editing={editing({ add })}
        onGo={view.onGo}
      />,
    );
    const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Place name' });
    expect(field.value).toBe('Place 1');
  });
});
