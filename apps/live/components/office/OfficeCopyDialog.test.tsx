// @vitest-environment jsdom

// docs/specs/034-text-documents/files-and-print.md "Make a copy": the Copy document dialog's name, folder and review
// choices, its primary while the copy is made, and a refusal said in the dialog.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OfficeCopyDialog, type OfficeCopyChoice } from './OfficeCopyDialog';

afterEach(cleanup);

function draw(props: Partial<Parameters<typeof OfficeCopyDialog>[0]> = {}) {
  const onCopy = vi.fn<(choice: OfficeCopyChoice) => void>();
  const onChange = vi.fn<() => void>();
  render(
    <OfficeCopyDialog
      open
      kind="text-document"
      documentName="Plan"
      folder={{ name: 'Reports', onChange }}
      offerReview
      offerShare={false}
      copying={false}
      failure={null}
      onCopy={onCopy}
      onClose={vi.fn()}
      {...props}
    />,
  );
  const dialog = screen.getByRole('dialog', { name: 'Copy document' });
  const name = dialog.querySelector<HTMLInputElement>('[data-office-copy-name]')!;
  const copy = () => fireEvent.click(screen.getByRole('button', { name: 'Make a copy' }));
  return { dialog, name, copy, onCopy, onChange };
}

describe('OfficeCopyDialog', () => {
  it('opens on "Copy of" the name, focused and selected', () => {
    const { name } = draw();
    expect(name.value).toBe('Copy of Plan');
    expect(document.activeElement).toBe(name);
    expect([name.selectionStart, name.selectionEnd]).toEqual([0, 'Copy of Plan'.length]);
  });

  it('copies with no comment or suggestion by default (Google’s)', () => {
    const { copy, onCopy } = draw();
    copy();
    expect(onCopy).toHaveBeenCalledExactlyOnceWith({
      name: 'Copy of Plan',
      review: { comments: false, resolved: false },
      share: false,
    });
  });

  it('offers resolved ones only while comments and suggestions are copied', () => {
    const { dialog, name, copy, onCopy } = draw();
    expect(dialog.querySelector('[data-office-copy-resolved]')).toBeNull();
    fireEvent.click(dialog.querySelector('[data-office-copy-comments]')!);
    fireEvent.click(dialog.querySelector('[data-office-copy-resolved]')!);
    fireEvent.change(name, { target: { value: 'Mine' } });
    copy();
    expect(onCopy).toHaveBeenLastCalledWith({
      name: 'Mine',
      review: { comments: true, resolved: true },
      share: false,
    });
    // Unticking the first leaves the second out, whatever it held.
    fireEvent.click(dialog.querySelector('[data-office-copy-comments]')!);
    expect(dialog.querySelector('[data-office-copy-resolved]')).toBeNull();
    copy();
    expect(onCopy).toHaveBeenLastCalledWith({
      name: 'Mine',
      review: { comments: false, resolved: false },
      share: false,
    });
  });

  // docs/specs/029-sheets/files-and-print.md "Copies, sharing and publishing" (D703): a spreadsheet holds no suggestion.
  it("names a spreadsheet's review choices Copy comments and Include resolved comments", () => {
    const { dialog, copy, onCopy } = draw({ kind: 'spreadsheet' });
    const comments = screen.getByRole('checkbox', { name: 'Copy comments' });
    fireEvent.click(comments);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Include resolved comments' }));
    expect(dialog.textContent).not.toContain('suggestion');
    copy();
    expect(onCopy).toHaveBeenLastCalledWith({
      name: 'Copy of Plan',
      review: { comments: true, resolved: true },
      share: false,
    });
  });

  // Share it with the same people: off by default (Google's), and only where offered.
  it('offers the owner Share it with the same people, off', () => {
    const { dialog, copy, onCopy } = draw({ offerShare: true });
    const share = dialog.querySelector<HTMLInputElement>('[data-office-copy-share]')!;
    expect(share.checked).toBe(false);
    expect(share.parentElement!.textContent).toBe('Share it with the same people');
    copy();
    expect(onCopy).toHaveBeenLastCalledWith(expect.objectContaining({ share: false }));
    fireEvent.click(share);
    copy();
    expect(onCopy).toHaveBeenLastCalledWith(expect.objectContaining({ share: true }));
  });

  it('offers no Share it with the same people where it is not the person’s to give', () => {
    const { dialog } = draw();
    expect(dialog.querySelector('[data-office-copy-share]')).toBeNull();
  });

  it('offers a Viewer no review choice', () => {
    const { dialog, copy, onCopy } = draw({ offerReview: false });
    expect(dialog.querySelector('[data-office-copy-comments]')).toBeNull();
    copy();
    expect(onCopy).toHaveBeenCalledExactlyOnceWith({
      name: 'Copy of Plan',
      review: null,
      share: false,
    });
  });

  it('names the folder and changes it with Change', () => {
    const { dialog, onChange } = draw();
    expect(dialog.querySelector('[data-office-copy-folder]')!.textContent).toContain('Reports');
    fireEvent.click(screen.getByRole('button', { name: 'Change folder, now Reports' }));
    expect(onChange).toHaveBeenCalledOnce();
  });

  it('has no folder row for a copy made in This Browser', () => {
    const { dialog } = draw({ folder: null });
    expect(dialog.querySelector('[data-office-copy-folder]')).toBeNull();
  });

  it('says it is making the copy, and cannot be pressed twice', () => {
    draw({ copying: true });
    const primary = screen.getByRole<HTMLButtonElement>('button', { name: 'Making a copy…' });
    expect(primary.disabled).toBe(true);
  });

  it('says a refusal in the dialog', () => {
    draw({ failure: 'The copy couldn’t be made. Try again.' });
    expect(screen.getByRole('alert').textContent).toBe('The copy couldn’t be made. Try again.');
  });
});

// docs/specs/035-pdf-documents/live-editing-and-storage.md "Copies, the Trash and versions": a PDF's copy offers Copy
// comments, and a signed file's says its signatures come with it.
describe('OfficeCopyDialog for a PDF', () => {
  it('offers Copy comments and Include resolved comments, and says what it keeps where told', () => {
    const { dialog, copy, onCopy } = draw({
      kind: 'pdf-document',
      note: 'The copy keeps the file’s signatures, and they stay valid.',
    });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Copy comments' }));
    expect(screen.getByRole('checkbox', { name: 'Include resolved comments' })).toBeTruthy();
    expect(dialog.querySelector('[data-office-copy-note]')?.textContent).toBe(
      'The copy keeps the file’s signatures, and they stay valid.',
    );
    copy();
    expect(onCopy).toHaveBeenLastCalledWith({
      name: 'Copy of Plan',
      review: { comments: true, resolved: false },
      share: false,
    });
    cleanup();
    expect(
      draw({ kind: 'pdf-document' }).dialog.querySelector('[data-office-copy-note]'),
    ).toBeNull();
  });
});
