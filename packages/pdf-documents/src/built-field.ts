// A field built in Editing (docs/specs/035-pdf-documents/building-fields.md "In the file"; live-editing-and-storage.md
// "The layout"): the `fields` root's entry by a fresh id, its type, its full name, its page and its box, and what its
// type holds: a tick box's or a radio button's option, a dropdown's or a list's options, a button's action. Pure: the
// surface, the digest and the bake each read a built field through here.
import { isRecord } from './header-footer';
import { PDF_FIELD_NAME_MAX_CHARS, PDF_FIELD_OPTIONS_MAX, PDF_MAX_COORDINATE } from './limits';
import type { ObjectBounds } from './object-place';
import { PageName } from './page-name';

/** What the field tools make (building-fields.md "The field tools"). */
export const BUILT_FIELD_TYPES = [
  'text',
  'date',
  'tick-box',
  'radio',
  'dropdown',
  'list',
  'picture',
  'button',
  'signature',
] as const;
export type BuiltFieldType = (typeof BUILT_FIELD_TYPES)[number];

/** A button's action: the form's fields emptied, or a page gone to. */
export type BuiltButtonAction = 'reset' | { readonly page: PageName };

type Base<T extends BuiltFieldType> = {
  readonly type: T;
  readonly name: string;
  readonly page: PageName;
  readonly rect: ObjectBounds;
  readonly added: number;
};

/** One member a type, so a field narrows by its type. */
type Each<T extends BuiltFieldType, More> = T extends unknown ? Base<T> & More : never;

export type BuiltField =
  | Each<'text' | 'date' | 'picture' | 'signature', unknown>
  | Each<'tick-box' | 'radio', { readonly option: string }>
  | Each<'dropdown' | 'list', { readonly options: readonly string[] }>
  | Each<'button', { readonly action: BuiltButtonAction }>;

/** A built field's id: `n:<id>`. */
export type BuiltFieldId = string;

/** (default) What a tick box stands for when on where it gives nothing else. */
export const BUILT_TICK_BOX_OPTION = 'Yes';

/** (default) What a new radio button stands for, its own group (building-fields.md "The field tools"). */
export const BUILT_RADIO_OPTION = 'Choice 1';

/** (default) A new dropdown's and list's options. */
export const BUILT_FIELD_OPTIONS: readonly string[] = ['Option 1', 'Option 2', 'Option 3'];

/**
 * (default) A field's size placed by a press, in points as the page shows: wide enough for a line of Helvetica 12 in
 * a text field, a tick box a tick's square, a list three lines (building-fields.md "The field tools"). Safe range: from
 * PDF_OBJECT_MIN_SIZE_PT to a page's side.
 */
export const BUILT_FIELD_SIZES_PT: Readonly<
  Record<BuiltFieldType, { readonly width: number; readonly height: number }>
> = {
  text: { width: 144, height: 22 },
  date: { width: 96, height: 22 },
  'tick-box': { width: 14, height: 14 },
  radio: { width: 14, height: 14 },
  dropdown: { width: 144, height: 22 },
  list: { width: 144, height: 66 },
  picture: { width: 96, height: 96 },
  button: { width: 96, height: 24 },
  signature: { width: 180, height: 48 },
};

/** (default) The word a new field of each type is named with, before its number ("Text 3"). */
export const BUILT_FIELD_WORDS: Readonly<Record<BuiltFieldType, string>> = {
  text: 'Text',
  date: 'Date',
  'tick-box': 'Tick box',
  radio: 'Radio',
  dropdown: 'Dropdown',
  list: 'List',
  picture: 'Picture',
  button: 'Button',
  signature: 'Signature',
};

const escaped = (words: string) => words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const ID = /^n:[A-Za-z0-9_-]{1,64}$/;

const isCoordinate = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= PDF_MAX_COORDINATE;

const isText = (value: unknown, most: number): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= most;

/** A full name: 1 to PDF_FIELD_NAME_MAX_CHARS characters, its parts between dots none empty. */
const isName = (value: unknown): value is string =>
  isText(value, PDF_FIELD_NAME_MAX_CHARS) && value.split('.').every((part) => part !== '');

