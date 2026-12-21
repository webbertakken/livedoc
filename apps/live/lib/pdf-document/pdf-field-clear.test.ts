// fields.md "Filling" (Clear all fields: an Editor's empties every fillable field that holds a value, a Participant's
// the values they filled; one undo step), "Together" (a value's key), "Telemetry and observability".
import { describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import {
  FieldBehaviour,
  PageName,
  PdfLiveChanges,
  type FieldValue,
  type PageField,
  type PageInfo,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { clearFields, valuesToClear } from './pdf-field-clear';
import { filledValues } from './pdf-field-fill';
import { pdfUndo } from './pdf-undo';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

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

const ADA = '0123456789abcdef0123456789abcdef';
const GRACE = 'fedcba9876543210fedcba9876543210';
const value = (name: string, given: FieldValue['value'], byKey?: string): [string, FieldValue] => [
  name,
  { field: name, value: given, by: 'Someone', at: 1, ...(byKey ? { byKey } : {}) },
];

// A name the file fills, a radio group, a list, a tick box, an empty town, a read-only total and a password.
const PAGES: readonly (readonly PageField[])[] = [
  [
    field('name', { value: 'Grace' }),
    field('size', { type: 'radio', onValue: 'Small' }),
    field('size', { type: 'radio', onValue: 'Large' }),
    field('languages', { type: 'list', severalChoices: true }),
  ],
  [
    field('agree', { type: 'tick-box', onValue: 'Yes', value: 'Off' }),
    field('town'),
    field('total', { readOnly: true, value: '25' }),
    field('pin', { password: true }),
  ],
];
const FILLED = new Map([
  value('size', 'Large', ADA),
  value('languages', ['Dutch'], GRACE),
  value('agree', 'Yes', ADA),
  value('town', '', ADA),
]);
const emptied = (values: ReturnType<typeof valuesToClear>) =>
  values.map(({ field, value }) => [field.name, value]);

describe('valuesToClear', () => {
  it('empties, for an Editor, every fillable field that holds a value, each as its type is empty', () => {
    expect(emptied(valuesToClear(PAGES, FILLED, { role: 'edit' }))).toEqual([
      ['name', ''],
      ['size', 'Off'],
      ['languages', []],
      ['agree', 'Off'],
    ]);
  });

  it('empties, for a Participant, the values carrying their key alone', () => {
    expect(emptied(valuesToClear(PAGES, FILLED, { role: 'participate', key: ADA }))).toEqual([
      ['size', 'Off'],
      ['agree', 'Off'],
    ]);
  });

  // fields.md "Filling": a picture field's emptied is no picture.
  it('empties a picture field that holds a picture, and leaves one that holds none', () => {
    const picture = { key: 'e'.repeat(64) as BlobKey, type: 'png' as const, width: 4, height: 4 };
    const photo = field('photo', { type: 'picture' });
    const logo = field('logo', { type: 'picture' });
    const filled = new Map<string, FieldValue>([
      ['photo', { field: 'photo', value: '', picture, by: 'Ada', at: 1 }],
      ['logo', { field: 'logo', value: '', by: 'Ada', at: 1 }],
    ]);
    expect(emptied(valuesToClear([[photo, logo]], filled, { role: 'edit' }))).toEqual([
      ['photo', ''],
    ]);
  });

  it('empties nothing for a Participant with no key: nothing is theirs', () => {
    expect(valuesToClear(PAGES, FILLED, { role: 'participate', key: null })).toEqual([]);
  });
});

describe('clearFields', () => {
  const PAGE = { name: PageName.ofObject(3) } as PageInfo;
  function opened() {
    const doc = PdfLiveChanges.load();
    const undo = pdfUndo(doc);
    return { ready: { binding: { doc }, undo } as never, doc, undo };
  }

  it('writes every value emptied as one undo step, by who cleared, counted and logged', () => {
    const { ready, doc, undo } = opened();
    const values = valuesToClear(PAGES, FILLED, { role: 'edit' });
    clearFields({ ready, page: PAGE, values, by: 'Ada', byKey: ADA, role: 'edit' });
    const held = filledValues(doc);
    expect(
      [...held.values()]
        .map((each) => [each.field, each.value, each.by, each.byKey])
        .toSorted(([a], [b]) => String(a).localeCompare(String(b))),
    ).toEqual([
      ['agree', 'Off', 'Ada', ADA],
      ['languages', [], 'Ada', ADA],
      ['name', '', 'Ada', ADA],
      ['size', 'Off', 'Ada', ADA],
    ]);
    expect(track).toHaveBeenCalledWith('Pdf', 'Cleared', 'Fields');
    expect(debugLog).toHaveBeenCalledWith('[pdf] fields-cleared count=4 role=edit');
    undo.undo();
    expect(filledValues(doc).size).toBe(0);
  });
});
