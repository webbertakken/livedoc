import { describe, expect, it } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import { FieldBehaviour, type FieldValue, type PageField } from '@livedoc/pdf-documents';
import { fieldsPanel, fieldTypeWord } from './pdf-fields-panel';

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
const script = (format: string) =>
  FieldBehaviour.read({ keystroke: '', format, validate: '', calculate: '' });

const NOW = new Date(2026, 11, 3, 15, 0);
const filled = (
  name: string,
  value: FieldValue['value'],
  at = new Date(2026, 11, 3, 14, 2),
): [string, FieldValue] => [name, { field: name, value, by: 'Ada', at: at.getTime() }];

// Two pages: a required name filled in the file, a radio group on two places, a read-only total, a hidden field; then
// a required email, a tick box, a button and a field with a script LiveDoc does not run.
const PAGES: readonly (readonly PageField[])[] = [
  [
    field('name', { label: 'Your name', value: 'Grace', required: true }),
    field('size', { type: 'radio', onValue: 'Small' }),
    field('size', { type: 'radio', onValue: 'Large' }),
    field('total', { readOnly: true, value: '25' }),
    field('secret', { hidden: true }),
  ],
  [
    field('email', { required: true }),
    field('agree', { type: 'tick-box', onValue: 'Yes', value: 'Off' }),
    field('send', { type: 'button' }),
    field('shout', { behaviour: script('event.value = event.value.toUpperCase();') }),
  ],
];

const words = (panel: ReturnType<typeof fieldsPanel>) =>
  panel.rows.map((row) => [row.label, row.type, row.state, row.required]);

describe('fieldsPanel', () => {
  // fields.md "The Fields panel": every field once, at its first place, in the tab order; its name, type and state.
  it('lists every shown field once, in order, with its type and state', () => {
    expect(words(fieldsPanel(PAGES, new Map(), NOW, 'en-GB'))).toEqual([
      ['Your name', 'Text', 'Filled', true],
      ['size', 'Radio group', 'Empty', false],
      ['total', 'Text', 'Read-only', false],
      ['email', 'Text', 'Empty', true],
      ['agree', 'Tick box', 'Empty', false],
      ['send', 'Button', '', false],
      ['shout', 'Text', 'Empty', false],
    ]);
  });

  it('says who filled a value in LiveDoc and when: the time today, the day before', () => {
    const panel = fieldsPanel(
      PAGES,
      new Map([
        filled('size', 'Large'),
        filled('agree', 'Yes', new Date(2026, 11, 2, 9, 30)),
        filled('email', ''),
      ]),
      NOW,
      'en-GB',
    );
    const state = (label: string) => panel.rows.find((row) => row.label === label)!.state;
    expect(state('size')).toBe('Filled by Ada, 14:02');
    expect(state('agree')).toBe('Filled by Ada, 2 Dec');
    expect(state('email')).toBe('Empty');
  });

  it('heads with the required fields still to fill, gone once filled', () => {
    expect(fieldsPanel(PAGES, new Map(), NOW, 'en-GB').stillToFill.map((row) => row.name)).toEqual([
      'email',
    ]);
    expect(
      fieldsPanel(PAGES, new Map([filled('email', 'ada@example.com')]), NOW, 'en-GB').stillToFill,
    ).toEqual([]);
  });

  it('counts the fields whose script LiveDoc does not run', () => {
    expect(fieldsPanel(PAGES, new Map(), NOW, 'en-GB').scripted).toBe(1);
  });

  it('places each row where its field first shows, a fillable one as its stop', () => {
    const rows = fieldsPanel(PAGES, new Map(), NOW, 'en-GB').rows;
    expect(rows.map((row) => [row.name, row.page, row.at, row.fillable])).toEqual([
      ['name', 0, 0, true],
      ['size', 0, 1, true],
      ['total', 0, 3, false],
      ['email', 1, 0, true],
      ['agree', 1, 1, true],
      ['send', 1, 2, false],
      ['shout', 1, 3, true],
    ]);
  });
});

describe('fieldTypeWord', () => {
  it('names each type, a text field by its kind', () => {
    expect(
      [
        field('a', { multiline: true }),
        field('a', { comb: true }),
        field('a', { password: true }),
        field('a', { behaviour: script('AFDate_FormatEx("dd/mm/yyyy");') }),
        field('a', { type: 'dropdown' }),
        field('a', { type: 'list' }),
        field('a', { type: 'picture' }),
        field('a', { type: 'signature' }),
      ].map(fieldTypeWord),
    ).toEqual([
      'Multi-line',
      'Comb',
      'Password',
      'Date',
      'Dropdown',
      'List',
      'Picture',
      'Signature',
    ]);
  });

  // fields.md "Picture fields": a picture field is filled while it holds a picture, empty without one.
  it('says a picture field is filled while it holds a picture', () => {
    const photo = field('photo', { type: 'picture' });
    const picture = { key: 'd'.repeat(64) as BlobKey, type: 'png' as const, width: 4, height: 4 };
    const held = (given?: typeof picture): ReadonlyMap<string, FieldValue> =>
      new Map([
        [
          'photo',
          { field: 'photo', value: '', by: 'Ada', at: 1, ...(given ? { picture: given } : {}) },
        ],
      ]);
    const now = new Date(1);
    expect(fieldsPanel([[photo]], new Map(), now).rows[0]!.state).toBe('Empty');
    expect(fieldsPanel([[photo]], held(), now).rows[0]!.state).toBe('Empty');
    expect(fieldsPanel([[photo]], held(picture), now).rows[0]!.state).toMatch(/^Filled by Ada, /);
  });
});
