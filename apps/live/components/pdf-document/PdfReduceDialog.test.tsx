// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "Reducing's dialog": what takes the bytes, then the presets with what each
// does and costs, the first chosen; Reduce hands the preset over and waits; the result with Keep, or no smaller and
// nothing to keep; Editing's question first on a signed file.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FileSize, REDUCE_PRESET_SETTINGS } from '@livedoc/pdf-documents';
import { NOT_SMALLER } from '@/lib/pdf-document/pdf-reduce';
import type { PdfReducing, ReducePhase } from '@/lib/pdf-document/usePdfReduce';
import { PdfReduceDialog } from './PdfReduceDialog';

afterEach(cleanup);

const readSize = async () => FileSize.of(4_000, new Map([['pictures', 3_000]]));

function shown(phase: ReducePhase | null, over: Partial<PdfReducing> = {}) {
  const reducing: PdfReducing = {
    phase,
    result: null,
    invalidating: null,
    editAnyway: vi.fn(),
    keepSigned: vi.fn(),
    reduce: vi.fn(),
    keep: vi.fn(),
    cancel: vi.fn(),
    ...over,
  };
  render(<PdfReduceDialog reducing={reducing} readSize={readSize} />);
  return reducing;
}

describe('PdfReduceDialog', () => {
  it('shows what takes the bytes and the presets, and Reduce hands the one chosen over', async () => {
    const reducing = shown('choosing');
    expect(await screen.findByText('Pictures')).toBeTruthy();
    const light = screen.getByRole('radio', { name: /^Light/ });
    expect((light as HTMLInputElement).checked).toBe(true);
    expect(light.closest('label')!.textContent).toContain('Nothing you can see changes.');
    fireEvent.click(screen.getByRole('button', { name: 'Reduce' }));
    expect(reducing.reduce).toHaveBeenCalledWith(REDUCE_PRESET_SETTINGS.light);
  });

  it('lists Balanced with what it costs, and hands it over once chosen', async () => {
    const reducing = shown('choosing');
    const balanced = screen.getByRole('radio', { name: /^Balanced/ });
    expect(balanced.closest('label')!.textContent).toContain('Pictures may look softer close up.');
    fireEvent.click(balanced);
    fireEvent.click(screen.getByRole('button', { name: 'Reduce' }));
    expect(reducing.reduce).toHaveBeenCalledWith(REDUCE_PRESET_SETTINGS.balanced);
  });

  it('lists Smallest with what it costs', () => {
    shown('choosing');
    const smallest = screen.getByRole('radio', { name: /^Smallest/ });
    expect(smallest.closest('label')!.textContent).toContain('may stop working.');
  });

  // document-tools.md "Advanced": its choices open under it, set as Balanced's; Reduce hands them over.
  it('opens Advanced’s choices and hands them over', () => {
    const reducing = shown('choosing');
    expect(screen.queryByText('Colour pictures')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: /^Advanced/ }));
    const colour = screen.getByRole('group', { name: 'Colour pictures' });
    fireEvent.change(within(colour).getByRole('spinbutton'), { target: { value: '200' } });
    fireEvent.change(within(colour).getByRole('combobox', { name: 'Quality' }), {
      target: { value: 'low' },
    });
    fireEvent.click(screen.getByRole('checkbox', { name: /^Bookmarks/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Reduce' }));
    expect(reducing.reduce).toHaveBeenCalledWith({
      ...REDUCE_PRESET_SETTINGS.advanced,
      colour: { dpi: 200, quality: 'low' },
      discard: { ...REDUCE_PRESET_SETTINGS.advanced.discard, bookmarks: true },
    });
  });

  it('says a resolution out of bounds and stops Reduce', () => {
    const reducing = shown('choosing');
    fireEvent.click(screen.getByRole('radio', { name: /^Advanced/ }));
    const grey = screen.getByRole('group', { name: 'Grey pictures' });
    fireEvent.change(within(grey).getByRole('spinbutton'), { target: { value: '10' } });
    expect(within(grey).getByText('Between 72 and 600 dpi.')).toBeTruthy();
    const reduce = screen.getByRole<HTMLButtonElement>('button', { name: 'Reduce' });
    expect(reduce.disabled).toBe(true);
    fireEvent.click(reduce);
    expect(reducing.reduce).not.toHaveBeenCalled();
  });

  it('warns once Tags is ticked', () => {
    shown('choosing');
    fireEvent.click(screen.getByRole('radio', { name: /^Advanced/ }));
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: /^Tags/ }));
    expect(screen.getByRole('alert').textContent).toContain(
      'Screen readers lose the reading order',
    );
  });

  it('says Reducing… and waits while the rewrite is made', () => {
    shown('reducing');
    const primary = screen.getByRole<HTMLButtonElement>('button', { name: 'Reducing…' });
    expect(primary.disabled).toBe(true);
  });

  it('shows a smaller rewrite with Keep and Cancel', () => {
    const reducing = shown('smaller', { result: { before: 4_200_000, after: 1_100_000 } });
    expect(screen.getByRole('status').textContent).toBe('4.2 MB becomes 1.1 MB.');
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    expect(reducing.keep).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(reducing.cancel).toHaveBeenCalled();
  });

  it('waits while a kept rewrite is stored', () => {
    shown('keeping', { result: { before: 4_200_000, after: 1_100_000 } });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Keep' }).disabled).toBe(true);
  });

  it('says a rewrite is no smaller, with nothing to keep', () => {
    shown('not-smaller', { result: { before: 1_000, after: 1_200 } });
    expect(screen.getByRole('status').textContent).toBe(NOT_SMALLER);
    expect(screen.queryByRole('button', { name: 'Keep' })).toBeNull();
  });

  it('asks Edit anyway first on a signed file', () => {
    const sentence =
      'Editing will invalidate 1 signature. The signed version stays in version history.';
    const reducing = shown(null, { invalidating: sentence });
    expect(screen.getByRole('dialog', { name: 'Edit a signed PDF?' }).textContent).toContain(
      sentence,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Edit anyway' }));
    expect(reducing.editAnyway).toHaveBeenCalled();
  });

  it('shows nothing while closed', () => {
    shown(null);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
