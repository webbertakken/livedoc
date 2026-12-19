// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PdfInsertFromClipboard } from '@/lib/pdf-document/usePdfInsertFromClipboard';
import type { PdfPageInserts } from '@/lib/pdf-document/usePdfPageInserts';
import { PdfPageInsertDialogs } from './PdfPageInsertDialogs';

// docs/specs/035-pdf-documents/organising-pages.md "Inserting" (Blank page, From the clipboard), "Errors", "Keyboard
// and accessibility".

function insertsOf(over: Partial<PdfPageInserts> = {}): PdfPageInserts {
  return {
    actions: {},
    canInsert: true,
    askingBlank: null,
    invalidating: null,
    said: '',
    duplicate: vi.fn(),
    askBlank: vi.fn(),
    reverse: vi.fn(),
    insertBlank: vi.fn(),
    editAnyway: vi.fn(),
    cancel: vi.fn(),
    guard: vi.fn(),
    land: vi.fn(),
    ...over,
  };
}

function clipboardOf(over: Partial<PdfInsertFromClipboard> = {}): PdfInsertFromClipboard {
  return {
    actions: {},
    asking: { page: 2 },
    busy: false,
    problem: null,
    insert: vi.fn(async () => {}),
    cancel: vi.fn(),
    ...over,
  };
}

describe('PdfPageInsertDialogs', () => {
  it('asks where a blank page goes, after the page in view first', () => {
    const inserts = insertsOf({ askingBlank: { page: 2 } });
    render(<PdfPageInsertDialogs inserts={inserts} />);
    expect(screen.getByRole('dialog', { name: 'Insert a blank page' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'After page 3' })).toHaveProperty('checked', true);
    fireEvent.click(screen.getByRole('radio', { name: 'At the start' }));
    fireEvent.click(screen.getByRole('button', { name: 'Insert' }));
    expect(inserts.insertBlank).toHaveBeenCalledWith('start');
  });

  it('asks where the clipboard’s pages go, and inserts there', () => {
    const fromClipboard = clipboardOf();
    render(<PdfPageInsertDialogs inserts={insertsOf()} fromClipboard={fromClipboard} />);
    expect(screen.getByRole('dialog', { name: 'Insert from the clipboard' })).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Before page 3' }));
    fireEvent.click(screen.getByRole('button', { name: 'Insert' }));
    expect(fromClipboard.insert).toHaveBeenCalledWith('before');
  });

  it('waits while the clipboard is read, and says what stopped it as an alert', () => {
    const { rerender } = render(
      <PdfPageInsertDialogs inserts={insertsOf()} fromClipboard={clipboardOf({ busy: true })} />,
    );
    expect(screen.getByRole('button', { name: 'Inserting…' }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByRole('radio', { name: 'At the end' }).hasAttribute('disabled')).toBe(true);
    rerender(
      <PdfPageInsertDialogs
        inserts={insertsOf()}
        fromClipboard={clipboardOf({
          problem: 'The clipboard holds no picture or text to insert.',
        })}
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe(
      'The clipboard holds no picture or text to insert.',
    );
  });
});
