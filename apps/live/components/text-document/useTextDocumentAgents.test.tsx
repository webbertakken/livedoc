// @vitest-environment jsdom
// docs/specs/034-text-documents/editing-surface.md "Extensions holds Agents": the dialog names how agents reach the
// document, its id and the command that reads it to copy (Copied, or a refusal said with the text selected), and the
// guides; counted as it opens; closed, the writing has the keys back.
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { track } from '@/lib/telemetry';
import { AGENTS_ITEM, useTextDocumentAgents } from './useTextDocumentAgents';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

async function opened() {
  const onClosed = vi.fn();
  const hook = renderHook(() => useTextDocumentAgents({ documentId: 'doc-1', onClosed }));
  act(() => hook.result.current.actions[AGENTS_ITEM]!.run());
  const view = render(<>{hook.result.current.dialog}</>);
  const dialog = await screen.findByRole('dialog', { name: 'Agents' });
  return { hook, view, dialog, onClosed };
}

const writeText = vi.fn<(text: string) => Promise<void>>();
Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

afterEach(() => {
  cleanup();
  writeText.mockReset();
  vi.mocked(track).mockReset();
});

describe('useTextDocumentAgents', () => {
  it('shows the id, the command that reads it and the guides, counted as it opens', async () => {
    const { dialog } = await opened();

    expect(track).toHaveBeenCalledWith('UI', 'Opened', 'TextDocumentAgents');
    expect(within(dialog).getByLabelText<HTMLInputElement>('Document id').value).toBe('doc-1');
    expect(
      within(dialog).getByLabelText<HTMLInputElement>('Read it from the command line').value,
    ).toBe('livedoc text view doc-1');
    expect(
      within(dialog)
        .getByRole('link', { name: /Connect an AI tool/ })
        .getAttribute('href'),
    ).toBe('/help/account-and-data/connect-ai-mcp/');
    expect(
      within(dialog)
        .getByRole('link', { name: /The command line/ })
        .getAttribute('href'),
    ).toBe('/help/developers/cli/');
  });

  it('copies a field and says so', async () => {
    writeText.mockResolvedValueOnce();
    const { dialog } = await opened();

    await act(async () =>
      fireEvent.click(within(dialog).getAllByRole('button', { name: 'Copy' })[1]!),
    );

    expect(writeText).toHaveBeenCalledWith('livedoc text view doc-1');
    expect(within(dialog).getByText('Copied')).toBeTruthy();
  });

  it('says to copy it oneself when the browser refuses, the text selected', async () => {
    writeText.mockRejectedValueOnce(new Error('denied'));
    const { dialog } = await opened();
    const field = within(dialog).getByLabelText<HTMLInputElement>('Document id');

    await act(async () =>
      fireEvent.click(within(dialog).getAllByRole('button', { name: 'Copy' })[0]!),
    );

    expect(within(dialog).getByText('Select it and copy it yourself')).toBeTruthy();
    expect(field.selectionStart).toBe(0);
    expect(field.selectionEnd).toBe('doc-1'.length);
  });

  it('selects a field’s text when it is focused', async () => {
    const { dialog } = await opened();
    const field = within(dialog).getByLabelText<HTMLInputElement>('Document id');

    fireEvent.focus(field);

    expect(field.selectionEnd).toBe('doc-1'.length);
  });

  it('gives the writing the keys back once closed', async () => {
    const { hook, dialog, onClosed } = await opened();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));

    expect(onClosed).toHaveBeenCalledOnce();
    expect(hook.result.current.dialog).toBeNull();
  });
});
