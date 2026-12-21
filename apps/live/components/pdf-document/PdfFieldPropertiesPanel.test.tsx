// @vitest-environment jsdom
// docs/specs/035-pdf-documents/building-fields.md "Properties": the Field panel's General reads the type, takes the
// name and tooltip by Enter or leaving and puts them back by Escape, says why a name is refused, asks before joining,
// and applies visibility, read-only and required at once; with no field built selected it says so. A field of the
// file shows General and Look (building-fields.md "A field of the file").
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  BUILT_FIELD_FORMAT_STARTS,
  BuiltFields,
  PageName,
  type BuiltField,
  type FileFieldTheFiles,
} from '@livedoc/pdf-documents';
import {
  CHANGE_TYPE_COPY,
  JOIN_COPY,
  JOIN_QUESTION,
  KEEP_APART_COPY,
  KEEP_TYPE_COPY,
  TYPE_KEPT_COPY,
} from '@/lib/pdf-document/pdf-field-naming';
import {
  NO_FIELD_COPY,
  type FileFieldCustomScripts,
  type PdfFieldProperties,
} from '@/lib/pdf-document/usePdfFieldProperties';
import { CUSTOM_SCRIPT_COPY } from './PdfFieldCustomScript';
import { NO_TOOLTIP_COPY } from './PdfFieldGeneralFields';
import { BOUNDS_COPY, BOUND_COPY, FORMULA_COPY, NO_FIELDS_COPY } from './PdfFieldCalculateFields';
import { MASK_COPY, theFilesChoice } from './PdfFieldFormatFields';
import { COMB_COPY, LIMIT_COPY, ON_VALUE_KEPT_COPY } from './PdfFieldOptionsFields';
import { PdfFieldPropertiesPanel } from './PdfFieldPropertiesPanel';
import { FILE_FIELD_KEPT_COPY } from './PdfFieldGeneralFields';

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
  more: Partial<
    Pick<
      PdfFieldProperties,
      'refused' | 'asking' | 'askingType' | 'onValueRefused' | 'choicesRefused' | 'formulaRefused'
    >
  > = {},
  shownTwice = false,
  ofFile = false,
  theFiles: FileFieldTheFiles = {},
  custom: FileFieldCustomScripts = {},
) {
  const props: PdfFieldProperties = {
    open: true,
    close: vi.fn(),
    focusNonce: 0,
    field: field
      ? {
          id: 'n:a',
          field,
          general: BuiltFields.general(field),
          look: BuiltFields.look(field),
          options: BuiltFields.optionProperties(field),
          types: ofFile ? [field.type] : BuiltFields.typesFor(field, null),
          shownTwice,
          ofFile,
          theFiles,
          custom,
        }
      : null,
    refused: null,
    asking: null,
    askingType: null,
    setType: vi.fn(),
    changeType: vi.fn(),
    keepType: vi.fn(),
    nameNonce: 0,
    setName: vi.fn(),
    join: vi.fn(),
    keepApart: vi.fn(),
    setProperties: vi.fn(),
    setOnValue: vi.fn(),
    onValueRefused: null,
    setChoices: vi.fn(),
    choicesRefused: null,
    pages: [PageName.ofObject(4), PageName.ofObject(9)],
    setAction: vi.fn(),
    setFormat: vi.fn(),
    setDatePattern: vi.fn(),
    setRange: vi.fn(),
    setCalculation: vi.fn(),
    setFormula: vi.fn(),
    removeScript: vi.fn(),
    formulaRefused: null,
    textFields: ['Price', 'Qty'],
    openOn: vi.fn(),
    actions: {},
    ...more,
  };
  render(<PdfFieldPropertiesPanel properties={props} />);
  return props;
}

