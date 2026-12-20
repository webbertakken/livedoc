// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "Additional metadata": a closed disclosure, read as it is first opened,
// saying so meanwhile and where it cannot be; a branch a schema, properties by name, arrays and structures as branches,
// an empty branch "(empty)"; none and unreadable said; a cut tree says so.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PdfXmpRead } from '@livedoc/pdf-documents';
import { PDF_PROPERTIES_TABS_COPY as COPY } from '@/lib/pdf-document/pdf-properties-tabs';
import { PdfXmpDisclosure } from './PdfXmpTree';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const DC = 'http://purl.org/dc/elements/1.1/';
const READ: PdfXmpRead = {
  state: 'read',
  tree: {
    schemas: [
      {
        prefix: 'dc',
        uri: DC,
        properties: [
          { name: 'dc:format', value: 'application/pdf' },
          { name: 'dc:creator', children: [{ name: '[1]', value: 'Ada' }] },
          { name: 'dc:subject', children: [] },
        ],
      },
    ],
    nodes: 5,
    cut: false,
  },
};

async function opened(read: () => Promise<PdfXmpRead | null>) {
  const { container } = render(<PdfXmpDisclosure read={read} />);
  const details = container.querySelector('details')!;
  await act(async () => {
    details.open = true;
    fireEvent(details, new Event('toggle'));
  });
  return container;
}

describe('Additional metadata', () => {
  it('reads nothing until opened', () => {
    const read = vi.fn(async () => READ);
    render(<PdfXmpDisclosure read={read} />);
    expect(screen.getByText(COPY.xmp)).toBeTruthy();
    expect(read).not.toHaveBeenCalled();
  });

  it('shows a branch a schema, properties by name, arrays as branches, an empty one said', async () => {
    const read = vi.fn(async () => READ);
    const container = await opened(read);
    expect(read).toHaveBeenCalledOnce();
    expect(screen.getByText(`dc (${DC})`)).toBeTruthy();
    expect(screen.getByText('dc:format').parentElement?.textContent).toBe(
      'dc:format application/pdf',
    );
    expect(screen.getByText('dc:creator').tagName).toBe('SUMMARY');
    expect(screen.getByText('[1]').parentElement?.textContent).toBe('[1] Ada');
    expect(screen.getByText(COPY.xmpEmpty)).toBeTruthy();
    expect(container.textContent).not.toContain(COPY.xmpCut);
  });

  it('says a cut tree is cut', async () => {
    await opened(async () => ({
      state: 'read',
      tree: { ...(READ.state === 'read' ? READ.tree : { schemas: [] }), nodes: 5_000, cut: true },
    }));
    expect(screen.getByText(COPY.xmpCut)).toBeTruthy();
  });

  it('says a file with no XMP has none', async () => {
    await opened(async () => ({ state: 'none' }));
    expect(screen.getByText(COPY.xmpNone)).toBeTruthy();
  });

  it('says unreadable XMP cannot be read', async () => {
    await opened(async () => ({ state: 'unreadable' }));
    expect(screen.getByText(COPY.xmpUnreadable)).toBeTruthy();
  });

  it('says reading meanwhile, and where the read fails', async () => {
    let answer: (read: PdfXmpRead | null) => void = () => {};
    await opened(() => new Promise((resolve) => (answer = resolve)));
    expect(screen.getByRole('status').textContent).toBe(COPY.reading);
    await act(async () => answer(null));
    expect(screen.getByRole('alert').textContent).toBe(COPY.failed);
  });
});
