// @vitest-environment jsdom
// docs/specs/035-pdf-documents/fields.md "The Fields panel": every field once in tab order, its type and state; Still
// to fill while a required field is empty; the count of scripts not run; a press goes to the field; reading, none and
// failed said.
import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FieldBehaviour, type FieldValue, type PageField } from '@livedoc/pdf-documents';
import { FIELDS_COPY, PdfFieldsPanel } from './PdfFieldsPanel';

const field = (name: string, rest: Partial<PageField> = {}): PageField => ({
  name,
  type: 'text',
  rect: [0, 0, 10, 10],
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
  signed: false,
  ownValue: false,
  behaviour: FieldBehaviour.none(),
  ...rest,
});
const scripted = FieldBehaviour.read({
  keystroke: '',
  format: 'event.value = 1;',
  validate: '',
  calculate: '',
});

const PAGES = [
  [field('name', { label: 'Your name', required: true }), field('town', { value: 'Delft' })],
  [field('a', { behaviour: scripted }), field('b', { behaviour: scripted })],
];

const panel = (
  read: Parameters<typeof PdfFieldsPanel>[0]['read'],
  filled = new Map<string, FieldValue>(),
) => {
  const onGo = vi.fn();
  return { onGo, ...render(<PdfFieldsPanel read={read} filled={filled} onGo={onGo} />) };
};

describe('the Fields panel', () => {
  it('lists every field with its type and state, the required ones still to fill at the head', () => {
    const view = panel({ fields: PAGES, failed: false });
    const all = view.getByRole('list', { name: 'All fields' });
    expect([...all.querySelectorAll('button')].map((row) => row.textContent)).toEqual([
      'Your nameText · Empty · Required',
      'townText · Filled',
      'aText · Empty',
      'bText · Empty',
    ]);
    const still = view.getByRole('list', { name: 'Still to fill, 1 field' });
    expect(still.textContent).toContain('Your name');
    expect(
      view.getByText('2 fields have a custom script, which LiveDoc doesn’t run.'),
    ).toBeTruthy();
  });

  it('drops Still to fill once its fields are filled', () => {
    const view = panel(
      { fields: PAGES, failed: false },
      new Map([['name', { field: 'name', value: 'Ada', by: 'Ada', at: Date.now() }]]),
    );
    expect(view.queryByRole('list', { name: /Still to fill/ })).toBeNull();
  });

  it('goes to a field pressed', () => {
    const view = panel({ fields: PAGES, failed: false });
    fireEvent.click(view.getByRole('button', { name: /^town/ }));
    expect(view.onGo).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'town', page: 0, at: 1 }),
    );
  });

  it('says one script in the singular', () => {
    const view = panel({ fields: [[field('a', { behaviour: scripted })]], failed: false });
    expect(view.getByText('1 field has a custom script, which LiveDoc doesn’t run.')).toBeTruthy();
  });

  it('says while it reads, where there are none, and where they could not be read', () => {
    expect(panel({ fields: null, failed: false }).getByRole('status').textContent).toBe(
      FIELDS_COPY.reading,
    );
    expect(panel({ fields: [[], []], failed: false }).getByText(FIELDS_COPY.none)).toBeTruthy();
    expect(panel({ fields: null, failed: true }).getByRole('alert').textContent).toBe(
      FIELDS_COPY.failed,
    );
  });
});
