// @vitest-environment jsdom
// docs/specs/034-text-documents/objects.md "Inserting and editing": the person's documents as buttons that hand one to
// the caller, every one listed where none is left out (File > Open's links: OfficeOpenDialog.test.tsx).
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DocumentSummary } from '@livedoc/api-schema';
import { apiListDocuments } from '@/lib/api/documents';
import { OfficeDocumentList } from './OfficeDocumentList';

vi.mock('@/lib/api/documents', async (original) => ({
  ...(await original<typeof import('@/lib/api/documents')>()),
  apiListDocuments: vi.fn(),
}));

const doc = (id: string, name: string, savedAt: number) =>
  ({ id, name, savedAt }) as unknown as DocumentSummary;

afterEach(cleanup);

describe('OfficeDocumentList', () => {
  it('hands the document pressed to the caller, every one listed', async () => {
    const documents = [doc('here', 'This one', 1), doc('b', 'Budget', 2)];
    vi.mocked(apiListDocuments).mockResolvedValueOnce(documents);
    const onPick = vi.fn();
    render(
      <OfficeDocumentList
        ownerId="me"
        leaveOut={null}
        what="test"
        press={{ kind: 'pick', onPick }}
      />,
    );
    const list = await screen.findByRole('list', { name: 'Your documents' });
    const buttons = within(list).getAllByRole('button');
    expect(buttons).toHaveLength(2);
    expect(within(list).queryByRole('link')).toBeNull();

    fireEvent.click(buttons[1]!);

    expect(onPick).toHaveBeenCalledWith(documents[0]);
  });
});
