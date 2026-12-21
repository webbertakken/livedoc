// A built field's name (docs/specs/035-pdf-documents/building-fields.md "Properties": Name): what a name typed for it
// meets. A name of 1 to PDF_FIELD_NAME_MAX_CHARS characters with no empty part between dots; another type's name is
// refused, a date field and a text field being other types here; the same type's name asks to join the two as one
// field, but for a picture field, a button and a signature field, written one box each, which are refused. Which of
// the fields a page reads are the file's own, the fields built here read back out of the file shown set apart. Pure.
import {
  BuiltFields,
  type BuiltField,
  type BuiltFieldId,
  type BuiltFieldType,
  type PageField,
  type PageInfo,
  type PdfFieldType,
} from '@livedoc/pdf-documents';

/** A field by its full name and its type, as a name typed meets it. */
export type PdfNamedField = { readonly name: string; readonly type: PdfFieldType | BuiltFieldType };

/** What a name typed for a built field meets. */
export type PdfNameCheck =
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'malformed'; readonly copy: string }
  | { readonly kind: 'taken'; readonly copy: string }
  /** The name of another field of its type: joined on asking; `with` the built field it joins, null for the file's. */
  | { readonly kind: 'join'; readonly with: BuiltFieldId | null }
  | { readonly kind: 'free' };

export const NAME_MALFORMED_COPY = 'Use up to 255 characters, with no empty part between dots.';
export const JOIN_QUESTION = 'Use the same field in both places?';
export const CHANGE_TYPE_COPY = 'Change type';
export const KEEP_TYPE_COPY = 'Keep';
export const TYPE_KEPT_COPY = 'A field shown in two places keeps its type.';
export const JOIN_COPY = 'Use the same field';
export const KEEP_APART_COPY = 'Keep apart';

/** A field type with its article, as a refusal names it. */
const A_TYPE: Readonly<Record<PdfFieldType | BuiltFieldType, string>> = {
  text: 'a text field',
  date: 'a date field',
  'tick-box': 'a tick box',
  radio: 'a radio button',
  dropdown: 'a dropdown',
  list: 'a list',
  picture: 'a picture field',
  button: 'a button',
  signature: 'a signature field',
};

/** "‘Total’ is already a tick box. Choose another name." */
export const takenCopy = (name: string, type: PdfFieldType | BuiltFieldType): string =>
  `‘${name}’ is already ${A_TYPE[type]}. Choose another name.`;

/** "Make ‘Name’ a date field?" (building-fields.md "Properties": Type). */
export const typeQuestion = (name: string, type: BuiltFieldType): string =>
  `Make ‘${name}’ ${A_TYPE[type]}?`;

/** Whether a built field is shown in two places: another box built with its name, or the file's field of it. */
export const isShownTwice = (
  id: BuiltFieldId,
  built: ReadonlyMap<BuiltFieldId, BuiltField>,
  fileOwn: readonly PdfNamedField[],
): boolean => {
  const name = built.get(id)?.name;
  return (
    [...built].some(([other, field]) => other !== id && field.name === name) ||
    fileOwn.some((field) => field.name === name)
  );
};

/** The types written one box a field, whose name joins none (building-fields.md "In the file"). */
export const ONE_BOX: ReadonlySet<BuiltFieldType> = new Set(['picture', 'button', 'signature']);

/** Whether a field the page reads is one built here: the same name in the same box. */
export const isBuiltShown = (field: PageField, built: readonly BuiltField[]): boolean =>
  built.some(
    (own) =>
      own.name === field.name &&
      own.rect.every((side, at) => Math.abs(side - field.rect[at]!) < 0.5),
  );

/** The file's own fields, every page's as read with those built here set apart; none until read. */
export function fileOwnFields(
  read: readonly (readonly PageField[])[] | null,
  pages: readonly Pick<PageInfo, 'name'>[],
  built: ReadonlyMap<BuiltFieldId, BuiltField>,
): readonly PdfNamedField[] {
  if (!read) return [];
  const all = [...built.values()];
  return read.flatMap((fields, at) => {
    const page = pages[at]?.name;
    const here = all.filter((field) => field.page === page);
    return fields
      .filter((field) => !isBuiltShown(field, here))
      .map(({ name, type }) => ({ name, type }));
  });
}

/** What `typed` meets as the name of the built field `id`. */
export function checkName(
  typed: string,
  id: BuiltFieldId,
  built: ReadonlyMap<BuiltFieldId, BuiltField>,
  fileOwn: readonly PdfNamedField[],
): PdfNameCheck {
  const field = built.get(id);
  if (!field || typed === field.name) return { kind: 'unchanged' };
  if (!BuiltFields.isName(typed)) return { kind: 'malformed', copy: NAME_MALFORMED_COPY };
  const builtOther = [...built].find(([other, { name }]) => other !== id && name === typed);
  const other: PdfNamedField | undefined =
    builtOther?.[1] ?? fileOwn.find(({ name }) => name === typed);
  if (!other) return { kind: 'free' };
  if (other.type !== field.type || ONE_BOX.has(field.type))
    return { kind: 'taken', copy: takenCopy(typed, other.type) };
  return { kind: 'join', with: builtOther?.[0] ?? null };
}
