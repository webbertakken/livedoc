// @vitest-environment jsdom
// docs/specs/035-pdf-documents/redaction-and-protection.md "Applying", "Keyboard and accessibility": "Checking…" while
// the engine applies; how many on how many pages, both ways and their consequences read before the buttons; how many
// remove more than was marked; Also remove hidden information ticked; focus on Cancel; each button its way.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { REDACT_APPLY_COPY as COPY } from '@/lib/pdf-document/pdf-redactions-apply';
import type { PdfRedactionsApplying, RedactPhase } from '@/lib/pdf-document/usePdfRedactionsApply';
import { PdfRedactionsApplyDialog } from './PdfRedactionsApplyDialog';

afterEach(cleanup);

function shown(phase: RedactPhase | null, widened = 0, over: Partial<PdfRedactionsApplying> = {}) {
  const applying: PdfRedactionsApplying = {
    phase,
    checked: phase === 'checking' ? null : { ok: true, applied: 14, pages: 6, widened, names: 0 },
    way: null,
    documentName: 'Lease',
    invalidating: null,
    editAnyway: vi.fn(),
    keepSigned: vi.fn(),
    apply: vi.fn(),
    cancel: vi.fn(),
    ...over,
  };
  render(<PdfRedactionsApplyDialog applying={applying} />);
  return applying;
}

describe('PdfRedactionsApplyDialog', () => {
  it('says it is checking while the engine applies', () => {
    shown('checking');
    expect(screen.getByRole('status').textContent).toBe(COPY.checking);
  });

  it('says what each way does before its buttons, focus on Cancel', () => {
    shown('choosing');
    expect(screen.getByText('Apply 14 redactions on 6 pages?')).toBeTruthy();
    expect(screen.getByText(COPY.copyNote('Lease'))).toBeTruthy();
    expect(screen.getByText(COPY.inPlaceNote)).toBeTruthy();
    expect(screen.getByText(COPY.copies)).toBeTruthy();
    expect(screen.queryByText(/more than was marked/)).toBeNull();
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: COPY.alsoHidden }).checked).toBe(
      true,
    );
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }));
  });

  it('says how many remove more than was marked', () => {
    shown('choosing', 2);
    expect(screen.getByText(COPY.widened(2))).toBeTruthy();
  });

  it('says how many names that repeat the marked text change, and nothing where none does', () => {
    shown('choosing', 0, { checked: { ok: true, applied: 14, pages: 6, widened: 0, names: 2 } });
    expect(screen.getByText(COPY.names(2))).toBeTruthy();
    cleanup();
    shown('choosing');
    expect(screen.queryByText(COPY.names(0))).toBeNull();
  });

  it('makes a redacted copy, or redacts this PDF, with the tick as it is', () => {
    const applying = shown('choosing');
    fireEvent.click(screen.getByRole('button', { name: COPY.copy }));
    expect(applying.apply).toHaveBeenLastCalledWith('copy', true);
    fireEvent.click(screen.getByRole('checkbox', { name: COPY.alsoHidden }));
    fireEvent.click(screen.getByRole('button', { name: COPY.inPlace }));
    expect(applying.apply).toHaveBeenLastCalledWith('in-place', false);
  });

  it('dims both ways while applying, the way chosen saying so', () => {
    shown('applying', 0, { way: 'in-place' });
    const busy = screen.getByRole<HTMLButtonElement>('button', { name: COPY.applying });
    expect(busy.disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: COPY.copy }).disabled).toBe(true);
  });

  it('asks Editing’s question first on a signed file, and shows nothing when closed', () => {
    const asked = shown(null, 0, { invalidating: 'This removes 1 signature.' });
    expect(screen.getByText('This removes 1 signature.')).toBeTruthy();
    expect(asked.apply).not.toHaveBeenCalled();
    cleanup();
    const { container } = render(
      <PdfRedactionsApplyDialog applying={{ ...asked, invalidating: null }} />,
    );
    expect(container.innerHTML).toBe('');
  });
});