describe('PdfFieldPropertiesPanel', () => {
  // building-fields.md "A field of the file": its name and type shown to read; General, Look and Options until its
  // other tabs.
  it('shows a field of the file’s General, Look and Options, its name and type kept', () => {
    const props = panel({ ...FIELD, tooltip: 'Consent' }, {}, false, true);
    expect(screen.getAllByRole('tab').map(({ textContent }) => textContent)).toEqual([
      'General',
      'Look',
      'Options',
    ]);
    const name = screen.getByLabelText<HTMLInputElement>('Name');
    expect(name.readOnly).toBe(true);
    fireEvent.change(name, { target: { value: 'Other' } });
    fireEvent.keyDown(name, { key: 'Enter' });
    fireEvent.blur(name);
    expect(props.setName).not.toHaveBeenCalled();
    expect(screen.getByLabelText<HTMLSelectElement>('Type').disabled).toBe(true);
    expect(screen.getByText(FILE_FIELD_KEPT_COPY)).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Read-only' }));
    expect(props.setProperties).toHaveBeenCalledWith({ readOnly: true });
  });

  // building-fields.md "A field of the file": Format, Validate and Calculate, as a field built here's; a custom script.
  it('shows a text field of the file’s Format, Validate and Calculate as a field built here’s', () => {
    const text: BuiltField = { ...FIELD, type: 'text', format: BUILT_FIELD_FORMAT_STARTS.number };
    panel(text, {}, false, true);
    expect(screen.getAllByRole('tab').map(({ textContent }) => textContent)).toEqual([
      'General',
      'Look',
      'Options',
      'Format',
      'Validate',
      'Calculate',
    ]);
  });

  it('shows Validate for a text field of the file holding a range, or a number format kept as the file’s', () => {
    // "Validate also for a text field of the file holding a range, or a number or percentage format kept as the file's".
    const tabs = () => screen.getAllByRole('tab').map(({ textContent }) => textContent);
    const text: BuiltField = { ...FIELD, type: 'text' };
    panel({ ...text, range: { least: 1, most: null } }, {}, false, true);
    expect(tabs()).toContain('Validate');
    cleanup();
    panel(text, {}, false, true, { format: 'Percentage' });
    expect(tabs()).toContain('Validate');
    cleanup();
    panel(text, {}, false, true, { format: 'Time' });
    expect(tabs()).not.toContain('Validate');
  });

  it('shows a format the panel cannot show as one more choice, kept until another is chosen', () => {
    // "shows as one more choice, 'Number (the file's)' or 'mmm d, yyyy (the file's)'".
    const props = panel({ ...FIELD, type: 'text' }, {}, false, true, { format: 'Number' });
    fireEvent.click(screen.getByRole('tab', { name: 'Format' }));
    const category = screen.getByLabelText<HTMLSelectElement>('Category');
    expect(category.selectedOptions[0]?.textContent).toBe(theFilesChoice('Number'));
    expect(screen.queryByLabelText('Decimals')).toBeNull();
    fireEvent.change(category, { target: { value: 'theFiles' } });
    expect(props.setFormat).not.toHaveBeenCalled();
    fireEvent.change(category, { target: { value: 'none' } });
    expect(props.setFormat).toHaveBeenCalledWith(null);
    cleanup();
    const date = panel({ ...FIELD, type: 'date' }, {}, false, true, { datePattern: 'mmm d, yyyy' });
    fireEvent.click(screen.getByRole('tab', { name: 'Format' }));
    const pattern = screen.getByLabelText<HTMLSelectElement>('Date pattern');
    expect(pattern.value).toBe('mmm d, yyyy');
    fireEvent.change(pattern, { target: { value: 'mmm d, yyyy' } });
    expect(date.setDatePattern).not.toHaveBeenCalled();
    fireEvent.change(pattern, { target: { value: 'dd/mm/yyyy' } });
    expect(date.setDatePattern).toHaveBeenCalledWith('dd/mm/yyyy');
  });

  it('shows a custom script read-only on its tab, with Remove script, its choices hidden', () => {
    // "shows on its tab, read-only, under 'Custom script (not run by LiveDoc)', with Remove script".
    const props = panel(
      { ...FIELD, type: 'text' },
      {},
      false,
      true,
      {},
      {
        format: ['app.alert(1);', 'event.rc = true;'],
      },
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Format' }));
    expect(screen.getByRole('group', { name: CUSTOM_SCRIPT_COPY })).toBeTruthy();
    expect(screen.getByLabelText('Script 1').textContent).toBe('app.alert(1);');
    expect(screen.getByLabelText('Script 2').textContent).toBe('event.rc = true;');
    expect(screen.queryByLabelText('Category')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Remove script' }));
    expect(props.removeScript).toHaveBeenCalledWith('format');
  });

  it('shows a tab of another type of the file’s only for a custom script of it, dimmed while locked', () => {
    // "A field of the file of another type shows a tab only where it holds a custom script of that tab".
    panel(
      { ...FIELD, type: 'dropdown', options: ['A'], locked: true },
      {},
      false,
      true,
      {},
      {
        validate: ['event.rc = false;'],
      },
    );
    expect(screen.getAllByRole('tab').map(({ textContent }) => textContent)).toEqual([
      'General',
      'Look',
      'Options',
      'Validate',
    ]);
    fireEvent.click(screen.getByRole('tab', { name: 'Validate' }));
    expect(screen.getByLabelText('Script').textContent).toBe('event.rc = false;');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Remove script' }).disabled).toBe(
      true,
    );
  });

  it('shows a button of the file’s General alone: it keeps the look the file drew', () => {
    // "A button, a picture field and a signature field of the file keep the look the file drew them with".
    const button: BuiltField = { ...FIELD, type: 'button', action: 'reset' };
    panel(button, {}, false, true);
    expect(screen.getAllByRole('tab').map(({ textContent }) => textContent)).toEqual(['General']);
  });

  it('shows a font, size or width of the file’s the panel does not offer as one more choice', () => {
    // "shows as one more choice, 'Calibri (the file's)', '10.5 pt (the file's)', kept ... until another is chosen".
    const text = { ...FIELD, type: 'text' } as BuiltField;
    const props = panel(text, {}, false, true, {
      font: 'Calibri',
      fontSize: '10.5 pt',
      lineWidth: '0.5 pt',
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Look' }));
    const font = screen.getByLabelText<HTMLSelectElement>('Font');
    expect(font.selectedOptions[0]?.textContent).toBe("Calibri (the file's)");
    expect(
      screen.getByLabelText<HTMLSelectElement>('Font size').selectedOptions[0]?.textContent,
    ).toBe("10.5 pt (the file's)");
    expect(
      screen.getByLabelText<HTMLSelectElement>('Line width').selectedOptions[0]?.textContent,
    ).toBe("0.5 pt (the file's)");
    fireEvent.change(font, { target: { value: 'file' } });
    expect(props.setProperties).not.toHaveBeenCalled();
    fireEvent.change(font, { target: { value: 'Courier' } });
    expect(props.setProperties).toHaveBeenCalledWith({ font: 'Courier' });
  });

  it('keeps a file tick box’s on value, showing a glyph not offered as one more choice', () => {
    // "A tick box's on value and a radio button's option stay the file's, shown as text"; "Mark (the file's)".
    const props = panel(FIELD, {}, false, true, { glyph: 'Mark' });
    fireEvent.click(screen.getByRole('tab', { name: 'Options' }));
    const onValue = screen.getByLabelText<HTMLInputElement>('On value');
    expect(onValue.readOnly).toBe(true);
    expect(screen.getByText(ON_VALUE_KEPT_COPY)).toBeTruthy();
    const glyph = screen.getByLabelText<HTMLSelectElement>('Glyph');
    expect(glyph.selectedOptions[0]?.textContent).toBe("Mark (the file's)");
    fireEvent.change(glyph, { target: { value: 'file' } });
    expect(props.setProperties).not.toHaveBeenCalled();
    fireEvent.change(glyph, { target: { value: 'star' } });
    expect(props.setProperties).toHaveBeenCalledWith({ glyph: 'star' });
  });

  it('says to select a field built with none selected', () => {
    panel(null);
    expect(screen.getByText(NO_FIELD_COPY)).toBeTruthy();
  });

  it('takes the name by Enter and by leaving, Escape putting it back', () => {
    const props = panel(FIELD);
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

  it('offers the types of its family, and asks before changing one', () => {
    const props = panel(FIELD, { askingType: 'radio' });
    const type = screen.getByLabelText<HTMLSelectElement>('Type');
    expect([...type.options].map(({ text }) => text)).toEqual(['Tick box', 'Radio button']);
    fireEvent.change(type, { target: { value: 'radio' } });
    expect(props.setType).toHaveBeenCalledWith('radio');
    expect(screen.getByRole('group', { name: 'Make ‘Agree’ a radio button?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: CHANGE_TYPE_COPY }));
    expect(props.changeType).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: KEEP_TYPE_COPY }));
    expect(props.keepType).toHaveBeenCalled();
  });

  it('keeps the type of a field shown in two places, and says so', () => {
    panel(FIELD, {}, true);
    expect(screen.getByLabelText<HTMLSelectElement>('Type').disabled).toBe(true);
    expect(screen.getByText(TYPE_KEPT_COPY)).toBeTruthy();
  });

  it('locks, dimming every other property', () => {
    const props = panel({ ...FIELD, locked: true });
    for (const label of ['Name', 'Type', 'Tooltip', 'Visibility', 'Read-only', 'Required'])
      expect(screen.getByLabelText<HTMLInputElement>(label).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('Locked'));
    expect(props.setProperties).toHaveBeenCalledWith({ locked: false });
  });

  it('shows General first and Look on its tab', () => {
    panel(FIELD);
    expect(screen.getByRole('tab', { name: 'General' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: 'Look' }));
    expect(screen.getByRole('tabpanel', { name: 'Look' })).toBeTruthy();
    expect(screen.queryByLabelText('Name')).toBeNull();
  });

  it('applies the look at once; a tick box offers no font size or text colour', () => {
    const props = panel({ ...FIELD, border: 'none' });
    fireEvent.click(screen.getByRole('tab', { name: 'Look' }));
    expect(screen.getByLabelText<HTMLSelectElement>('Line width').disabled).toBe(true);
    expect(screen.queryByLabelText('Font size')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Field text colour' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Field border colour' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Field fill colour' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Rotation'), { target: { value: '90' } });
    expect(props.setProperties).toHaveBeenCalledWith({ rotation: 90 });
  });

  it('offers a field with words its font size and text colour, Auto among the sizes', () => {
    const props = panel({ ...FIELD, type: 'text' });
    fireEvent.click(screen.getByRole('tab', { name: 'Look' }));
    const size = screen.getByLabelText<HTMLSelectElement>('Font size');
    expect(size.options[0]!.text).toBe('Auto');
    fireEvent.change(size, { target: { value: '0' } });
    expect(props.setProperties).toHaveBeenCalledWith({ fontSize: 0 });
    fireEvent.change(screen.getByLabelText('Line width'), { target: { value: '3' } });
    expect(props.setProperties).toHaveBeenCalledWith({ lineWidth: 3 });
    expect(screen.getByRole('button', { name: 'Field text colour' })).toBeTruthy();
  });

  it('offers the border styles and the standard faces by name, each applied at once', () => {
    const props = panel({ ...FIELD, type: 'text' });
    fireEvent.click(screen.getByRole('tab', { name: 'Look' }));
    const style = screen.getByLabelText<HTMLSelectElement>('Border style');
    expect([...style.options].map(({ text }) => text)).toEqual([
      'Solid',
      'Dashed',
      'Bevelled',
      'Inset',
      'Underline',
    ]);
    fireEvent.change(style, { target: { value: 'inset' } });
    expect(props.setProperties).toHaveBeenCalledWith({ borderStyle: 'inset' });
    const font = screen.getByLabelText<HTMLSelectElement>('Font');
    expect(font.value).toBe('Helvetica');
    expect([...font.options].map(({ text }) => text)).toContain('Courier Bold Oblique');
    expect([...font.options].map(({ text }) => text)).toContain('Times Roman');
    fireEvent.change(font, { target: { value: 'Times-Bold' } });
    expect(props.setProperties).toHaveBeenCalledWith({ font: 'Times-Bold' });
  });

  it('dims the border style with no border, and offers a tick box no font', () => {
    panel({ ...FIELD, border: 'none' });
    fireEvent.click(screen.getByRole('tab', { name: 'Look' }));
    expect(screen.getByLabelText<HTMLSelectElement>('Border style').disabled).toBe(true);
    expect(screen.queryByLabelText('Font')).toBeNull();
  });

  it('shows Options for a text field, none for a picture field', () => {
    panel({ ...FIELD, type: 'picture' });
    expect(screen.queryByRole('tab', { name: 'Options' })).toBeNull();
    cleanup();
    panel({ ...FIELD, type: 'text' });
    fireEvent.click(screen.getByRole('tab', { name: 'Options' }));
    expect(screen.getByRole('tabpanel', { name: 'Options' })).toBeTruthy();
  });

  it('applies a text field’s options; ticking multi-line or password takes the comb off', () => {
    const props = panel({ ...FIELD, type: 'text', limit: 4, comb: true });
    fireEvent.click(screen.getByRole('tab', { name: 'Options' }));
    expect(screen.getByLabelText<HTMLInputElement>('Comb').checked).toBe(true);
    expect(screen.getByText(COMB_COPY)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Alignment'), { target: { value: 'right' } });
    expect(props.setProperties).toHaveBeenCalledWith({ alignment: 'right' });
    fireEvent.click(screen.getByLabelText('Multi-line'));
    expect(props.setProperties).toHaveBeenCalledWith({ multiLine: true, comb: false });
    fireEvent.click(screen.getByLabelText('Password'));
    expect(props.setProperties).toHaveBeenCalledWith({
      password: true,
      comb: false,
      defaultValue: '',
    });
    fireEvent.click(screen.getByLabelText('Scroll long text'));
    expect(props.setProperties).toHaveBeenCalledWith({ scrolls: false });
    const value = screen.getByLabelText('Default value');
    fireEvent.change(value, { target: { value: 'Ada' } });
    fireEvent.keyDown(value, { key: 'Enter' });
    expect(props.setProperties).toHaveBeenCalledWith({ defaultValue: 'Ada' });
  });

  it('takes a limit typed, refuses one out of range, and takes the comb off with none', () => {
    const props = panel({ ...FIELD, type: 'text', limit: 4, comb: true });
    fireEvent.click(screen.getByRole('tab', { name: 'Options' }));
    const limit = screen.getByLabelText('Character limit');
    fireEvent.change(limit, { target: { value: '0' } });
    fireEvent.keyDown(limit, { key: 'Enter' });
    expect(screen.getByRole('alert').textContent).toBe(LIMIT_COPY);
    fireEvent.change(limit, { target: { value: '12' } });
    fireEvent.keyDown(limit, { key: 'Enter' });
    expect(props.setProperties).toHaveBeenCalledWith({ limit: 12 });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.change(limit, { target: { value: '' } });
    fireEvent.blur(limit);
    expect(props.setProperties).toHaveBeenCalledWith({ limit: 0, comb: false });
  });

  it('offers the comb only with a limit, and a date field its alignment and default value alone', () => {
    panel({ ...FIELD, type: 'text' });
    fireEvent.click(screen.getByRole('tab', { name: 'Options' }));
    expect(screen.getByLabelText<HTMLInputElement>('Comb').disabled).toBe(true);
    cleanup();
    panel({ ...FIELD, type: 'date' });
    fireEvent.click(screen.getByRole('tab', { name: 'Options' }));
    expect(screen.getByLabelText('Alignment')).toBeTruthy();
    expect(screen.getByLabelText('Default value')).toBeTruthy();
    expect(screen.queryByLabelText('Multi-line')).toBeNull();
    expect(screen.queryByLabelText('Character limit')).toBeNull();
  });

  it('offers a tick box its glyph, on value and ticked by default; a radio button its option', () => {
    const props = panel(FIELD);
    fireEvent.click(screen.getByRole('tab', { name: 'Options' }));
    const glyph = screen.getByLabelText<HTMLSelectElement>('Glyph');
    expect(glyph.value).toBe('tick');
    expect([...glyph.options].map(({ text }) => text)).toEqual([
      'Tick',
      'Cross',
      'Circle',
      'Square',
      'Diamond',
      'Star',
    ]);
    fireEvent.change(glyph, { target: { value: 'star' } });
    expect(props.setProperties).toHaveBeenCalledWith({ glyph: 'star' });
    fireEvent.click(screen.getByLabelText('Ticked by default'));
    expect(props.setProperties).toHaveBeenCalledWith({ ticked: true });
    const on = screen.getByLabelText<HTMLInputElement>('On value');
    expect(on.value).toBe('Yes');
    fireEvent.change(on, { target: { value: 'Sure' } });
    fireEvent.keyDown(on, { key: 'Enter' });
    expect(props.setOnValue).toHaveBeenCalledWith('Sure');
    cleanup();
    panel({ ...FIELD, type: 'radio', option: 'Card' }, { onValueRefused: 'Use 1 to 255.' });
    fireEvent.click(screen.getByRole('tab', { name: 'Options' }));
    expect(screen.getByLabelText<HTMLSelectElement>('Glyph').value).toBe('circle');
    expect(screen.getByLabelText<HTMLInputElement>('Option').value).toBe('Card');
    expect(screen.getByLabelText('Chosen by default')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe('Use 1 to 255.');
  });

  it('edits a dropdown’s options: renamed keeping the default, valued, moved, removed and added', () => {
    const dropdown: BuiltField = {
      ...FIELD,
      type: 'dropdown',
      options: ['Pear', 'Apple'],
      optionValues: ['P', ''],
      defaultOption: 'Pear',
    };
    const props = panel(dropdown);
    fireEvent.click(screen.getByRole('tab', { name: 'Options' }));
    expect(screen.getByLabelText<HTMLInputElement>('Stored value of option 1').value).toBe('P');
    expect(screen.getByLabelText<HTMLInputElement>('Stored value of option 2').value).toBe('');
    const first = screen.getByLabelText('Option 1');
    fireEvent.change(first, { target: { value: 'Pears' } });
    fireEvent.keyDown(first, { key: 'Enter' });
    expect(props.setChoices).toHaveBeenLastCalledWith(
      [
        { text: 'Pears', value: 'P' },
        { text: 'Apple', value: 'Apple' },
      ],
      'Pears',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Move option 2 up' }));
    expect(props.setChoices).toHaveBeenLastCalledWith(
      [
        { text: 'Apple', value: 'Apple' },
        { text: 'Pear', value: 'P' },
      ],
      'Pear',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Remove option 1' }));
    expect(props.setChoices).toHaveBeenLastCalledWith([{ text: 'Apple', value: 'Apple' }], '');
    fireEvent.click(screen.getByRole('button', { name: 'Add option' }));
    expect(props.setChoices).toHaveBeenLastCalledWith(
      [
        { text: 'Pear', value: 'P' },
        { text: 'Apple', value: 'Apple' },
        { text: 'Option 3', value: 'Option 3' },
      ],
      'Pear',
    );
    fireEvent.change(screen.getByLabelText('Default option'), { target: { value: '-1' } });
    expect(props.setChoices).toHaveBeenLastCalledWith(expect.any(Array), '');
    fireEvent.click(screen.getByLabelText('Typing allowed'));
    expect(props.setProperties).toHaveBeenCalledWith({ typing: true });
    expect(screen.queryByLabelText('Several allowed')).toBeNull();
  });

  it('stills the moves of sorted options and the removal of the last; a list offers several', () => {
    const props = panel(
      { ...FIELD, type: 'list', options: ['B', 'A'], sorted: true },
      { choicesRefused: 'Give each option its own name.' },
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Options' }));
    expect(screen.getByLabelText<HTMLInputElement>('Option 1').value).toBe('A');
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Move option 1 down' }).disabled,
    ).toBe(true);
    expect(screen.getByRole('alert').textContent).toBe('Give each option its own name.');
    fireEvent.click(screen.getByLabelText('Several allowed'));
    expect(props.setProperties).toHaveBeenCalledWith({ several: true });
    cleanup();
    panel({ ...FIELD, type: 'list', options: ['Only'] });
    fireEvent.click(screen.getByRole('tab', { name: 'Options' }));
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Remove option 1' }).disabled,
    ).toBe(true);
  });

  it('offers a button its label and action, a page to go to by its place; a signature field no Options', () => {
    const props = panel({ ...FIELD, type: 'button', action: { page: PageName.ofObject(9) } });
    fireEvent.click(screen.getByRole('tab', { name: 'Options' }));
    expect(screen.getByText('Empty, it shows what it does.')).toBeTruthy();
    const label = screen.getByLabelText('Label');
    fireEvent.change(label, { target: { value: 'Next' } });
    fireEvent.keyDown(label, { key: 'Enter' });
    expect(props.setProperties).toHaveBeenCalledWith({ label: 'Next' });
    expect(screen.getByLabelText<HTMLSelectElement>('Page').value).toBe('1');
    fireEvent.change(screen.getByLabelText('Page'), { target: { value: '0' } });
    expect(props.setAction).toHaveBeenCalledWith({ page: PageName.ofObject(4) });
    fireEvent.change(screen.getByLabelText('Action'), { target: { value: 'reset' } });
    expect(props.setAction).toHaveBeenCalledWith('reset');
    cleanup();
    panel({ ...FIELD, type: 'signature' });
    expect(screen.queryByRole('tab', { name: 'Options' })).toBeNull();
  });

  it('offers a text field its Format by category, a number’s choices and an input mask', () => {
    const props = panel({
      ...FIELD,
      type: 'text',
      format: {
        kind: 'number',
        decimals: 2,
        separator: 0,
        negatives: 0,
        currency: '€',
        currencyFirst: true,
      },
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Format' }));
    expect(screen.getByLabelText<HTMLSelectElement>('Category').value).toBe('number');
    fireEvent.change(screen.getByLabelText('Separator style'), { target: { value: '2' } });
    expect(props.setFormat).toHaveBeenCalledWith(expect.objectContaining({ separator: 2 }));
    fireEvent.change(screen.getByLabelText('Currency side'), { target: { value: 'after' } });
    expect(props.setFormat).toHaveBeenCalledWith(expect.objectContaining({ currencyFirst: false }));
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'none' } });
    expect(props.setFormat).toHaveBeenCalledWith(null);
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'time' } });
    expect(props.setFormat).toHaveBeenCalledWith({ kind: 'time', pattern: 'HH:MM' });
    cleanup();
    const masked = panel({ ...FIELD, type: 'text', format: { kind: 'mask', mask: '99' } });
    fireEvent.click(screen.getByRole('tab', { name: 'Format' }));
    expect(screen.getByLabelText<HTMLSelectElement>('Special').value).toBe('mask');
    expect(screen.getByText(MASK_COPY)).toBeTruthy();
    const mask = screen.getByLabelText('Input mask');
    fireEvent.change(mask, { target: { value: 'AA-99' } });
    fireEvent.keyDown(mask, { key: 'Enter' });
    expect(masked.setFormat).toHaveBeenCalledWith({ kind: 'mask', mask: 'AA-99' });
  });

  it('offers a date field its pattern, and a tick box no Format', () => {
    const props = panel({ ...FIELD, type: 'date' });
    fireEvent.click(screen.getByRole('tab', { name: 'Format' }));
    expect(screen.getByLabelText<HTMLSelectElement>('Date pattern').value).toBe('yyyy-mm-dd');
    fireEvent.change(screen.getByLabelText('Date pattern'), { target: { value: 'dd/mm/yyyy' } });
    expect(props.setDatePattern).toHaveBeenCalledWith('dd/mm/yyyy');
    cleanup();
    panel(FIELD);
    expect(screen.queryByRole('tab', { name: 'Format' })).toBeNull();
  });

  it('offers Validate only to a number, takes bounds and refuses them reversed or no number', () => {
    panel({ ...FIELD, type: 'text' });
    expect(screen.queryByRole('tab', { name: 'Validate' })).toBeNull();
    cleanup();
    const props = panel({
      ...FIELD,
      type: 'text',
      format: { kind: 'percent', decimals: 0, separator: 0 },
      range: { least: 1, most: null },
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Validate' }));
    expect(screen.getByLabelText<HTMLInputElement>('At least').value).toBe('1');
    const most = screen.getByLabelText('At most');
    fireEvent.change(most, { target: { value: 'ten' } });
    fireEvent.keyDown(most, { key: 'Enter' });
    expect(screen.getByRole('alert').textContent).toBe(BOUND_COPY);
    fireEvent.change(most, { target: { value: '0' } });
    fireEvent.keyDown(most, { key: 'Enter' });
    expect(screen.getByRole('alert').textContent).toBe(BOUNDS_COPY);
    fireEvent.change(most, { target: { value: '100' } });
    fireEvent.keyDown(most, { key: 'Enter' });
    expect(props.setRange).toHaveBeenCalledWith({ least: 1, most: 100 });
    const least = screen.getByLabelText('At least');
    fireEvent.change(least, { target: { value: '' } });
    fireEvent.blur(least);
    expect(props.setRange).toHaveBeenCalledWith(null);
  });

  it('calculates the sum of the fields ticked, or a formula taken, its refusal said', () => {
    const props = panel({ ...FIELD, type: 'text', name: 'Total' }, { formulaRefused: 'No.' });
    fireEvent.click(screen.getByRole('tab', { name: 'Calculate' }));
    fireEvent.change(screen.getByLabelText('Calculation'), { target: { value: 'SUM' } });
    expect(props.setCalculation).not.toHaveBeenCalled();
    expect(screen.getByText(NO_FIELDS_COPY)).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Qty'));
    expect(props.setCalculation).toHaveBeenCalledWith({
      kind: 'simple',
      fn: 'SUM',
      fields: ['Qty'],
    });
    fireEvent.change(screen.getByLabelText('Calculation'), { target: { value: 'formula' } });
    expect(screen.getByRole('alert').textContent).toBe('No.');
    const formula = screen.getByLabelText('Formula');
    fireEvent.change(formula, { target: { value: 'Price * Qty' } });
    fireEvent.keyDown(formula, { key: 'Enter' });
    expect(props.setFormula).toHaveBeenCalledWith('Price * Qty');
    fireEvent.change(screen.getByLabelText('Calculation'), { target: { value: 'none' } });
    expect(props.setCalculation).toHaveBeenLastCalledWith(null);
  });

  it('shows a simple calculation held with its fields ticked', () => {
    const props = panel({
      ...FIELD,
      type: 'text',
      calculation: { kind: 'simple', fn: 'MAX', fields: ['Price', 'Qty'] },
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Calculate' }));
    expect(screen.getByLabelText<HTMLSelectElement>('Calculation').value).toBe('MAX');
    fireEvent.change(screen.getByLabelText('Calculation'), { target: { value: 'formula' } });
    expect(screen.getByText(FORMULA_COPY)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Calculation'), { target: { value: 'MAX' } });
    fireEvent.click(screen.getByLabelText('Price'));
    expect(props.setCalculation).toHaveBeenCalledWith({
      kind: 'simple',
      fn: 'MAX',
      fields: ['Qty'],
    });
    fireEvent.change(screen.getByLabelText('Calculation'), { target: { value: 'AVG' } });
    expect(props.setCalculation).toHaveBeenLastCalledWith({
      kind: 'simple',
      fn: 'AVG',
      fields: ['Price', 'Qty'],
    });
  });

  it('dims a locked field’s look', () => {
    panel({ ...FIELD, locked: true });
    fireEvent.click(screen.getByRole('tab', { name: 'Look' }));
    expect(screen.getByLabelText<HTMLSelectElement>('Rotation').disabled).toBe(true);
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Field fill colour' }).disabled,
    ).toBe(true);
  });

  it('asks for a tooltip while there is none, and takes one typed', () => {
    const props = panel(FIELD);
    expect(screen.getByText(NO_TOOLTIP_COPY)).toBeTruthy();
    const tooltip = screen.getByLabelText('Tooltip');
    fireEvent.blur(tooltip);
    expect(props.setProperties).not.toHaveBeenCalled();
    fireEvent.change(tooltip, { target: { value: 'I agree' } });
    fireEvent.keyDown(tooltip, { key: 'Enter' });
    expect(props.setProperties).toHaveBeenCalledWith({ tooltip: 'I agree' });
  });

  it('applies visibility, read-only and required at once', () => {
    const props = panel({ ...FIELD, tooltip: 'I agree', readOnly: true });
    expect(screen.queryByText(NO_TOOLTIP_COPY)).toBeNull();
    fireEvent.change(screen.getByLabelText('Visibility'), { target: { value: 'no-print' } });
    expect(props.setProperties).toHaveBeenCalledWith({ visibility: 'no-print' });
    expect(screen.getByLabelText<HTMLInputElement>('Read-only').checked).toBe(true);
    fireEvent.click(screen.getByLabelText('Read-only'));
    expect(props.setProperties).toHaveBeenCalledWith({ readOnly: false });
    fireEvent.click(screen.getByLabelText('Required'));
    expect(props.setProperties).toHaveBeenCalledWith({ required: true });
  });
});
