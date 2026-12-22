// @vitest-environment jsdom
// docs/specs/035-pdf-documents/opening.md "Passwords": a file that asks something says so in the notice bar, with
// Enter permissions password; the dialog lifts the limits for this person, or says the password didn't.
// reading-surface.md "Notices": one bar, its action, Dismiss for this open, the next notice shown then;
// opening.md "Damaged files": the repaired notice and its Details.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PdfPermissions } from '@livedoc/pdf-documents';
import { PdfFileNotices } from './PdfFileNotices';

const NO_COPY = { ...PdfPermissions.all(), copy: false };

function limits(liftLimits = vi.fn(async (_password: string) => false), permissions = NO_COPY) {
  const view = render(
    <PdfFileNotices permissions={permissions} liftLimits={liftLimits} repaired={false} canChange />,
  );
  return { liftLimits, view };
}

const enter = (password: string) => {
  fireEvent.change(screen.getByLabelText('Permissions password', { selector: 'input' }), {
    target: { value: password },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Enter' }));
};

describe('the limits notice', () => {
  it('says what the file asks, with Enter permissions password and Dismiss', () => {
    limits();
    const bar = screen.getByRole('status');
    expect(bar.textContent).toContain('This PDF limits what can be done with it.');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('says nothing for a file that asks nothing', () => {
    const { view } = limits(undefined, PdfPermissions.all());
    expect(view.container.innerHTML).toBe('');
  });
});

describe('the permissions password dialog', () => {
  it('lifts the limits with the right password, closing the dialog', async () => {
    const liftLimits = vi.fn(async () => true);
    limits(liftLimits);
    fireEvent.click(screen.getByRole('button', { name: 'Enter permissions password' }));
    expect(screen.getByRole('dialog', { name: 'Permissions password' }).textContent).toContain(
      "Its permissions password lifts this PDF's limits for you.",
    );
    const field = screen.getByLabelText('Permissions password', { selector: 'input' });
    expect(field.getAttribute('type')).toBe('password');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Enter' }).disabled).toBe(true);
    await act(async () => enter('owner'));
    expect(liftLimits).toHaveBeenCalledWith('owner');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says a password that lifts nothing, tied to the field, which keeps focus', async () => {
    limits();
    fireEvent.click(screen.getByRole('button', { name: 'Enter permissions password' }));
    await act(async () => enter('swordfish'));
    const said = screen.getByRole('alert');
    expect(said.textContent).toBe("That password didn't lift this PDF's limits.");
    const field = screen.getByLabelText<HTMLInputElement>('Permissions password', {
      selector: 'input',
    });
    expect(field.getAttribute('aria-describedby')).toBe(said.id);
    expect(document.activeElement).toBe(field);
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 'swordfish'.length]);
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('gives one password at a time, and closes on Cancel', async () => {
    let settle: (lifted: boolean) => void = () => {};
    const liftLimits = vi.fn(() => new Promise<boolean>((resolve) => (settle = resolve)));
    limits(liftLimits);
    fireEvent.click(screen.getByRole('button', { name: 'Enter permissions password' }));
    enter('owner');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Enter' }).disabled).toBe(true);
    fireEvent.submit(
      screen.getByLabelText('Permissions password', { selector: 'input' }).closest('form')!,
    );
    expect(liftLimits).toHaveBeenCalledTimes(1);
    await act(async () => settle(false));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('a repaired file', () => {
  const repaired = (canChange: boolean) =>
    render(
      <PdfFileNotices
        permissions={NO_COPY}
        liftLimits={async () => false}
        repaired
        canChange={canChange}
      />,
    );

  it('says so first, then the limits once dismissed', () => {
    repaired(true);
    expect(screen.getByRole('status').textContent).toContain(
      'This PDF was damaged. LiveDoc repaired it to show it; the file itself is unchanged. Changes to this PDF are saved as a repaired copy.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.getByRole('status').textContent).toContain(
      'This PDF limits what can be done with it.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('names what was rebuilt in Details, and how changes are saved where the mode can change it', () => {
    const changing = repaired(true);
    fireEvent.click(screen.getByRole('button', { name: 'Details' }));
    const dialog = screen.getByRole('dialog', { name: 'Repaired PDF' });
    expect(dialog.textContent).toContain(
      "LiveDoc rebuilt this PDF's index of where each part of the file lies",
    );
    expect(dialog.textContent).toContain('Changes are saved as a repaired copy');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    changing.unmount();
    repaired(false);
    expect(screen.getByRole('status').textContent).not.toContain('repaired copy');
    fireEvent.click(screen.getByRole('button', { name: 'Details' }));
    expect(screen.getByRole('dialog').textContent).not.toContain('repaired copy');
  });
});

// saving.md "Conformance claims": the notice, and Learn more saying what each standard is for and why a claim goes.
describe('a file that claims a conformance', () => {
  it('says what a change does, and why in Learn more', () => {
    render(
      <PdfFileNotices
        permissions={PdfPermissions.all()}
        liftLimits={async () => false}
        repaired={false}
        canChange
        claims={['PDF/A-2b']}
      />,
    );
    expect(screen.getByRole('status').textContent).toContain(
      'This PDF claims PDF/A-2b. Changing it removes the claim.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Learn more' }));
    const dialog = screen.getByRole('dialog', { name: 'Conformance claims' });
    expect(dialog.textContent).toContain('PDF/A is a standard for files kept in archives');
    expect(dialog.textContent).not.toContain('PDF/UA');
    expect(dialog.textContent).toContain('a changed PDF no longer claims to');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

// fields.md "A PDF with no fields": the no-fields notice, its Text taking the Text tool and letting the notice go.
describe('the no-fields notice', () => {
  it('says the PDF has no fields, and Text takes the Text tool', () => {
    const onTakeText = vi.fn();
    render(
      <PdfFileNotices
        permissions={PdfPermissions.all()}
        liftLimits={vi.fn(async () => false)}
        repaired={false}
        canChange
        noFields
        onTakeText={onTakeText}
      />,
    );
    expect(screen.getByRole('status').textContent).toContain(
      'This PDF has no fields. Use Text and Tick to fill it in.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Text' }));
    expect(onTakeText).toHaveBeenCalledOnce();
    expect(screen.queryByRole('status')).toBeNull();
  });
});

// scans.md "Knowing a scanned page": the scans notice, last in the queue, opens Recognise text.
describe('the scans notice', () => {
  it('says the pages are scans, after any other notice, and its action opens Recognise text', () => {
    const onRecognise = vi.fn();
    render(
      <PdfFileNotices
        permissions={NO_COPY}
        liftLimits={vi.fn()}
        repaired={false}
        canChange
        scans
        onRecognise={onRecognise}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.getByRole('status').textContent).toContain(
      'These pages are scans. Recognise their text to find and mark words.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Recognise text' }));
    expect(onRecognise).toHaveBeenCalled();
  });
});
