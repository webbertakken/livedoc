// @vitest-environment jsdom
// docs/specs/035-pdf-documents/fields.md "Filling" (remembered entries): Forget All Entries empties this person's
// entries kept in this browser, counted, and is dimmed while nothing is kept.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { track } from '@/lib/telemetry';
import {
  rememberedEntriesStorage,
  rememberedEntriesStore,
} from '@/lib/pdf-document/pdf-remembered-entries';
import { SettingsForgetPdfEntriesRow } from './SettingsForgetPdfEntriesRow';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const ROW = {
  kind: 'forgetPdfEntries',
  key: 'pdfForgetEntries',
  label: 'Forget All Entries',
  description: 'Empty the PDF form entries remembered in this browser.',
} as const;

const store = (person: string) => rememberedEntriesStore(rememberedEntriesStorage(), person);

describe('SettingsForgetPdfEntriesRow', () => {
  it('forgets this person’s entries, leaving another’s, and is dimmed once none are kept', () => {
    store('ada').keep('name', 'Ada', false);
    store('bo').keep('name', 'Bo', false);
    render(<SettingsForgetPdfEntriesRow row={ROW} person="ada" />);
    const forget = screen.getByRole('button', { name: 'Forget All' });
    expect(forget).toHaveProperty('disabled', false);
    fireEvent.click(forget);
    expect(track).toHaveBeenCalledWith('Pdf', 'Cleared', 'RememberedEntries');
    expect(store('ada').read()).toEqual({});
    expect(store('bo').read()).toEqual({ name: ['Bo'] });
    expect(forget).toHaveProperty('disabled', true);
    act(() => void store('ada').keep('city', 'Delft', false));
    expect(forget).toHaveProperty('disabled', false);
  });

  it('is dimmed with no person known yet', () => {
    render(<SettingsForgetPdfEntriesRow row={ROW} person={null} />);
    expect(screen.getByRole('button', { name: 'Forget All' })).toHaveProperty('disabled', true);
  });
});
