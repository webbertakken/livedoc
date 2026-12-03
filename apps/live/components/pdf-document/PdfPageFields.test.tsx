// @vitest-environment jsdom
// fields.md "Filling" (a real control; shows its value only while it holds the keys; sent when left, on Enter or once
// typing rests; Escape leaves without the change; a comb; a list the page cannot draw), "A password field takes no
// value in LiveDoc", "Keyboard and accessibility" (named controls, required said).
import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FieldBehaviour,
  PDF_FIELD_IDLE_MS,
  type FieldValue,
  type PageField,
  type PageMatrix,
} from '@livedoc/pdf-documents';
import type { PdfPageFilling } from '@/lib/pdf-document/usePdfFieldFilling';
import { PdfPageFields } from './PdfPageFields';

// A US Letter page drawn at 1 point a pixel, the right way up.
const MATRIX: PageMatrix = [1, 0, 0, -1, 0, 792];

const field = (name: string, rest: Partial<PageField> = {}): PageField => ({
  name,
  type: 'text',
  rect: [72, 680, 272, 700],
  value: '',
  on: null,
  onValue: '',
  options: [],
  label: '',
  readOnly: false,
  required: false,
  hidden: false,
  multiline: false,
  comb: false,
  maxLength: 0,
  password: false,
  severalChoices: false,
  ownValue: false,
  behaviour: FieldBehaviour.none(),
  ...rest,
});
const options = (...chosen: number[]) =>
  [1, 2, 3].map((n) => ({ label: `Option ${n}`, chosen: chosen.includes(n) }));
const filledWith = (name: string, value: FieldValue['value']): ReadonlyMap<string, FieldValue> =>
  new Map([[name, { field: name, value, by: 'Ada', at: 1 }]]);

