// fields.md "Filling" (a value sent when the field is left, as one undo step; values held as text), "Together" (who
// filled what is the change's author), "Telemetry and observability" (`Field.<Type>`, `[pdf] field-filled`).
import { describe, expect, it, vi } from 'vitest';
import {
  FieldBehaviour,
  PageName,
  PdfLiveChanges,
  type PageField,
  type PageInfo,
} from '@livedoc/pdf-documents';
import type { BlobKey } from '@livedoc/document';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { fillField, filledValues, pdfFieldKind, shownValue } from './pdf-field-fill';
import { pdfUndo } from './pdf-undo';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const PAGE = { name: PageName.ofObject(3) } as PageInfo;
const field = (rest: Partial<PageField> = {}): PageField => ({
  name: 'city',
  type: 'text',
  rect: [0, 0, 10, 10],
  value: 'Delft',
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

function opened() {
  const doc = PdfLiveChanges.load();
  const undo = pdfUndo(doc);
  return { ready: { binding: { doc }, undo } as never, doc, undo };
}

describe('fillField', () => {
  it('holds the value by the field’s full name, with who filled it, as one step of undo', () => {
    const { ready, doc, undo } = opened();
    const sent = fillField({
      ready,
      page: PAGE,
      field: field(),
      value: 'Leiden',
      shown: 'Delft',
      by: 'Ada',
      byKey: null,
    });
    expect(sent).toBe(true);
    expect(PdfLiveChanges.fieldValues(doc)).toEqual([
      { field: 'city', value: 'Leiden', by: 'Ada', at: expect.any(Number) },
    ]);
    expect(debugLog).toHaveBeenCalledWith('[pdf] field-filled type=Text');
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Field.Text');
    undo.undo();
    expect(PdfLiveChanges.fieldValues(doc)).toEqual([]);
  });

  // fields.md "Together": a value carries the filler's key, which makes it theirs to clear.
  it('stamps the filler’s key on the value', () => {
    const { ready, doc } = opened();
    const key = 'adder-key-of-ada';
    fillField({
      ready,
      page: PAGE,
      field: field(),
      value: 'Leiden',
      shown: '',
      by: 'Ada',
      byKey: key,
    });
    expect(PdfLiveChanges.fieldValues(doc)[0]?.byKey).toBe(key);
  });

  it('sends nothing where the field shows that value already', () => {
    const { ready, doc } = opened();
    expect(
      fillField({
        ready,
        page: PAGE,
        field: field(),
        value: 'Delft',
        shown: 'Delft',
        by: 'Ada',
        byKey: null,
      }),
    ).toBe(false);
    expect(
      fillField({
        ready,
        page: PAGE,
        field: field({ type: 'list' }),
        value: ['A', 'B'],
        shown: ['A', 'B'],
        by: 'Ada',
        byKey: null,
      }),
    ).toBe(false);
    expect(PdfLiveChanges.fieldValues(doc)).toEqual([]);
  });

  it('sends nothing for a field nobody fills', () => {
    const { ready } = opened();
    expect(
      fillField({
        ready,
        page: PAGE,
        field: field({ type: 'signature' }),
        value: 'Ada',
        shown: '',
        by: 'Ada',
        byKey: null,
      }),
    ).toBe(false);
  });

  it('holds what the field shows once it is filled', () => {
    const { ready, doc } = opened();
    fillField({
      ready,
      page: PAGE,
      field: field(),
      value: 'Leiden',
      shown: 'Delft',
      by: 'Ada',
      byKey: null,
    });
    expect(shownValue(filledValues(doc), field())).toBe('Leiden');
  });
});

// fields.md "Picture fields": a picture field's value is its picture, with empty text; emptied, no picture.
describe('filling a picture field', () => {
  const photo = field({ name: 'photo', type: 'picture', value: '' });
  const picture = { key: 'c'.repeat(64) as BlobKey, type: 'png' as const, width: 8, height: 6 };

  it('holds the picture with empty text, shows it by its key, and empties it', () => {
    const { ready, doc } = opened();
    const fill = (given: typeof picture | undefined, shown: string) =>
      fillField({
        ready,
        page: PAGE,
        field: photo,
        value: '',
        picture: given,
        shown,
        by: 'Ada',
        byKey: null,
      });
    expect(fill(picture, '')).toBe(true);
    expect(PdfLiveChanges.fieldValues(doc)).toEqual([
      { field: 'photo', value: '', picture, by: 'Ada', at: expect.any(Number) },
    ]);
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Field.Picture');
    const shown = shownValue(filledValues(doc), photo);
    expect(shown).toBe(picture.key);
    expect(fill(picture, picture.key)).toBe(false);
    expect(fill(undefined, picture.key)).toBe(true);
    expect(PdfLiveChanges.fieldValues(doc)[0]).not.toHaveProperty('picture');
    expect(shownValue(filledValues(doc), photo)).toBe('');
  });

  it('reads an unfilled picture field as empty', () => {
    expect(shownValue(new Map(), photo)).toBe('');
  });
});

describe('a field’s kind and value as shown', () => {
  it('names each type a person fills', () => {
    expect(
      [
        field(),
        field({ multiline: true }),
        field({ comb: true }),
        field({ type: 'tick-box' }),
        field({ type: 'radio' }),
        field({ type: 'dropdown' }),
        field({ type: 'list' }),
        field({ type: 'picture' }),
        field({ type: 'button' }),
      ].map(pdfFieldKind),
    ).toEqual([
      'Text',
      'MultiLine',
      'Comb',
      'TickBox',
      'Radio',
      'Dropdown',
      'List',
      'Picture',
      null,
    ]);
  });

  it('reads the file’s value where nothing was filled: a list’s options chosen, a tick’s or Off', () => {
    const none = new Map();
    expect(
      shownValue(
        none,
        field({
          type: 'list',
          options: [
            { label: 'A', chosen: true },
            { label: 'B', chosen: false },
          ],
        }),
      ),
    ).toEqual(['A']);
    expect(shownValue(none, field({ type: 'radio', value: 'blue' }))).toBe('blue');
    expect(shownValue(none, field({ type: 'tick-box', value: '' }))).toBe('Off');
  });
});
