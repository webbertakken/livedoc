// @vitest-environment jsdom
// docs/specs/035-pdf-documents/signing.md "Drawn signatures": Manage signatures lists kept signatures, then initials;
// Remove asks in place first; with none kept, Add signature…; a removal that fails says so.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import type { CustomStampRecord } from '@livedoc/pdf-documents';

const made = vi.hoisted(() => ({ removeSignature: vi.fn() }));
vi.mock('@/lib/pdf-document/make-signature', () => made);

const { ManageSignaturesDialog } = await import('./ManageSignaturesDialog');

const kept = (id: string, signing: 'signature' | 'initials') =>
  ({
    id,
    name: signing === 'signature' ? 'Signature' : 'Initials',
    category: signing === 'signature' ? 'Signatures' : 'Initials',
    picture: { key: id.padEnd(64, '0') as BlobKey, type: 'png', width: 8, height: 4 },
    natural: { width: 180, height: 60 },
    signing,
    createdAt: 1,
    updatedAt: 1,
  }) as CustomStampRecord;
const SIGNATURE = kept('a', 'signature');
const INITIALS = kept('b', 'initials');

const drawn = (stamps: CustomStampRecord[] = [SIGNATURE, INITIALS]) => {
  const props = { onClose: vi.fn(), onAdd: vi.fn() };
  render(
    <ManageSignaturesDialog open ownerId="ada" kept={stamps} pictures={new Map()} {...props} />,
  );
  return props;
};

beforeEach(() => {
  vi.clearAllMocks();
  made.removeSignature.mockResolvedValue({ ok: true });
});

describe('Manage signatures', () => {
  it('lists the kept signatures, then the kept initials', () => {
    drawn();
    const sections = screen.getAllByRole('region');
    expect(sections.map((section) => section.getAttribute('aria-label'))).toEqual([
      'Signatures',
      'Initials',
    ]);
  });

  it('asks in place before it removes one, and Cancel keeps it', async () => {
    drawn();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Initials 1' }));
    const asked = screen.getByRole('group', {
      name: 'Remove these initials? Initials already placed stay.',
    });
    fireEvent.click(asked.querySelector('button:last-child')!);
    expect(made.removeSignature).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Signature 1' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Remove' })));
    expect(made.removeSignature).toHaveBeenCalledWith('ada', SIGNATURE);
  });

  it('says so where a removal fails', async () => {
    made.removeSignature.mockResolvedValue({ ok: false, problem: 'Not removed.' });
    drawn();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Signature 1' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Remove' })));
    expect(screen.getByRole('alert').textContent).toBe('Not removed.');
  });

  it('offers Add signature… with none kept', () => {
    const { onAdd } = drawn([]);
    expect(screen.getByText('You keep no signatures yet.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add signature…' }));
    expect(onAdd).toHaveBeenCalledOnce();
  });
});