function fields(
  list: readonly PageField[],
  {
    taking = true,
    filled = new Map(),
  }: { taking?: boolean; filled?: ReadonlyMap<string, FieldValue> } = {},
) {
  const filling: PdfPageFilling = {
    filled,
    filling: taking,
    fill: vi.fn<PdfPageFilling['fill']>(() => true),
    leave: vi.fn(),
  };
  const view = render(
    <PdfPageFields
      index={0}
      matrix={MATRIX}
      width={612}
      height={792}
      cssPerPoint={1}
      fields={list}
      filling={filling}
    />,
  );
  return { view, fill: vi.mocked(filling.fill), leave: filling.leave };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('a text field', () => {
  it('is a control named for its field, over its place, its value shown only while it holds the keys', () => {
    const { view } = fields([field('city', { label: 'City', value: 'Delft', required: true })]);
    const box = view.getByRole('textbox', { name: 'City' });
    expect((box as HTMLInputElement).value).toBe('Delft');
    expect(box.getAttribute('aria-required')).toBe('true');
    expect(box.className).toContain('opacity-0');
    expect(box.className).toContain('focus:opacity-100');
    expect(parseFloat(box.style.left)).toBeCloseTo((72 / 612) * 100);
    expect(parseFloat(box.style.top)).toBeCloseTo((92 / 792) * 100);
  });

  it('sends what was typed when it is left, as the field’s value', () => {
    const { view, fill } = fields([field('city', { value: 'Delft' })]);
    const box = view.getByRole('textbox', { name: 'city' });
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: 'Leiden' } });
    expect(fill).not.toHaveBeenCalled();
    fireEvent.blur(box);
    expect(fill).toHaveBeenCalledWith(
      0,
      expect.objectContaining({ name: 'city' }),
      'Leiden',
      'Delft',
    );
  });

  it('sends what was typed once typing rests', () => {
    vi.useFakeTimers();
    const { view, fill } = fields([field('city')]);
    const box = view.getByRole('textbox');
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: 'Lei' } });
    act(() => {
      vi.advanceTimersByTime(PDF_FIELD_IDLE_MS - 1);
    });
    expect(fill).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(fill).toHaveBeenCalledWith(0, expect.anything(), 'Lei', '');
  });

  it('accepts a single line with Enter and gives the pages the keys', () => {
    const { view, fill, leave } = fields([field('city')]);
    const box = view.getByRole('textbox');
    box.focus();
    fireEvent.change(box, { target: { value: 'Delft' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(fill).toHaveBeenCalledWith(0, expect.anything(), 'Delft', '');
    expect(leave).toHaveBeenCalled();
  });

  it('leaves with Escape without the change, giving back the value it was entered with', () => {
    const { view, fill, leave } = fields([field('city', { value: 'Delft' })]);
    const box = view.getByRole('textbox');
    box.focus();
    fireEvent.change(box, { target: { value: 'Leiden' } });
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(fill.mock.calls.map((call) => call[2])).toEqual(['Delft']);
    expect(leave).toHaveBeenCalled();
    expect((box as HTMLInputElement).value).toBe('Delft');
  });

  it('takes Enter as a new line in a multi-line field', () => {
    const { view, fill } = fields([field('notes', { multiline: true })]);
    const box = view.getByRole('textbox');
    expect(box.tagName).toBe('TEXTAREA');
    box.focus();
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(fill).not.toHaveBeenCalled();
  });

  it('takes no more than the field’s length, and spaces a comb’s letters one to a box', () => {
    const { view } = fields([field('postcode', { comb: true, maxLength: 5 })]);
    const box = view.getByRole('textbox');
    expect(box.getAttribute('maxLength')).toBe('5');
    expect(box.style.letterSpacing).toContain('40px');
  });

  it('shows a value filled in LiveDoc over the file’s', () => {
    const { view } = fields([field('city', { value: 'Delft' })], {
      filled: filledWith('city', 'Leiden'),
    });
    expect((view.getByRole('textbox') as HTMLInputElement).value).toBe('Leiden');
  });
});

describe('pressed and chosen fields', () => {
  it('sends a tick box’s on value, or Off', () => {
    const { view, fill } = fields([
      field('agree', { type: 'tick-box', value: 'Yes', on: true, onValue: 'Yes' }),
    ]);
    const tick = view.getByRole('checkbox', { name: 'agree' });
    expect((tick as HTMLInputElement).checked).toBe(true);
    fireEvent.click(tick);
    expect(fill).toHaveBeenCalledWith(0, expect.anything(), 'Off', 'Yes');
  });

  it('groups a radio group’s buttons and sends the one pressed', () => {
    const { view, fill } = fields([
      field('colour', {
        type: 'radio',
        value: 'blue',
        on: false,
        onValue: 'red',
        rect: [72, 640, 92, 660],
      }),
      field('colour', {
        type: 'radio',
        value: 'blue',
        on: true,
        onValue: 'blue',
        rect: [72, 600, 92, 620],
      }),
    ]);
    const [red, blue] = view.getAllByRole('radio');
    expect(red!.getAttribute('name')).toBe(blue!.getAttribute('name'));
    expect((blue as HTMLInputElement).checked).toBe(true);
    fireEvent.click(red!);
    expect(fill).toHaveBeenCalledWith(
      0,
      expect.objectContaining({ onValue: 'red' }),
      'red',
      'blue',
    );
  });

  it('sends a dropdown’s option chosen', () => {
    const { view, fill } = fields([
      field('country', { type: 'dropdown', value: 'Option 2', options: options(2) }),
    ]);
    const choice = view.getByRole('combobox', { name: 'country' });
    expect((choice as HTMLInputElement).value).toBe('Option 2');
    fireEvent.change(choice, { target: { value: 'Option 3' } });
    expect(fill).toHaveBeenCalledWith(0, expect.anything(), 'Option 3', 'Option 2');
  });

  it('types a dropdown’s value of one’s own, its options offered', () => {
    const { view, fill } = fields([
      field('country', { type: 'dropdown', ownValue: true, options: options() }),
    ]);
    const box = view.getByRole('combobox', { name: 'country' });
    expect(view.container.querySelectorAll('datalist option')).toHaveLength(3);
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: 'Narnia' } });
    fireEvent.blur(box);
    expect(fill).toHaveBeenCalledWith(0, expect.anything(), 'Narnia', '');
  });

  it('sends a list’s options chosen', () => {
    const { view, fill } = fields([
      field('languages', { type: 'list', severalChoices: true, options: options(1) }),
    ]);
    const list = view.getByRole('listbox', { name: 'languages' });
    const [, second] = view.getAllByRole('option') as HTMLOptionElement[];
    second!.selected = true;
    fireEvent.change(list);
    expect(fill).toHaveBeenCalledWith(0, expect.anything(), ['Option 1', 'Option 2'], ['Option 1']);
  });

  it('shows a list filled with several options in every mode, which the page cannot draw', () => {
    const { view } = fields(
      [field('languages', { type: 'list', severalChoices: true, options: options(1) })],
      { taking: false, filled: filledWith('languages', ['Option 1', 'Option 3']) },
    );
    const list = view.getByRole('listbox');
    expect((list as HTMLSelectElement).disabled).toBe(true);
    expect(list.className).not.toContain('opacity-0');
    expect([...(list as HTMLSelectElement).selectedOptions].map((option) => option.value)).toEqual([
      'Option 1',
      'Option 3',
    ]);
  });
});

