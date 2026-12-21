// @vitest-environment jsdom
// docs/specs/035-pdf-documents/fields.md "Filling" (Clear all fields: asked first, one undo step, dimmed where nothing is
// left to empty), "Share roles" (a Participant clears their own values), "Errors" (what it asks).
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  FieldBehaviour,
  PageName,
  PdfLiveChanges,
  type FieldValue,
  type PageField,
} from '@livedoc/pdf-documents';
import { filledValues } from './pdf-field-fill';
import { FILL_IN_CLEAR_ALL_FIELDS } from './pdf-menus';
import { pdfUndo } from './pdf-undo';
import { usePdfFieldClearing } from './usePdfFieldClearing';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const field = (name: string, value = ''): PageField => ({
  name,
  type: 'text',
  rect: [0, 0, 10, 10],
  value,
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
});

const ADA = '0123456789abcdef0123456789abcdef';
const FIELDS = [[field('name', 'Grace'), field('town')]];
const theirs = (name: string, value: string): [string, FieldValue] => [
  name,
  { field: name, value, by: 'Ada', at: 1, byKey: ADA },
];

function render(editor: boolean, filled: ReadonlyMap<string, FieldValue>, filling = true) {
  const doc = PdfLiveChanges.load();
  const undo = pdfUndo(doc);
  const ready = {
    binding: { doc },
    undo,
    pages: [{ name: PageName.ofObject(3) }],
  } as never;
  const view = renderHook(() =>
    usePdfFieldClearing({
      ready,
      fields: FIELDS,
      filled,
      editor,
      author: 'Ada',
      authorKey: ADA,
      page: 0,
      filling,
    }),
  );
  return { ...view, doc, undo };
}

describe('Clear all fields', () => {
  it('asks an Editor first, and empties every field holding a value as one step once answered', () => {
    const { result, doc, undo } = render(true, new Map([theirs('town', 'Delft')]));
    act(() => result.current.actions[FILL_IN_CLEAR_ALL_FIELDS]!.run());
    expect(result.current.asking).toEqual({
      title: 'Clear all fields?',
      message: 'Every field you can fill is emptied for everyone.',
    });
    expect(filledValues(doc).size).toBe(0);
    act(() => result.current.confirm());
    expect(result.current.asking).toBeNull();
    expect([...filledValues(doc).values()].map((each) => [each.field, each.value])).toEqual([
      ['name', ''],
      ['town', ''],
    ]);
    undo.undo();
    expect(filledValues(doc).size).toBe(0);
  });

  it('asks a Participant about the values they filled', () => {
    const { result } = render(false, new Map([theirs('town', 'Delft')]));
    act(() => result.current.actions[FILL_IN_CLEAR_ALL_FIELDS]!.run());
    expect(result.current.asking).toEqual({
      title: 'Clear your values?',
      message: 'The 1 value you filled is emptied for everyone.',
    });
  });

  it('clears nothing when the question is cancelled', () => {
    const { result, doc } = render(true, new Map());
    act(() => result.current.actions[FILL_IN_CLEAR_ALL_FIELDS]!.run());
    act(() => result.current.cancel());
    expect(result.current.asking).toBeNull();
    expect(filledValues(doc).size).toBe(0);
  });

  it('is dimmed where nothing is left to empty, and absent where fields take no values', () => {
    expect(
      render(false, new Map()).result.current.actions[FILL_IN_CLEAR_ALL_FIELDS]?.disabled,
    ).toBe(true);
    expect(render(true, new Map(), false).result.current.actions).toEqual({});
  });
});
