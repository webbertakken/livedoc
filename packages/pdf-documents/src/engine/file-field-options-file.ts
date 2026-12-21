// A file's own field's Options, in the file (docs/specs/035-pdf-documents/building-fields.md "A field of the file":
// Options, Written onto its own keys): the alignment, default value, flags, limit and options into the field's `Q`,
// `DV`, `Ff`, `MaxLen` and `Opt`, its other flags kept; a tick box ticked by default, or a radio button chosen so, its
// state's name as the field's `DV`; the glyph into the place's widget's `MK` `CA`.
import { PdfArray, PdfDict, PdfName, PdfNumber, PdfString, type PDF } from '@libpdf/core';
import type { BuiltFieldChoice } from '../built-field';
import {
  BUILT_FIELD_GLYPH_CHARACTERS,
  BUILT_FIELD_OPTION_KEYS,
  type BuiltFieldOptionProperties,
} from '../built-field-option-properties';
import type { FileFieldChange } from '../file-field-change';
import { FIELD_FLAGS } from '../file-field-options';
import { optOf, textOf } from './file-field-properties';
import { fieldOf, fieldValue, flagsOf, formDictOf } from './form-fields';

/** The radio flag of a button field (ISO 32000-2, 12.7.5.2.1). */
const RADIO = 1 << 15;

/** Each flag an Options key sets, and whether the key's `true` sets it or clears it. */
const FLAG_KEYS: readonly (readonly [keyof BuiltFieldOptionProperties, number, boolean])[] = [
  ['multiLine', FIELD_FLAGS.multiLine, true],
  ['password', FIELD_FLAGS.password, true],
  ['comb', FIELD_FLAGS.comb, true],
  ['scrolls', FIELD_FLAGS.doNotScroll, false],
  ['sorted', FIELD_FLAGS.sorted, true],
  ['typing', FIELD_FLAGS.typing, true],
  ['several', FIELD_FLAGS.several, true],
];

const ALIGNMENTS = { left: 0, centre: 1, right: 2 } as const;

/** Whether a change holds any Options key, or a choice's options. */
export const changesOptions = (change: FileFieldChange): boolean =>
  change.choices !== undefined || BUILT_FIELD_OPTION_KEYS.some((key) => change[key] !== undefined);

/** The name of a widget's state when on: its normal appearance's other than Off. */
function onStateOf(pdf: PDF, widget: PdfDict): string | undefined {
  const normal = formDictOf(pdf, formDictOf(pdf, widget.get('AP'))?.get('N'));
  return [...(normal?.keys() ?? [])].map(({ value }) => value).find((name) => name !== 'Off');
}

/** A choice's options as `Opt`: a shown name alone where it is its stored value, else the two. */
const optArray = (choices: readonly BuiltFieldChoice[]) =>
  new PdfArray(
    choices.map(({ text, value }) =>
      text === value
        ? PdfString.fromString(text)
        : PdfArray.of(PdfString.fromString(value), PdfString.fromString(text)),
    ),
  );

/** One place's Options onto its widget and its field; whether it had any. */
export function writeOptions(pdf: PDF, widget: PdfDict, change: FileFieldChange): boolean {
  if (!changesOptions(change)) return false;
  const field = fieldOf(pdf, widget);
  if (change.alignment !== undefined) field.set('Q', PdfNumber.of(ALIGNMENTS[change.alignment]));
  if (change.defaultValue !== undefined)
    if (change.defaultValue === '') field.delete('DV');
    else field.set('DV', PdfString.fromString(change.defaultValue));
  if (change.limit !== undefined)
    if (change.limit === 0) field.delete('MaxLen');
    else field.set('MaxLen', PdfNumber.of(change.limit));
  const was = flagsOf(pdf, field);
  const flags = FLAG_KEYS.reduce((held, [key, flag, sets]) => {
    const value = change[key];
    if (value === undefined) return held;
    return value === sets ? held | flag : held & ~flag;
  }, was);
  if (flags !== was) field.set('Ff', PdfNumber.of(flags));
  if (change.glyph !== undefined) {
    const held = formDictOf(pdf, widget.get('MK'));
    const mk = held ?? new PdfDict();
    if (!held) widget.set('MK', mk);
    mk.set('CA', PdfString.fromString(BUILT_FIELD_GLYPH_CHARACTERS[change.glyph]));
  }
  if (change.ticked !== undefined) {
    const state = onStateOf(pdf, widget);
    const held = textOf(fieldValue(pdf, field, 'DV'));
    if (state && change.ticked) field.set('DV', PdfName.of(state));
    // A radio button not chosen by default takes the group's default away only where it was its own.
    else if (state && ((flags & RADIO) === 0 || held === state)) field.delete('DV');
  }
  if (change.choices) field.set('Opt', optArray(change.choices));
  if (change.defaultOption !== undefined) {
    const choices =
      change.choices ??
      (optOf(fieldValue(pdf, field, 'Opt')) ?? []).map((each) =>
        typeof each === 'string' ? { text: each, value: each } : { text: each[1], value: each[0] },
      );
    const chosen = choices.find(({ text }) => text === change.defaultOption);
    if (chosen) field.set('DV', PdfString.fromString(chosen.value));
    else field.delete('DV');
  }
  return true;
}
