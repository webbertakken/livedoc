// @vitest-environment jsdom
// docs/specs/035-pdf-documents/redaction-and-protection.md "A redaction mark": under When applied, Fill and Overlay
// text, and while it has words their Font, Size, Text colour, Align and Repeat to fill.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Mark, PageName, RedactionLook, type RedactionMark } from '@livedoc/pdf-documents';
import { PdfRedactionLookFields } from './PdfRedactionLookFields';

afterEach(cleanup);

const mark = (over: Partial<RedactionMark> = {}): RedactionMark => ({
  ...(Mark.redaction({
    id: 'r',
    page: PageName.ofObject(3),
    quads: [Mark.quadOf([0, 0, 9, 9])],
    text: '',
    colour: '#c0392b',
    opacity: 1,
    ...RedactionLook.first(),
    author: 'Ada',
    createdAt: 1,
  }) as RedactionMark),
  ...over,
});

describe('PdfRedactionLookFields', () => {
  it('offers Fill and Overlay text, and no overlay look without words', () => {
    render(<PdfRedactionLookFields mark={mark()} onLook={vi.fn()} />);
    expect(screen.getByRole('button', { name: /^Fill/ })).toBeTruthy();
    expect(screen.getByLabelText('Overlay text')).toHaveProperty('value', '');
    expect(screen.queryByLabelText('Font')).toBeNull();
  });

  it('takes overlay words by Enter, and puts them back with Escape', () => {
    const onLook = vi.fn();
    render(<PdfRedactionLookFields mark={mark()} onLook={onLook} />);
    const field = screen.getByLabelText('Overlay text');
    fireEvent.change(field, { target: { value: 'Exemption 6' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onLook).toHaveBeenLastCalledWith({ overlay: { words: 'Exemption 6' } });
    fireEvent.change(field, { target: { value: 'Other' } });
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(field).toHaveProperty('value', '');
  });

  it('changes the overlay’s font, size, alignment and repeat', () => {
    const onLook = vi.fn();
    const overlay = RedactionLook.overlay('Exemption 6')!;
    render(<PdfRedactionLookFields mark={mark({ overlay })} onLook={onLook} />);
    expect(screen.getByLabelText('Font')).toHaveProperty('value', 'Helvetica');
    fireEvent.change(screen.getByLabelText('Align'), { target: { value: 'right' } });
    expect(onLook).toHaveBeenLastCalledWith({ overlay: { align: 'right' } });
    const size = screen.getByLabelText('Size');
    fireEvent.change(size, { target: { value: '18' } });
    fireEvent.blur(size);
    expect(onLook).toHaveBeenLastCalledWith({ overlay: { size: 18 } });
    onLook.mockClear();
    fireEvent.change(size, { target: { value: 'huge' } });
    fireEvent.blur(size);
    expect(onLook).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Repeat to fill' }));
    expect(onLook).toHaveBeenLastCalledWith({ overlay: { repeat: true } });
    expect(screen.getByRole('button', { name: /^Text colour/ })).toBeTruthy();
  });
});
