// @vitest-environment jsdom
// docs/specs/035-pdf-documents/editing-text.md "The Spacing panel": the caret's box's line spacing, space before and
// after, character spacing and horizontal scale, each a field taken by Enter or leaving it, brought into its range and
// put back by Escape; an emptied field takes its format away; with no caret in a box it says so. Focus in it keeps
// the box open.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { inOfficeChrome } from '@/lib/office/office-chrome';
import type { SpacingShown } from '@/lib/pdf-document/pdf-text-spacing';
import type { PdfTextSpacing } from '@/lib/pdf-document/usePdfTextSpacing';
import { CHARACTERS_COPY, NO_BOX_COPY, PdfTextSpacingPanel } from './PdfTextSpacingPanel';

const SHOWN: SpacingShown = { lineSpacing: null, before: 6, after: 0, spacing: null, scale: 100 };

function panel(over: Partial<PdfTextSpacing> = {}) {
  const props: PdfTextSpacing = {
    open: true,
    close: vi.fn(),
    shown: SHOWN,
    set: vi.fn(),
    actions: {},
    focusNonce: 0,
    ...over,
  };
  const view = render(<PdfTextSpacingPanel spacing={props} />);
  return { props, view };
}

describe('the Spacing panel', () => {
  it('reads the caret’s box: line spacing as measured, characters that mix two as nothing', () => {
    panel();
    expect(screen.getByRole('complementary', { name: 'Spacing' })).toBeTruthy();
    const line = screen.getByLabelText('Line spacing');
    expect(line).toHaveProperty('value', '');
    expect(line.getAttribute('placeholder')).toBe('Auto');
    expect(screen.getByLabelText('Space before')).toHaveProperty('value', '6');
    expect(screen.getByLabelText('Space after')).toHaveProperty('value', '0');
    expect(screen.getByLabelText('Character spacing')).toHaveProperty('value', '');
    expect(screen.getByLabelText('Horizontal scale')).toHaveProperty('value', '100');
    expect(screen.getByText(CHARACTERS_COPY)).toBeTruthy();
  });

  it('says each field’s unit and range to assistive technology', () => {
    panel();
    const field = screen.getByLabelText('Space before');
    const unit = document.getElementById(field.getAttribute('aria-describedby')!);
    expect(unit?.textContent).toBe('points, 0 to 400');
    expect(field.getAttribute('inputmode')).toBe('decimal');
  });

  it('takes a value by Enter or leaving the field, brought into its range', () => {
    const { props } = panel();
    const scale = screen.getByLabelText('Horizontal scale');
    fireEvent.change(scale, { target: { value: '900' } });
    fireEvent.keyDown(scale, { key: 'Enter' });
    expect(props.set).toHaveBeenLastCalledWith('scale', 400);
    expect(scale).toHaveProperty('value', '400');
    const line = screen.getByLabelText('Line spacing');
    fireEvent.change(line, { target: { value: '1,5' } });
    fireEvent.blur(line);
    expect(props.set).toHaveBeenLastCalledWith('lineSpacing', 1.5);
  });

  it('takes a format away for an emptied field', () => {
    const { props } = panel({ shown: { ...SHOWN, lineSpacing: 2, scale: 80 } });
    for (const label of ['Line spacing', 'Horizontal scale']) {
      const field = screen.getByLabelText(label);
      fireEvent.change(field, { target: { value: '' } });
      fireEvent.keyDown(field, { key: 'Enter' });
    }
    expect(props.set).toHaveBeenCalledWith('lineSpacing', null);
    expect(props.set).toHaveBeenCalledWith('scale', null);
    expect(screen.getByLabelText('Horizontal scale')).toHaveProperty('value', '100');
  });

  it('changes nothing passing through a field, for the same value, or for no number', () => {
    const { props } = panel();
    const spacing = screen.getByLabelText('Character spacing');
    fireEvent.blur(spacing);
    const before = screen.getByLabelText('Space before');
    fireEvent.change(before, { target: { value: '6.0' } });
    fireEvent.keyDown(before, { key: 'Enter' });
    fireEvent.change(before, { target: { value: 'wide' } });
    fireEvent.blur(before);
    expect(before).toHaveProperty('value', '6');
    expect(props.set).not.toHaveBeenCalled();
  });

  it('puts a field back with Escape, and closes with Escape on an unchanged field', () => {
    const { props } = panel();
    const before = screen.getByLabelText('Space before');
    fireEvent.change(before, { target: { value: '30' } });
    fireEvent.keyDown(before, { key: 'Escape' });
    expect(before).toHaveProperty('value', '6');
    expect(props.close).not.toHaveBeenCalled();
    fireEvent.keyDown(before, { key: 'Escape' });
    expect(props.close).toHaveBeenCalledOnce();
    expect(props.set).not.toHaveBeenCalled();
  });

  it('starts a field afresh when its value changes, keeping its focus', () => {
    const { props, view } = panel();
    const before = screen.getByLabelText('Space before');
    before.focus();
    fireEvent.change(before, { target: { value: '12' } });
    fireEvent.keyDown(before, { key: 'Enter' });
    view.rerender(<PdfTextSpacingPanel spacing={{ ...props, shown: { ...SHOWN, before: 12 } }} />);
    expect(screen.getByLabelText('Space before')).toBe(before);
    expect(document.activeElement).toBe(before);
    view.rerender(<PdfTextSpacingPanel spacing={{ ...props, shown: { ...SHOWN, before: 3 } }} />);
    expect(before).toHaveProperty('value', '3');
  });

  it('takes a value typed and not yet taken when the box is left', () => {
    const { props, view } = panel();
    fireEvent.change(screen.getByLabelText('Space after'), { target: { value: '9' } });
    view.rerender(<PdfTextSpacingPanel spacing={{ ...props, shown: null }} />);
    expect(props.set).toHaveBeenCalledExactlyOnceWith('after', 9);
    view.unmount();
    expect(props.set).toHaveBeenCalledOnce();
  });

  it('widens from its left edge', () => {
    panel();
    const edge = screen.getByRole('separator');
    fireEvent.keyDown(edge, { key: 'ArrowLeft' });
    expect(edge.getAttribute('aria-valuenow')).toBe('376');
  });

  it('says so with no caret in a box', () => {
    panel({ shown: null });
    expect(screen.getByText(NO_BOX_COPY)).toBeTruthy();
    expect(screen.queryByLabelText('Line spacing')).toBeNull();
  });

  it('keeps the box open while focus is in it, and opens on its first field', () => {
    panel({ focusNonce: 1 });
    const line = screen.getByLabelText('Line spacing');
    expect(document.activeElement).toBe(line);
    expect(inOfficeChrome(line)).toBe(true);
  });
});
