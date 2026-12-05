// @vitest-environment jsdom
// docs/specs/035-pdf-documents/signing.md "The signatures panel": a signed version opens over the whole window, a
// modal named by its bar, Back to now (or Escape on the bar) closing it and giving focus back; the version's own keys
// never reach the surface behind it.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { anyModalOpen } from '@/lib/modal-guard';
import type { PdfVersion } from '@/lib/pdf-document/pdf-version';
import { PdfSignedVersionView } from './PdfSignedVersionView';

const version = {} as PdfVersion;
const LINE = 'Signed by Ada Lovelace · 21 Nov 2026, 14:02 · Read only';

function opened(onBack = vi.fn(), behind = vi.fn()) {
  const view = render(
    <div onKeyDown={behind}>
      <button type="button">View signed version</button>
      <PdfSignedVersionView shown={{ version, line: LINE }} onBack={onBack}>
        {(given) => (
          <div data-testid="version" data-given={String(given === version)}>
            <button type="button">Inside</button>
          </div>
        )}
      </PdfSignedVersionView>
    </div>,
  );
  return { ...view, onBack, behind };
}

describe('a signed version over the window', () => {
  it('is a modal named by its bar, saying whose version it is, with the version under it', () => {
    opened();
    const dialog = screen.getByRole('dialog', { name: 'Signed version' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.textContent).toContain(LINE);
    expect(screen.getByTestId('version').dataset.given).toBe('true');
    expect(anyModalOpen()).toBe(true);
  });

  it('starts focus on Back to now, which closes it', () => {
    const { onBack } = opened();
    const back = screen.getByRole('button', { name: 'Back to now' });
    expect(document.activeElement).toBe(back);
    fireEvent.click(back);
    expect(onBack).toHaveBeenCalledOnce();
  });

  it('closes on Escape on its bar, never on Escape inside the version', () => {
    const { onBack } = opened();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Inside' }), { key: 'Escape' });
    expect(onBack).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Back to now' }), { key: 'Escape' });
    expect(onBack).toHaveBeenCalledOnce();
  });

  it('keeps the version’s keys from the surface behind it', () => {
    const { behind } = opened();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Inside' }), { key: 'v' });
    expect(behind).not.toHaveBeenCalled();
  });

  it('gives focus back to what opened it, and the modal guard its count, once closed', () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    const view = render(
      <PdfSignedVersionView shown={{ version, line: LINE }} onBack={() => {}}>
        {() => null}
      </PdfSignedVersionView>,
    );
    view.rerender(
      <PdfSignedVersionView shown={null} onBack={() => {}}>
        {() => null}
      </PdfSignedVersionView>,
    );
    expect(document.activeElement).toBe(opener);
    expect(screen.queryByRole('dialog')).toBeNull();
    opener.remove();
  });

  it('shows nothing while no version is shown', () => {
    render(
      <PdfSignedVersionView shown={null} onBack={() => {}}>
        {() => <p>never</p>}
      </PdfSignedVersionView>,
    );
    expect(screen.queryByText('never')).toBeNull();
  });
});