const KEYS: Readonly<Record<BuiltFieldType, readonly string[]>> = {
  text: [],
  date: [],
  picture: [],
  signature: [],
  'tick-box': ['option'],
  radio: ['option'],
  dropdown: ['options'],
  list: ['options'],
  button: ['action'],
};
const BASE_KEYS = ['type', 'name', 'page', 'rect', 'added'];

function actionOf(value: unknown): BuiltButtonAction | null {
  if (value === 'reset') return 'reset';
  if (!isRecord(value) || Object.keys(value).length !== 1) return null;
  const page = PageName.parse(value.page);
  return page ? { page } : null;
}

export const BuiltFields = {
  /** A fresh id for a field built now. */
  fresh: (): BuiltFieldId => `n:${crypto.randomUUID()}`,
  /**
   * A new field's name: its type's word and one past the highest number any name of `taken` holds after that word,
   * from 1 (building-fields.md "The field tools").
   */
  nameFor: (type: BuiltFieldType, taken: Iterable<string>): string => {
    const word = BUILT_FIELD_WORDS[type];
    const numbered = new RegExp(`^${escaped(word)} (\\d{1,9})$`);
    let highest = 0;
    for (const name of taken) {
      const found = numbered.exec(name);
      if (found) highest = Math.max(highest, Number(found[1]));
    }
    return `${word} ${highest + 1}`;
  },
  /** A new field of `type`, named, on its page in its box, with what its type holds by default. */
  made: (
    type: BuiltFieldType,
    name: string,
    page: PageName,
    rect: ObjectBounds,
    added: number,
  ): BuiltField => {
    const base = { name, page, rect, added };
    switch (type) {
      case 'tick-box':
        return { type, ...base, option: BUILT_TICK_BOX_OPTION };
      case 'radio':
        return { type, ...base, option: BUILT_RADIO_OPTION };
      case 'dropdown':
      case 'list':
        return { type, ...base, options: BUILT_FIELD_OPTIONS };
      case 'button':
        return { type, ...base, action: 'reset' };
      default:
        return { type, ...base };
    }
  },
  isId: (value: unknown): value is BuiltFieldId => typeof value === 'string' && ID.test(value),
  isName,
  /** A built field as its entry holds it, within its limits; null where it is none. */
  parse: (value: unknown): BuiltField | null => {
    if (!isRecord(value)) return null;
    const { type, name, rect, added } = value;
    if (typeof type !== 'string' || !(BUILT_FIELD_TYPES as readonly string[]).includes(type))
      return null;
    const kind = type as BuiltFieldType;
    const allowed = new Set([...BASE_KEYS, ...KEYS[kind]]);
    if (Object.keys(value).some((key) => !allowed.has(key))) return null;
    const page = PageName.parse(value.page);
    if (!isName(name) || !page) return null;
    if (!Array.isArray(rect) || rect.length !== 4 || !rect.every(isCoordinate)) return null;
    const [left, bottom, right, top] = rect as [number, number, number, number];
    if (right <= left || top <= bottom) return null;
    if (!Number.isSafeInteger(added) || (added as number) < 0) return null;
    const base = { name, page, rect: [left, bottom, right, top] as const, added: added as number };
    switch (kind) {
      case 'tick-box':
      case 'radio': {
        const option = value.option ?? (kind === 'tick-box' ? BUILT_TICK_BOX_OPTION : undefined);
        return isText(option, PDF_FIELD_NAME_MAX_CHARS) ? { type: kind, ...base, option } : null;
      }
      case 'dropdown':
      case 'list': {
        const { options } = value;
        if (!Array.isArray(options) || options.length === 0) return null;
        if (options.length > PDF_FIELD_OPTIONS_MAX) return null;
        if (!options.every((option) => isText(option, PDF_FIELD_NAME_MAX_CHARS))) return null;
        return { type: kind, ...base, options: [...options] };
      }
      case 'button': {
        const action = actionOf(value.action);
        return action ? { type: kind, ...base, action } : null;
      }
      default:
        return { type: kind, ...base };
    }
  },
  /** A built field as its entry is put: plain values, whole. */
  written: (field: BuiltField): Readonly<Record<string, unknown>> => ({
    ...field,
    rect: [...field.rect],
    ...('options' in field ? { options: [...field.options] } : {}),
    ...('action' in field && field.action !== 'reset' ? { action: { ...field.action } } : {}),
  }),
} as const;
