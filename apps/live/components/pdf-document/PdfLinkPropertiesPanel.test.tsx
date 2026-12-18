// @vitest-environment jsdom
// docs/specs/035-pdf-documents/objects.md "Links": Link properties reads where the selected link goes, its Rectangle,
// a visible one's Colour, Line width and Line style, and Locked; a locked link's look is dimmed; with none it says so.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LinkLook } from '@livedoc/pdf-documents';
import { NO_LINK_COPY, type PdfLinkProperties } from '@/lib/pdf-document/usePdfLinkProperties';
import { PdfLinkPropertiesPanel } from './PdfLinkPropertiesPanel';

const LOOK = { line: '#336699', lineWidth: 'medium', lineStyle: 'dashed' } as const;

function panel(link: PdfLinkProperties['link']) {
  const props: PdfLinkProperties = {
    open: true,
    close: vi.fn(),
    focusNonce: 0,
    link,
    setLook: vi.fn(),
    setLocked: vi.fn(),
    actions: {},
  };
  render(<PdfLinkPropertiesPanel properties={props} />);
  return props;
}

const unlocked = { goesTo: 'Page 2', look: null, locked: false, restylable: true, lockable: true };

describe('PdfLinkPropertiesPanel', () => {
  it('says to select a link with none selected', () => {
    panel(null);
    expect(screen.getByText(NO_LINK_COPY)).toBeTruthy();
  });

  it('reads where an invisible link goes, and makes it visible black, thin and solid', () => {
    const props = panel(unlocked);
    expect(screen.getByText('Page 2')).toBeTruthy();
    expect(screen.queryByLabelText('Line width')).toBeNull();
    fireEvent.change(screen.getByLabelText('Rectangle'), { target: { value: 'visible' } });
    expect(props.setLook).toHaveBeenCalledWith(LinkLook.VISIBLE);
  });

  it('changes a visible link’s width and style, keeping the rest, and makes it invisible again', () => {
    const props = panel({ ...unlocked, look: LOOK });
    fireEvent.change(screen.getByLabelText('Line width'), { target: { value: 'thick' } });
    expect(props.setLook).toHaveBeenCalledWith({ ...LOOK, lineWidth: 'thick' });
    fireEvent.change(screen.getByLabelText('Line style'), { target: { value: 'underline' } });
    expect(props.setLook).toHaveBeenCalledWith({ ...LOOK, lineStyle: 'underline' });
    fireEvent.change(screen.getByLabelText('Rectangle'), { target: { value: 'invisible' } });
    expect(props.setLook).toHaveBeenCalledWith(null);
    expect(screen.getByRole('button', { name: 'Link colour' })).toBeTruthy();
  });

  it('locks and unlocks; a locked link’s look is dimmed', () => {
    const props = panel({ ...unlocked, look: LOOK, locked: true, restylable: false });
    for (const label of ['Rectangle', 'Line width', 'Line style'])
      expect((screen.getByLabelText(label) as HTMLSelectElement).disabled).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Link colour' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByLabelText('Locked'));
    expect(props.setLocked).toHaveBeenCalledWith(false);
  });

  it('offers no lock for a link that cannot be carried', () => {
    panel({ ...unlocked, restylable: false, lockable: false });
    expect((screen.getByLabelText('Locked') as HTMLInputElement).disabled).toBe(true);
  });
});
