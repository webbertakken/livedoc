// Header and footer presets (docs/specs/035-pdf-documents/document-tools.md "Presets"): a set's settings given a name,
// kept by LiveDoc for their owner, to start another set from. What a set holds of its document (its date, the
// document's name, the file's title, when it was added) is never in one. Read and checked the same by the api that
// keeps them and the browser that makes them, a preset's settings by the set's own parser. Pure.
import { HeaderFooter, type HeaderFooterSet } from './header-footer';
import { PDF_HEADER_PRESET_NAME_MAX_CHARS } from './limits';

/** What of a set its document gives it, never kept in a preset. */
type OfTheDocument = 'date' | 'name' | 'title' | 'added';

/** A preset's settings: a set without what its document gives it. */
export type HeaderFooterPresetSettings = Omit<HeaderFooterSet, OfTheDocument>;

/** A preset as it is made: what `POST /api/header-footer-presets` takes. */
export type HeaderFooterPresetInput = {
  readonly id: string;
  readonly name: string;
  readonly settings: HeaderFooterPresetSettings;
};

/** A preset as it is kept and listed, oldest first. */
export type HeaderFooterPresetRecord = HeaderFooterPresetInput & { readonly createdAt: number };

export type HeaderFooterPresetsRead<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly refusal: 'header_footer_preset_invalid' };

const ID = /^preset-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const invalid = { ok: false, refusal: 'header_footer_preset_invalid' } as const;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** What a preset's settings are read with in place of what its document gives a set. */
const PLACEHOLDER: Pick<HeaderFooterSet, OfTheDocument> = {
  date: '2000-01-01',
  name: '',
  title: '',
  added: 0,
};

/** A set's settings, without what its document gives it. */
function settingsOf(set: HeaderFooterSet): HeaderFooterPresetSettings {
  const { date: _date, name: _name, title: _title, added: _added, ...settings } = set;
  return settings;
}

/** Settings where they are a set's, read by the set's parser; else null. */
function parseSettings(v: unknown): HeaderFooterPresetSettings | null {
  if (!isRecord(v)) return null;
  const set = HeaderFooter.parse({ ...v, ...PLACEHOLDER });
  return set ? settingsOf(set) : null;
}

/** A name where it is one: trimmed, not empty, at most `PDF_HEADER_PRESET_NAME_MAX_CHARS` characters. */
function nameOf(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const name = v.trim();
  return name !== '' && name.length <= PDF_HEADER_PRESET_NAME_MAX_CHARS ? name : null;
}

export const HeaderFooterPresets = {
  /** Whether an id is a preset's: `preset-` and a uuid, as the browser mints it. */
  isId: (id: string): boolean => ID.test(id),

  /** A fresh preset id. */
  freshId: (): string => `preset-${crypto.randomUUID()}`,

  /** A preset to make, read from what was sent; its name trimmed. */
  input: (v: unknown): HeaderFooterPresetsRead<HeaderFooterPresetInput> => {
    if (!isRecord(v) || typeof v.id !== 'string' || !ID.test(v.id)) return invalid;
    const name = nameOf(v.name);
    const settings = parseSettings(v.settings);
    return name && settings ? { ok: true, value: { id: v.id, name, settings } } : invalid;
  },

  /** A preset's name where it is one, trimmed; null where it is empty or too long. */
  name: nameOf,

  /** Settings as kept, read back; null where what is kept is no set's settings. */
  kept: parseSettings,

  /** A set's settings, to keep as a preset. */
  of: settingsOf,

  /** A set made from a preset: its settings, with what its document gives it now. */
  set: (
    settings: HeaderFooterPresetSettings,
    document: Pick<HeaderFooterSet, OfTheDocument>,
  ): HeaderFooterSet => ({ ...settings, ...document }),

  /** Whether `name` is taken among `presets`, case aside. */
  named: (presets: readonly { readonly name: string }[], name: string): boolean =>
    presets.some((preset) => preset.name.toLocaleLowerCase() === name.trim().toLocaleLowerCase()),
} as const;
