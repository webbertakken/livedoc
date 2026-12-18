// @vitest-environment jsdom
import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PdfTextBoxSelection } from '@/lib/pdf-document/pdf-text-box-selection';
import { box, editsOf, laidOf, shown, WORDS } from './PdfPageTextEditing.testing';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/hooks/ui/useConfirm', () => ({ useConfirm: () => async () => true }));

// editing-text.md "Boxes as objects": Selected, Copy (a box stays selected while focus moves into the menus), Paste
// (the first box pasted is selected once it shows).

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
  document.body.replaceChildren();
});

describe('a selected text box', () => {
  it('is the box whose outline is focused, on its page', async () => {
    const edits = editsOf({ selection: PdfTextBoxSelection.create() });
    const { outline } = await shown([box(3), box(9)], edits, laidOf(WORDS));
    act(() => outline(9).focus());
    expect(edits.selection.get()).toMatchObject({ page: 2, box: { fragments: [9] } });
  });

  it('stays selected while focus moves into the menus, and goes as it moves elsewhere', async () => {
    const edits = editsOf({ selection: PdfTextBoxSelection.create() });
    const { outline } = await shown([box(3)], edits, laidOf(WORDS));
    const menubar = document.createElement('div');
    menubar.setAttribute('role', 'menubar');
    const item = document.createElement('button');
    menubar.append(item);
    const elsewhere = document.createElement('button');
    document.body.append(menubar, elsewhere);
    act(() => outline(3).focus());
    act(() => item.focus());
    expect(edits.selection.get()).not.toBeNull();
    act(() => outline(3).focus());
    act(() => elsewhere.focus());
    expect(edits.selection.get()).toBeNull();
  });

  it('is a box pasted onto the page, once it shows', async () => {
    const edits = editsOf({ selection: PdfTextBoxSelection.create() });
    edits.selection.select(2, '9');
    const { outline } = await shown([box(3), box(9)], edits, laidOf(WORDS));
    expect(document.activeElement).toBe(outline(9));
    expect(edits.selection.waiting()).toBeNull();
    expect(edits.selection.get()).toMatchObject({ page: 2 });
  });

  it('is never a box waiting on another page', async () => {
    const edits = editsOf({ selection: PdfTextBoxSelection.create() });
    edits.selection.select(5, '9');
    await shown([box(9)], edits, laidOf(WORDS));
    expect(edits.selection.waiting()).toEqual({ page: 5, name: '9' });
  });
});
