// @vitest-environment jsdom
// docs/specs/035-pdf-documents/redaction-and-protection.md "Redaction codes": the sets on the left, the chosen set's
// codes ticked on the right, Use codes; sets and codes made, changed and deleted in place, each refusal said.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PDF_OVERLAY_TEXT_MAX_CHARS,
  type RedactionCodeSetPatch,
  type RedactionCodeSetRecord,
} from '@livedoc/pdf-documents';

const api = vi.hoisted(() => ({
  apiListRedactionCodeSets: vi.fn(),
  apiCreateRedactionCodeSet: vi.fn(),
  apiUpdateRedactionCodeSet: vi.fn(),
  apiDeleteRedactionCodeSet: vi.fn(),
}));
vi.mock('@/lib/api/redaction-codes', () => api);

const { PdfRedactionCodesDialog } = await import('./PdfRedactionCodesDialog');
const { REDACTION_CODES_COPY, resetRedactionCodeSets } =
  await import('@/lib/pdf-document/redaction-code-sets');

const record = (id: string, name: string, codes: [string, string][]): RedactionCodeSetRecord => ({
  id,
  name,
  codes: codes.map(([code, meaning]) => ({ code, meaning })),
  createdAt: 1,
  updatedAt: 1,
});

let kept: RedactionCodeSetRecord[];

beforeEach(() => {
  resetRedactionCodeSets();
  kept = [
    record('codes-a', 'U.S. FOIA', [
      ['(b)(6)', 'Personal privacy'],
      ['(b)(7)(C)', 'Law enforcement privacy'],
    ]),
    record('codes-b', 'Ours', [['HR', '']]),
  ];
  api.apiListRedactionCodeSets.mockImplementation(async () => kept);
  api.apiCreateRedactionCodeSet.mockImplementation(
    async (_owner, input: RedactionCodeSetRecord) => {
      const made = { ...input, createdAt: 2, updatedAt: 2 };
      kept = [...kept, made];
      return made;
    },
  );
  api.apiUpdateRedactionCodeSet.mockImplementation(
    async (_owner, id: string, patch: RedactionCodeSetPatch) => {
      kept = kept.map((set) => (set.id === id ? { ...set, ...patch } : set));
      return kept.find((set) => set.id === id)!;
    },
  );
  api.apiDeleteRedactionCodeSet.mockImplementation(async (_owner, id: string) => {
    kept = kept.filter((set) => set.id !== id);
  });
});

afterEach(cleanup);

function open(onUse = vi.fn(), onClose = vi.fn()) {
  render(<PdfRedactionCodesDialog open ownerId="ada" onClose={onClose} onUse={onUse} />);
  return { onUse, onClose };
}

const codes = () => screen.getByRole('region', { name: /^Codes in / });
const shown = () => screen.findByRole('region', { name: /^Codes in / });

