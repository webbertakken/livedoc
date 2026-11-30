// @vitest-environment jsdom
// docs/specs/029-sheets/files-and-print.md "Import" (D589, D590): the file first, then the Import Location (Insert New
// Sheet(s) first), a CSV's text options, and Import Data; how far it is and why it was refused.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { customSeparatorOk, importingNotice } from '@/lib/spreadsheet/import-words';
import { ImportFileDialog } from './ImportFileDialog';

function open(file: File | null, over: { busy?: string; problem?: string } = {}) {
  const onFile = vi.fn<(file: File) => void>();
  const onImport = vi.fn<(choice: unknown) => void>();
  const onClose = vi.fn<() => void>();
  render(
    <ImportFileDialog
      file={file}
      onFile={onFile}
      busy={over.busy ?? null}
      problem={over.problem ?? null}
      onImport={onImport}
      onClose={onClose}
    />,
  );
  return { onFile, onImport, onClose };
}

const importData = () => screen.getByRole('button', { name: 'Import Data' });

describe('ImportFileDialog', () => {
  it('asks for a file first, dropped or browsed, with Import Data off', () => {
    const { onFile } = open(null);
    expect(screen.getByRole('button', { name: /Drag a file here, or browse/ })).toBeTruthy();
    expect(importData().hasAttribute('disabled')).toBe(true);
    const file = new File(['a'], 'Q3.csv');
    fireEvent.drop(screen.getByRole('button', { name: /Drag a file here/ }), {
      dataTransfer: { files: [file], types: ['Files'] },
    });
    expect(onFile).toHaveBeenCalledWith(file);
  });

  it('imports a workbook into new sheets by default, with no text options', () => {
    const { onImport } = open(new File(['x'], 'Q3.xlsx'));
    expect(screen.getByText('Q3.xlsx')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Insert New Sheet(s)' })).toHaveProperty(
      'checked',
      true,
    );
    expect(screen.queryByRole('group', { name: 'Separator Type' })).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Replace Data at Selected Cell' }));
    fireEvent.click(importData());
    expect(onImport).toHaveBeenCalledWith({
      location: 'atSelectedCell',
      text: { split: 'detect', convert: true },
    });
  });

  it('takes a CSV’s separator and Convert, waiting for a custom one', () => {
    const { onImport } = open(new File(['x'], 'Q3.csv'));
    fireEvent.click(screen.getByRole('radio', { name: 'Custom' }));
    expect(importData().hasAttribute('disabled')).toBe(true);
    fireEvent.change(screen.getByRole('textbox', { name: 'Custom separator' }), {
      target: { value: '|' },
    });
    fireEvent.click(screen.getByRole('checkbox', { name: /Convert text/ }));
    fireEvent.click(importData());
    expect(onImport).toHaveBeenCalledWith({
      location: 'insertSheets',
      text: { split: { custom: '|' }, convert: false },
    });
  });

  it('says how far it is and why it was refused, the choices held while it runs', () => {
    open(new File(['x'], 'Q3.ods'), {
      busy: importingNotice('Q3', 0.42),
      problem: 'This file is damaged and could not be opened.',
    });
    expect(screen.getByRole('status').textContent).toBe('Importing “Q3”… 42%');
    expect(screen.getByRole('alert').textContent).toBe(
      'This file is damaged and could not be opened.',
    );
    expect(importData().hasAttribute('disabled')).toBe(true);
    expect(
      screen.getByRole('radio', { name: 'Replace Spreadsheet' }).hasAttribute('disabled'),
    ).toBe(false);
  });
});

describe('customSeparatorOk', () => {
  it('takes one character, never a quote or a line break (D590)', () => {
    expect(['|', ';', '😀'].map(customSeparatorOk)).toEqual([true, true, true]);
    expect(['', '||', '"', '\n'].map(customSeparatorOk)).toEqual([false, false, false, false]);
  });
});
