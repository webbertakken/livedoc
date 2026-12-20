// @vitest-environment jsdom
// docs/specs/035-pdf-documents/building-fields.md "Properties": the Field panel's General reads the type, takes the
// name and tooltip by Enter or leaving and puts them back by Escape, says why a name is refused, asks before joining,
// and applies visibility, read-only and required at once; with no field built selected it says so.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BuiltFields, PageName, type BuiltField } from '@livedoc/pdf-documents';
import { JOIN_COPY, JOIN_QUESTION, KEEP_APART_COPY } from '@/lib/pdf-document/pdf-field-naming';
import { NO_FIELD_COPY, type PdfFieldProperties } from '@/lib/pdf-document/usePdfFieldProperties';
import { NO_TOOLTIP_COPY, PdfFieldPropertiesPanel } from './PdfFieldPropertiesPanel';

const FIELD: BuiltField = {
  type: 'tick-box',
  name: 'Agree',
  page: PageName.ofObject(4),
  rect: [72, 700, 86, 714],
  added: 1,
  option: 'Yes',
};

function panel(
  field: BuiltField | null,
  more: Partial<Pick<PdfFieldProperties, 'refused' | 'asking'>> = {},
) {
  const props: PdfFieldProperties = {
    open: true,
    close: vi.fn(),
    focusNonce: 0,
    field: field ? { id: 'n:a', field, general: BuiltFields.general(field) } : null,
    refused: null,
    asking: null,
    nameNonce: 0,
    setName: vi.fn(),
    join: vi.fn(),
    keepApart: vi.fn(),
    setGeneral: vi.fn(),
    openOn: vi.fn(),
    actions: {},
    ...more,
  };
  render(<PdfFieldPropertiesPanel properties={props} />);
  return props;
}

describe('PdfFieldPropertiesPanel', () => {
  it('says to select a field built with none selected', () => {
    panel(null);
    expect(screen.getByText(NO_FIELD_COPY)).toBeTruthy();
  });

  it('reads the type, and takes the name by Enter and by leaving, Escape putting it back', () => {
    const props = panel(FIELD);
    expect(screen.getByText('Tick box')).toBeTruthy();
    const name = screen.getByLabelText<HTMLInputElement>('Name');
    fireEvent.change(name, { target: { value: 'Consent' } });
    fireEvent.keyDown(name, { key: 'Enter' });
    expect(props.setName).toHaveBeenCalledWith('Consent');
    fireEvent.change(name, { target: { value: 'Other' } });
    fireEvent.keyDown(name, { key: 'Escape' });
    expect(name.value).toBe('Agree');
    fireEvent.blur(name);
    expect(props.setName).toHaveBeenLastCalledWith('Agree');
  });

  it('says why a name was refused, as an alert beside the name', () => {
    panel(FIELD, { refused: '‘Total’ is already a text field. Choose another name.' });
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Total');
    expect(screen.getByLabelText('Name').getAttribute('aria-invalid')).toBe('true');
  });

  it('asks before joining another field of its type', () => {
    const props = panel(FIELD, { asking: 'Consent' });
    expect(screen.getByRole('group', { name: JOIN_QUESTION })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: JOIN_COPY }));
    expect(props.join).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: KEEP_APART_COPY }));
    expect(props.keepApart).toHaveBeenCalled();
  });

  it('asks for a tooltip while there is none, and takes one typed', () => {
    const props = panel(FIELD);
    expect(screen.getByText(NO_TOOLTIP_COPY)).toBeTruthy();
    const tooltip = screen.getByLabelText('Tooltip');
    fireEvent.blur(tooltip);
    expect(props.setGeneral).not.toHaveBeenCalled();
    fireEvent.change(tooltip, { target: { value: 'I agree' } });
    fireEvent.keyDown(tooltip, { key: 'Enter' });
    expect(props.setGeneral).toHaveBeenCalledWith({ tooltip: 'I agree' });
  });

  it('applies visibility, read-only and required at once', () => {
    const props = panel({ ...FIELD, tooltip: 'I agree', readOnly: true });
    expect(screen.queryByText(NO_TOOLTIP_COPY)).toBeNull();
    fireEvent.change(screen.getByLabelText('Visibility'), { target: { value: 'no-print' } });
    expect(props.setGeneral).toHaveBeenCalledWith({ visibility: 'no-print' });
    expect(screen.getByLabelText<HTMLInputElement>('Read-only').checked).toBe(true);
    fireEvent.click(screen.getByLabelText('Read-only'));
    expect(props.setGeneral).toHaveBeenCalledWith({ readOnly: false });
    fireEvent.click(screen.getByLabelText('Required'));
    expect(props.setGeneral).toHaveBeenCalledWith({ required: true });
  });
});