describe('PdfRedactionCodesDialog', () => {
  it('says it is reading, then lists the sets with the first chosen', async () => {
    let answer: (sets: RedactionCodeSetRecord[]) => void = () => {};
    api.apiListRedactionCodeSets.mockReturnValueOnce(new Promise((done) => (answer = done)));
    open();
    expect(screen.getByRole('status').textContent).toBe(REDACTION_CODES_COPY.reading);
    await act(async () => answer(kept));
    expect(screen.getByRole('button', { name: 'U.S. FOIA' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(within(codes()).getByText('Personal privacy')).toBeTruthy();
  });

  it('uses the ticked codes, in their set’s order, as overlay words', async () => {
    const { onUse, onClose } = open();
    const use = await screen.findByRole('button', { name: 'Use codes' });
    expect(use).toHaveProperty('disabled', true);
    fireEvent.click(within(codes()).getByRole('checkbox', { name: /\(b\)\(7\)\(C\)/ }));
    fireEvent.click(within(codes()).getByRole('checkbox', { name: /\(b\)\(6\)/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Use 2 codes' }));
    expect(onUse).toHaveBeenCalledWith('(b)(6), (b)(7)(C)');
    expect(onClose).toHaveBeenCalled();
  });

  it('ticks codes of one set at a time', async () => {
    open();
    fireEvent.click(within(await shown()).getByRole('checkbox', { name: /\(b\)\(6\)/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Ours' }));
    expect(screen.getByRole('button', { name: 'Use codes' })).toHaveProperty('disabled', true);
  });

  it('refuses codes too long for overlay text, said under them', async () => {
    kept = [
      record(
        'codes-a',
        'Long',
        Array.from({ length: 5 }, (_, n): [string, string] => [
          `${n}`.padEnd(PDF_OVERLAY_TEXT_MAX_CHARS / 4, 'x'),
          '',
        ]),
      ),
    ];
    open();
    for (const tick of within(await shown()).getAllByRole('checkbox')) fireEvent.click(tick);
    expect(screen.getByRole('alert').textContent).toBe(REDACTION_CODES_COPY.tooLong);
    expect(screen.getByRole('button', { name: 'Use 5 codes' })).toHaveProperty('disabled', true);
  });

  it('makes a set, chosen with no codes, and refuses one with no name', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'New set' }));
    const name = screen.getByLabelText('Set name');
    fireEvent.keyDown(name, { key: 'Enter' });
    expect(await screen.findByText(REDACTION_CODES_COPY.noName)).toBeTruthy();
    fireEvent.change(name, { target: { value: 'Legal' } });
    fireEvent.keyDown(name, { key: 'Enter' });
    await screen.findByRole('button', { name: 'Legal' });
    expect(api.apiCreateRedactionCodeSet).toHaveBeenCalledWith(
      'ada',
      expect.objectContaining({ name: 'Legal', codes: [] }),
    );
    // The set shows once it is kept, a moment before the form that made it closes.
    await waitFor(() => expect(screen.queryByText(REDACTION_CODES_COPY.noName)).toBeNull());
  });

  it('renames the chosen set, and Escape leaves it as it was', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Rename set' }));
    const name = screen.getByLabelText('Set name');
    fireEvent.change(name, { target: { value: 'FOIA' } });
    fireEvent.keyDown(name, { key: 'Escape' });
    expect(screen.queryByLabelText('Set name')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Rename set' }));
    fireEvent.change(screen.getByLabelText('Set name'), { target: { value: 'FOIA' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByRole('button', { name: 'FOIA' });
  });

  it('asks before deleting a set, then chooses the first left', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete set' }));
    const asked = screen.getByRole('group', { name: 'Delete the set U.S. FOIA and its codes?' });
    fireEvent.click(within(asked).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'U.S. FOIA' })).toBeNull());
    expect(screen.getByRole('button', { name: 'Ours' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('says so when no set is left', async () => {
    kept = [];
    open();
    expect(await screen.findByText(REDACTION_CODES_COPY.none)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Rename set' })).toHaveProperty('disabled', true);
  });

  it('makes a code last in its set, and refuses words it holds already', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'New code' }));
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: '(b)(6)' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(REDACTION_CODES_COPY.twice)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: '(b)(5)' } });
    fireEvent.change(screen.getByLabelText('Meaning'), { target: { value: 'Privileged' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await within(codes()).findByText('Privileged');
    expect(api.apiUpdateRedactionCodeSet).toHaveBeenLastCalledWith('ada', 'codes-a', {
      codes: [
        { code: '(b)(6)', meaning: 'Personal privacy' },
        { code: '(b)(7)(C)', meaning: 'Law enforcement privacy' },
        { code: '(b)(5)', meaning: 'Privileged' },
      ],
    });
  });

  it('refuses a code with no words', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'New code' }));
    fireEvent.keyDown(screen.getByLabelText('Code'), { key: 'Enter' });
    expect(await screen.findByText(REDACTION_CODES_COPY.noWords)).toBeTruthy();
  });

  it('edits a code on its row and deletes one, asked first', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit (b)(6)' }));
    fireEvent.change(screen.getByLabelText('Meaning'), { target: { value: 'Privacy' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await within(codes()).findByText('Privacy');
    fireEvent.click(screen.getByRole('button', { name: 'Delete (b)(7)(C)' }));
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Delete the code (b)(7)(C)?' })).getByRole(
        'button',
        { name: 'Delete' },
      ),
    );
    await waitFor(() => expect(within(codes()).queryByText('(b)(7)(C)')).toBeNull());
  });

  it('says a change that failed and reads the sets again', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete set' }));
    api.apiDeleteRedactionCodeSet.mockRejectedValueOnce(new Error('offline'));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText(REDACTION_CODES_COPY.failed)).toBeTruthy();
    await waitFor(() => expect(api.apiListRedactionCodeSets).toHaveBeenCalledTimes(2));
  });

  it('says a read that failed, and Try again reads them', async () => {
    api.apiListRedactionCodeSets.mockRejectedValueOnce(new Error('offline'));
    open();
    expect(await screen.findByText(REDACTION_CODES_COPY.readFailed)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByRole('button', { name: 'U.S. FOIA' });
  });
});
