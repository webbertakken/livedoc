// A field of the file's Options as read (docs/specs/035-pdf-documents/building-fields.md "A field of the file":
// Options): a text field's `Q`, `DV`, flags and `MaxLen`; a tick box's and a radio button's glyph from its `MK` `CA`
// and whether it is on by default; a dropdown's and a list's `Opt`, flags and default; on the panel's choices, a glyph
// the panel does not offer kept apart. Pure: the engine hands the keys it read, each the field's own or the nearest
// above.
import type { BuiltFieldChoice } from './built-field';
import {
  BUILT_FIELD_GLYPH_CHARACTERS,
  optionDefaultsOf,
  type BuiltFieldAlignment,
  type BuiltFieldGlyph,
  type BuiltFieldOptionProperties,
} from './built-field-option-properties';
import type { BuiltFieldLook } from './built-field-look';
import type { FileFieldScriptsRead } from './file-field-behaviour';
import type { FileFieldTheFiles } from './file-field-look';
import type { PdfFieldType } from './file-field';
import { PDF_FIELD_VALUE_MAX_CHARS } from './limits';

/** A field's Options keys as the file holds them; each absent where the file has none. */
export type FileFieldOptionKeys = {
  readonly q?: number;
  readonly dv?: string;
  readonly ff?: number;
  readonly maxLen?: number;
  // This place's widget's `MK` `CA`.
  readonly ca?: string;
  // `Opt`: each a shown name, or a stored value and its shown name.
  readonly opt?: readonly (string | readonly [string, string])[];
  // The name of this place's state when on, a tick box's or a radio button's.
  readonly onState?: string;
};

/** A file's field's Options on the panel's choices, a dropdown's or a list's options, and what the panel lacks. */
export type FileFieldOptionsRead = {
  readonly options: BuiltFieldOptionProperties;
  readonly choices: readonly BuiltFieldChoice[];
  readonly theFiles: FileFieldTheFiles;
};

/**
 * A place of a file's field as read: its look and Options, its options if a choice, its scripts, and what the panel
 * lacks.
 */
export type FileFieldProperties = {
  readonly look: BuiltFieldLook;
  readonly scripts: FileFieldScriptsRead;
  readonly options: BuiltFieldOptionProperties;
  readonly choices: readonly BuiltFieldChoice[];
  readonly theFiles: FileFieldTheFiles;
};

/** The field flags of the Options (ISO 32000-2, 12.7.5.3 and 12.7.5.4). */
export const FIELD_FLAGS = {
  multiLine: 1 << 12,
  password: 1 << 13,
  typing: 1 << 18,
  sorted: 1 << 19,
  several: 1 << 21,
  doNotScroll: 1 << 23,
  comb: 1 << 24,
} as const;

const ALIGNMENTS: readonly BuiltFieldAlignment[] = ['left', 'centre', 'right'];

/** Each ZapfDingbats character's glyph: "8" is a cross. */
const BY_CHARACTER = new Map(
  Object.entries(BUILT_FIELD_GLYPH_CHARACTERS).map(([glyph, character]) => [
    character,
    glyph as BuiltFieldGlyph,
  ]),
);

export const FileFieldOptions = {
  /** A place's Options as read (building-fields.md "A field of the file": Options), a new field's where none is. */
  read: (type: PdfFieldType, keys: FileFieldOptionKeys): FileFieldOptionsRead => {
    const defaults = optionDefaultsOf(type === 'radio' ? 'radio' : 'text');
    const ff = keys.ff ?? 0;
    const on = (flag: number) => (ff & flag) !== 0;
    const pressed = type === 'tick-box' || type === 'radio';
    const choosing = type === 'dropdown' || type === 'list';
    const glyph = keys.ca === undefined ? undefined : BY_CHARACTER.get(keys.ca);
    const choices = choosing
      ? (keys.opt ?? []).map((each) =>
          typeof each === 'string'
            ? { text: each, value: each }
            : { text: each[1], value: each[0] },
        )
      : [];
    const limit = keys.maxLen ?? 0;
    return {
      options: {
        ...defaults,
        alignment: ALIGNMENTS[keys.q ?? 0] ?? 'left',
        defaultValue: type === 'text' ? (keys.dv ?? '') : '',
        multiLine: on(FIELD_FLAGS.multiLine),
        scrolls: !on(FIELD_FLAGS.doNotScroll),
        limit:
          Number.isInteger(limit) && limit > 0 ? Math.min(limit, PDF_FIELD_VALUE_MAX_CHARS) : 0,
        password: on(FIELD_FLAGS.password),
        comb: on(FIELD_FLAGS.comb),
        glyph: glyph ?? defaults.glyph,
        ticked: pressed && keys.onState !== undefined && keys.dv === keys.onState,
        sorted: on(FIELD_FLAGS.sorted),
        defaultOption: choices.find(({ value }) => value === keys.dv)?.text ?? '',
        typing: type === 'dropdown' && on(FIELD_FLAGS.typing),
        several: type === 'list' && on(FIELD_FLAGS.several),
      },
      choices,
      theFiles: pressed && keys.ca !== undefined && !glyph ? { glyph: 'Mark' } : {},
    };
  },
} as const;
