// @vitest-environment jsdom
// docs/specs/034-text-documents/performance.md "Loaded on first use": a dialog that only confirms or reports mounts on
// its first opening and stays mounted.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const loads = vi.hoisted(() => ({ count: 0 }));
vi.mock('./OfficeDialog', () => {
  loads.count += 1;
  return {
    OfficeDialog: ({ open, title }: { open: boolean; title: string }) =>
      open ? <div role="dialog" aria-label={title} /> : <span data-testid="closed" />,
  };
});

import { OfficeDialogOnFirstUse } from './office-dialogs-on-first-use';

afterEach(cleanup);

describe('OfficeDialogOnFirstUse', () => {
  it('draws nothing until it first opens', () => {
    render(
      <OfficeDialogOnFirstUse open={false} onClose={() => {}} title="Print">
        x
      </OfficeDialogOnFirstUse>,
    );
    expect(screen.queryByTestId('closed')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens, then stays mounted closed, as the dialog itself closes', async () => {
    const { rerender } = render(
      <OfficeDialogOnFirstUse open={false} onClose={() => {}} title="Print">
        x
      </OfficeDialogOnFirstUse>,
    );
    rerender(
      <OfficeDialogOnFirstUse open onClose={() => {}} title="Print">
        x
      </OfficeDialogOnFirstUse>,
    );
    expect(await screen.findByRole('dialog', { name: 'Print' })).toBeTruthy();
    rerender(
      <OfficeDialogOnFirstUse open={false} onClose={() => {}} title="Print">
        x
      </OfficeDialogOnFirstUse>,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('closed')).toBeTruthy();
  });
});
