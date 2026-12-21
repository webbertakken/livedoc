// @vitest-environment jsdom
// fields.md "Filling" (a real control; shows its value only while it holds the keys; sent when left, on Enter or once
// typing rests; Escape leaves without the change; a comb; a list the page cannot draw), "A password field takes no
// value in LiveDoc", "Keyboard and accessibility" (named controls, required said).
import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import {
  FieldBehaviour,
  PDF_FIELD_IDLE_MS,
  type FieldValue,
  type PageField,
  type PageMatrix,
} from '@livedoc/pdf-documents';
import { NOTHING_REMEMBERED, type PdfPageFilling } from '@/lib/pdf-document/usePdfFieldFilling';
import { PdfPageFields, PICTURE_FIELD_COPY } from './PdfPageFields';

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
  visibility: 'visible',
  id: null,
  multiline: false,
  comb: false,
  maxLength: 0,
  password: false,
  severalChoices: false,
  signed: false,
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
    highlight = false,
    tab = () => false,
    choosePicture = null,
    remembered = NOTHING_REMEMBERED,
  }: {
    taking?: boolean;
    filled?: ReadonlyMap<string, FieldValue>;
    highlight?: boolean;
    tab?: PdfPageFilling['tab'];
    choosePicture?: PdfPageFilling['choosePicture'];
    remembered?: PdfPageFilling['remembered'];
  } = {},
) {
  const filling: PdfPageFilling = {
    filled,
    filling: taking,
    fill: vi.fn<PdfPageFilling['fill']>(() => true),
    choosePicture,
    leave: vi.fn(),
    highlight,
    remembered,
    tab: vi.fn(tab),
  };
  const view = render(
    <PdfPageFields
      index={2}
      matrix={MATRIX}
      width={612}
      height={792}
      cssPerPoint={1}
      fields={list}
      filling={filling}
    />,
  );
  return { view, fill: vi.mocked(filling.fill), leave: filling.leave, tab: vi.mocked(filling.tab) };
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
      2,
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
    expect(fill).toHaveBeenCalledWith(2, expect.anything(), 'Lei', '');
  });

  it('accepts a single line with Enter and gives the pages the keys', () => {
    const { view, fill, leave } = fields([field('city')]);
    const box = view.getByRole('textbox');
    box.focus();
    fireEvent.change(box, { target: { value: 'Delft' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(fill).toHaveBeenCalledWith(2, expect.anything(), 'Delft', '');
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
    expect(fill).toHaveBeenCalledWith(2, expect.anything(), 'Off', 'Yes');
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
      2,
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
    expect(fill).toHaveBeenCalledWith(2, expect.anything(), 'Option 3', 'Option 2');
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
    expect(fill).toHaveBeenCalledWith(2, expect.anything(), 'Narnia', '');
  });

  // fields.md "Filling" (remembered entries): offered under a text field as it is typed in; a value typed and taken
  // is kept as the field is left, one only entered is not, nor anything in a read-only field.
  it('offers a text field’s remembered entries, and keeps a value typed and left', () => {
    const remember = vi.fn();
    const offered = vi.fn(() => ['Ada', 'Bo']);
    const { view, fill } = fields(
      [field('name', { value: 'Cy' }), field('id', { readOnly: true })],
      {
        remembered: { offered, remember },
      },
    );
    // Offered entries make it a combobox, as a dropdown of one's own value is.
    const box = view.getByRole('combobox', { name: 'name' }) as HTMLInputElement;
    expect(offered).toHaveBeenCalledWith(expect.objectContaining({ name: 'name' }), 'Cy');
    expect(box.list?.querySelectorAll('option')).toHaveLength(2);
    fireEvent.focus(box);
    fireEvent.blur(box);
    expect(remember).not.toHaveBeenCalled();
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: 'Ada' } });
    fireEvent.blur(box);
    expect(fill).toHaveBeenCalled();
    expect(remember).toHaveBeenCalledWith(expect.objectContaining({ name: 'name' }), 'Ada');
    expect((view.getByRole('textbox', { name: 'id' }) as HTMLInputElement).list).toBeNull();
  });

  it('keeps nothing left with Escape', () => {
    const remember = vi.fn();
    const { view } = fields([field('n')], {
      remembered: { offered: () => undefined, remember },
    });
    const box = view.getByRole('textbox', { name: 'n' });
    expect(view.container.querySelector('datalist')).toBeNull();
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: 'kept' } });
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(remember).not.toHaveBeenCalled();
  });

  it('sends a list’s options chosen', () => {
    const { view, fill } = fields([
      field('languages', { type: 'list', severalChoices: true, options: options(1) }),
    ]);
    const list = view.getByRole('listbox', { name: 'languages' });
    const [, second] = view.getAllByRole('option') as HTMLOptionElement[];
    second!.selected = true;
    fireEvent.change(list);
    expect(fill).toHaveBeenCalledWith(2, expect.anything(), ['Option 1', 'Option 2'], ['Option 1']);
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
  it('lays no control over a hidden, password, button or signature field', () => {
    const { view } = fields([
      field('unseen', { hidden: true }),
      field('secret', { password: true }),
      field('send', { type: 'button' }),
      field('signature', { type: 'signature' }),
    ]);
    expect(view.container.childElementCount).toBe(0);
  });

  // "A read-only field is still a control a screen reader finds, named and said read-only, but it takes no value, no
  // press and no place in the tab order."
  it('lays a read-only field as a control said read-only, out of the tab order, taking nothing', () => {
    const { view, fill } = fields([
      field('total', { readOnly: true, value: '25' }),
      field('agree', { type: 'tick-box', readOnly: true, onValue: 'Yes', value: 'Off', on: false }),
    ]);
    const total = view.getByRole('textbox', { name: 'total' }) as HTMLInputElement;
    expect(total.readOnly).toBe(true);
    expect(total.getAttribute('aria-readonly')).toBe('true');
    expect(total.tabIndex).toBe(-1);
    expect(total.className).toContain('pointer-events-none');
    const tick = view.getByRole('checkbox', { name: 'agree' }) as HTMLInputElement;
    expect(tick.getAttribute('aria-readonly')).toBe('true');
    expect(tick.tabIndex).toBe(-1);
    fireEvent.click(tick);
    expect(tick.checked).toBe(false);
    fireEvent.focus(total);
    fireEvent.change(total, { target: { value: '99' } });
    fireEvent.blur(total);
    expect(fill).not.toHaveBeenCalled();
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
    expect(fill).toHaveBeenCalledWith(2, expect.anything(), '12', '');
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
    expect(fill).toHaveBeenCalledWith(2, expect.anything(), '12.5', '');
  });

  it('offers a date field the browser’s date picker, its date sent in the field’s format', () => {
    const { view, fill } = fields([
      field('due', { behaviour: scripted({ format: 'AFDate_FormatEx("dd/mm/yyyy")' }) }),
    ]);
    const picker = view.getByLabelText('Choose a date for due');
    expect(picker.getAttribute('type')).toBe('date');
    fireEvent.change(picker, { target: { value: '2026-11-21' } });
    expect(fill).toHaveBeenCalledWith(2, expect.anything(), '21/11/2026', '');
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

// fields.md "Filling": tab order (each control its page and its place in the page's order; Tab and ⇧Tab move through
// it, else the page's own keys go on), Highlight fields (fillable fields tinted, required ones outlined twice as wide).
describe('moving through the fields', () => {
  it('marks each control with its page and its place in the page’s tab order', () => {
    const { view } = fields([field('given'), field('ref', { readOnly: true }), field('town')]);
    const places = [...view.container.querySelectorAll<HTMLElement>('[data-pdf-field]')].map(
      (control) => [
        control.dataset.pdfField,
        control.dataset.pdfFieldPage,
        control.dataset.pdfFieldAt,
      ],
    );
    expect(places).toEqual([
      ['given', '2', '0'],
      ['ref', '2', '1'],
      ['town', '2', '2'],
    ]);
  });

  it('asks the order for Tab and ⇧Tab, and keeps the browser’s Tab where it answers none', () => {
    const { view, tab } = fields([field('given'), field('town')], {
      tab: (from) => from.name === 'given',
    });
    const [given, town] = view.getAllByRole('textbox');
    expect(fireEvent.keyDown(given!, { key: 'Tab' })).toBe(false);
    expect(tab).toHaveBeenLastCalledWith({ page: 2, at: 0, name: 'given' }, false);
    expect(fireEvent.keyDown(town!, { key: 'Tab', shiftKey: true })).toBe(true);
    expect(tab).toHaveBeenLastCalledWith({ page: 2, at: 1, name: 'town' }, true);
    fireEvent.keyDown(town!, { key: 'Tab', ctrlKey: true });
    expect(tab).toHaveBeenCalledTimes(2);
  });

  // keyboard-shortcuts.md "Fields": Tick or untick, Space or Enter.
  it('ticks and unticks a tick box with Enter', () => {
    const { view, fill } = fields([
      field('agree', { type: 'tick-box', value: 'Off', on: false, onValue: 'Yes' }),
    ]);
    fireEvent.keyDown(view.getByRole('checkbox'), { key: 'Enter' });
    expect(fill).toHaveBeenCalledWith(2, expect.anything(), 'Yes', 'Off');
  });

  it('tints every fillable field while Highlight fields is on, a required one edged twice as wide', () => {
    const list = [
      field('given', { required: true }),
      field('town'),
      field('ref', { readOnly: true }),
    ];
    const tints = (highlight: boolean) =>
      [
        ...fields(list, { highlight }).view.container.querySelectorAll<HTMLElement>(
          '[data-pdf-field-tint]',
        ),
      ].map((tint) => [
        tint.dataset.pdfFieldTint,
        tint.getAttribute('aria-hidden'),
        tint.className.includes('outline-2'),
      ]);
    expect(tints(true)).toEqual([
      ['given', 'true', true],
      ['town', 'true', false],
    ]);
    expect(tints(false)).toEqual([]);
  });
});

// fields.md "Picture fields": a button that asks for a picture, Delete or ⌫ emptying it; read-only where no picture
// may be sent.
describe('a picture field', () => {
  const photo = field('photo', { type: 'picture', label: 'Photo', value: '' });
  const picture = { key: 'f'.repeat(64) as BlobKey, type: 'png' as const, width: 4, height: 4 };

  it('is a button named for its field that asks for a picture when pressed', () => {
    const choosePicture = vi.fn();
    const { view } = fields([photo], { choosePicture });
    const button = view.getByRole('button', { name: 'Photo' });
    expect(button.getAttribute('aria-description')).toBe(PICTURE_FIELD_COPY.choose);
    fireEvent.click(button);
    expect(choosePicture).toHaveBeenCalledWith(2, photo);
  });

  it('empties its picture on Delete or ⌫', () => {
    const filled = new Map<string, FieldValue>([
      ['photo', { field: 'photo', value: '', picture, by: 'Ada', at: 1 }],
    ]);
    const { view, fill } = fields([photo], { choosePicture: vi.fn(), filled });
    for (const key of ['Delete', 'Backspace'])
      fireEvent.keyDown(view.getByRole('button', { name: 'Photo' }), { key });
    expect(fill).toHaveBeenCalledTimes(2);
    expect(fill).toHaveBeenCalledWith(2, photo, '', picture.key);
  });

  it('is read-only and asks for nothing where no picture may be sent', () => {
    const { view, fill } = fields([photo]);
    const button = view.getByRole('button', { name: 'Photo' });
    expect(button.getAttribute('aria-readonly')).toBe('true');
    expect(button.getAttribute('aria-description')).toBe(PICTURE_FIELD_COPY.none);
    fireEvent.keyDown(button, { key: 'Delete' });
    expect(fill).not.toHaveBeenCalled();
  });
});
