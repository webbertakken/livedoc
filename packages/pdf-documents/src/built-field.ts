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
