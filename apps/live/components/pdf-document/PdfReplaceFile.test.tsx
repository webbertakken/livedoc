// @vitest-environment jsdom
// docs/specs/035-pdf-documents/files-print-and-sync.md "Replacing": the notice bar says the file is being replaced,
// with nothing to press; done, it says so with Previous versions and Dismiss; Editing's question on a signed file.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EDIT_ANYWAY_COPY } from '@/lib/pdf-document/pdf-edit-anyway';
import type { PdfFileReplacing } from '@/lib/pdf-document/usePdfReplaceFile';
import { PdfReplaceFile } from './PdfReplaceFile';

const replacing = (over: Partial<PdfFileReplacing> = {}): PdfFileReplacing => ({
  phase: null,
  invalidating: null,
  editAnyway: vi.fn(),
  keepSigned: vi.fn(),
  dismiss: vi.fn(),
  ...over,
});

describe('PdfReplaceFile', () => {
  it('draws nothing while nothing is replaced', () => {
    const { container } = render(
      <PdfReplaceFile replacing={replacing()} onPreviousVersions={vi.fn()} />,
    );
    expect(container.innerHTML).toBe('');
  });

  it('says the file is being replaced, politely, with nothing to press', () => {
    render(
      <PdfReplaceFile
        replacing={replacing({ phase: { kind: 'replacing', name: 'v2.pdf' } })}
        onPreviousVersions={vi.fn()}
      />,
    );
    expect(screen.getByRole('status').textContent).toContain('Replacing with v2.pdf…');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('says it is done, opens Previous versions, and dismisses', () => {
    const shown = replacing({ phase: { kind: 'replaced', name: 'v2.pdf' } });
    const onPreviousVersions = vi.fn();
    render(<PdfReplaceFile replacing={shown} onPreviousVersions={onPreviousVersions} />);
    expect(screen.getByRole('status').textContent).toContain(
      'Replaced with v2.pdf. The earlier file is in version history.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Previous versions' }));
    expect(onPreviousVersions).toHaveBeenCalled();
    expect(shown.dismiss).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(shown.dismiss).toHaveBeenCalledTimes(2);
  });

  it('asks Editing’s question on a signed file', () => {
    const asked = replacing({ invalidating: 'Signing invalidates 1 signature.' });
    render(<PdfReplaceFile replacing={asked} onPreviousVersions={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: EDIT_ANYWAY_COPY.action }));
    expect(asked.editAnyway).toHaveBeenCalled();
  });
});