describe('fields that take no value', () => {
  it('lays no control over a read-only, hidden, password, button or signature field', () => {
    const { view } = fields([
      field('notes', { readOnly: true }),
      field('unseen', { hidden: true }),
      field('secret', { password: true }),
      field('send', { type: 'button' }),
      field('signature', { type: 'signature' }),
    ]);
    expect(view.container.childElementCount).toBe(0);
  });

  it('lays none while fields take no values', () => {
    const { view } = fields([field('city'), field('agree', { type: 'tick-box', onValue: 'Yes' })], {
      taking: false,
    });
    expect(view.container.childElementCount).toBe(0);
  });
});

// fields.md "Formats and calculations": a value checked as it is left by the field's own functions; a date field's
// picker; a script not run marked.
describe('a field’s own behaviour', () => {
  const scripted = (scripts: Partial<Record<'keystroke' | 'format' | 'validate', string>>) =>
    FieldBehaviour.read({ keystroke: '', format: '', validate: '', calculate: '', ...scripts });

  it('keeps a value its keystroke function refuses, outlined with the reason, and sends none', () => {
    const { view, fill } = fields([
      field('qty', {
        behaviour: scripted({ keystroke: 'AFNumber_Keystroke(0, 0, 0, 0, "", true)' }),
      }),
    ]);
    const box = view.getByRole('textbox');
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: 'many' } });
    fireEvent.blur(box);
    expect(fill).not.toHaveBeenCalled();
    expect(view.getByRole('alert').textContent).toBe('Enter a number.');
    expect(box.getAttribute('aria-invalid')).toBe('true');
    expect(box.getAttribute('aria-describedby')).toBe(view.getByRole('alert').id);
    expect((box as HTMLInputElement).value).toBe('many');
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: '12' } });
    fireEvent.blur(box);
    expect(fill).toHaveBeenCalledWith(0, expect.anything(), '12', '');
    expect(view.queryByRole('alert')).toBeNull();
  });

  it('refuses a number outside its range, and sends nothing as typing rests on it', () => {
    vi.useFakeTimers();
    const { view, fill } = fields([
      field('price', { behaviour: scripted({ validate: 'AFRange_Validate(true, 1, true, 100)' }) }),
    ]);
    const box = view.getByRole('textbox');
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: '150' } });
    act(() => {
      vi.advanceTimersByTime(PDF_FIELD_IDLE_MS);
    });
    expect(fill).not.toHaveBeenCalled();
    fireEvent.blur(box);
    expect(view.getByRole('alert').textContent).toBe('Enter a number from 1 to 100.');
  });

  it('sends a comma style’s number written with a point', () => {
    const { view, fill } = fields([
      field('amount', {
        behaviour: scripted({ keystroke: 'AFNumber_Keystroke(2, 2, 0, 0, "", true)' }),
      }),
    ]);
    const box = view.getByRole('textbox');
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: '12,5' } });
    fireEvent.blur(box);
    expect(fill).toHaveBeenCalledWith(0, expect.anything(), '12.5', '');
  });

  it('offers a date field the browser’s date picker, its date sent in the field’s format', () => {
    const { view, fill } = fields([
      field('due', { behaviour: scripted({ format: 'AFDate_FormatEx("dd/mm/yyyy")' }) }),
    ]);
    const picker = view.getByLabelText('Choose a date for due');
    expect(picker.getAttribute('type')).toBe('date');
    fireEvent.change(picker, { target: { value: '2026-11-21' } });
    expect(fill).toHaveBeenCalledWith(0, expect.anything(), '21/11/2026', '');
  });

  it('marks a field with a script LiveDoc does not run', () => {
    const { view } = fields([
      field('shout', {
        behaviour: scripted({ format: 'event.value = event.value.toUpperCase();' }),
      }),
    ]);
    expect(view.getByRole('img').getAttribute('aria-label')).toBe(
      'shout: This field has a custom script, which LiveDoc doesn’t run.',
    );
  });

  it('lays neither picker nor mark while fields take no values', () => {
    const { view } = fields(
      [
        field('due', {
          behaviour: scripted({ format: 'AFDate_FormatEx("dd/mm/yyyy")', validate: 'x()' }),
        }),
      ],
      { taking: false },
    );
    expect(view.container.childElementCount).toBe(0);
  });
});
