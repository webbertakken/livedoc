// A PDF's properties (docs/specs/035-pdf-documents/document-tools.md "Description"): the four the standard names that
// a person changes (title, author, subject, keywords) and the custom ones, by name, as the file holds them and as the
// live changes set them over it. Pure: the file's are read by the engine, the live changes' by `PdfLiveChanges`.
import { PDF_CUSTOM_PROPERTIES_MAX, PDF_PROPERTY_MAX_CHARS } from './limits';

/** The properties the standard names that a person changes, as the live changes key them. */
export const PDF_STANDARD_PROPERTIES = ['title', 'author', 'subject', 'keywords'] as const;
export type PdfStandardProperty = (typeof PDF_STANDARD_PROPERTIES)[number];

/** A standard property's entry in the file's information dictionary. */
export const INFO_KEY_OF: Readonly<Record<PdfStandardProperty, string>> = {
  title: 'Title',
  author: 'Author',
  subject: 'Subject',
  keywords: 'Keywords',
};

/** Every entry of the information dictionary the standard names: never a custom property. */
const STANDARD_INFO_KEYS: ReadonlySet<string> = new Set([
  'Title',
  'Author',
  'Subject',
  'Keywords',
  'Creator',
  'Producer',
  'CreationDate',
  'ModDate',
  'Trapped',
]);

/** A custom property's name: a letter, then letters or digits, at most this many in all (a plain PDF and XML name). */
export const PDF_CUSTOM_PROPERTY_NAME_MAX_CHARS = 64;
const CUSTOM_NAME = new RegExp(
  `^[A-Za-z][A-Za-z0-9]{0,${PDF_CUSTOM_PROPERTY_NAME_MAX_CHARS - 1}}$`,
);

/** The standard four as text, each empty where there is none. */
export type StandardValues = Readonly<Record<PdfStandardProperty, string>>;

/** A custom property: its name and its text. */
export type CustomProperty = { readonly name: string; readonly value: string };

/** The properties as the file holds them, read by the engine. */
export type PropertiesRead = {
  readonly standard: StandardValues;
  /** The file's custom properties, in their name's order, at most `PDF_CUSTOM_PROPERTIES_MAX`. */
  readonly custom: readonly CustomProperty[];
};

/**
 * The properties set by the live changes: the standard ones set (empty taking one away), and the custom ones set by
 * name, null where the file's own is removed.
 */
export type PropertiesSet = {
  readonly standard: Partial<StandardValues>;
  readonly custom: ReadonlyMap<string, string | null>;
};

/** The properties shown: the file's, the live changes over them. */
export type PropertiesShown = {
  readonly standard: StandardValues;
  readonly custom: readonly CustomProperty[];
};

/** Why a custom property's name is refused. */
export type CustomNameRefusal = 'empty' | 'form' | 'standard' | 'taken';

const byName = (a: CustomProperty, b: CustomProperty): number =>
  a.name < b.name ? -1 : a.name > b.name ? 1 : 0;

/** The `document` root's entry holding the standard properties set. */
export const PROPERTIES_ENTRY = 'properties';
const CUSTOM_PREFIX = 'custom:';

export const DocumentProperties = {
  /** The `document` root's entry of a custom property. */
  customKey: (name: string): string => `${CUSTOM_PREFIX}${name}`,
  /** The custom property's name an entry of the `document` root names; null where it names none. */
  customName: (key: string): string | null => {
    const name = key.startsWith(CUSTOM_PREFIX) ? key.slice(CUSTOM_PREFIX.length) : null;
    return name !== null && DocumentProperties.isCustomName(name) ? name : null;
  },
  /** No properties set. */
  none: (): PropertiesSet => ({ standard: {}, custom: new Map() }),
  /** Whether nothing is set. */
  isNone: (set: PropertiesSet): boolean =>
    Object.keys(set.standard).length === 0 && set.custom.size === 0,
  /** Whether `value` is a property's text: a string within `PDF_PROPERTY_MAX_CHARS`. */
  isValue: (value: unknown): value is string =>
    typeof value === 'string' && value.length <= PDF_PROPERTY_MAX_CHARS,
  /** Whether `name` may name a custom property: a plain name the standard does not own. */
  isCustomName: (name: string): boolean => CUSTOM_NAME.test(name) && !STANDARD_INFO_KEYS.has(name),
  /** Why a custom property's name, as typed, is refused beside those listed; null where it is taken. */
  customNameRefusal: (name: string, listed: readonly string[]): CustomNameRefusal | null => {
    if (name === '') return 'empty';
    if (!CUSTOM_NAME.test(name)) return 'form';
    if (STANDARD_INFO_KEYS.has(name)) return 'standard';
    return listed.includes(name) ? 'taken' : null;
  },
  /** The properties shown: the file's, each set over by the live changes; a custom one removed is not shown. */
  shown: (read: PropertiesRead, set: PropertiesSet): PropertiesShown => {
    const custom = new Map(read.custom.map(({ name, value }) => [name, value]));
    for (const [name, value] of set.custom)
      if (value === null) custom.delete(name);
      else custom.set(name, value);
    return {
      standard: { ...read.standard, ...set.standard },
      custom: [...custom]
        .map(([name, value]) => ({ name, value }))
        .sort(byName)
        .slice(0, PDF_CUSTOM_PROPERTIES_MAX),
    };
  },
  /**
   * What to set so `after` is shown over `read` where `before` is: the standard ones changed, each custom one added or
   * changed by its value, and each removed by null where the file holds it, else by its entry taken away (`drop`).
   */
  delta: (
    read: PropertiesRead,
    before: PropertiesShown,
    after: PropertiesShown,
  ): {
    readonly standard: Partial<StandardValues>;
    readonly custom: ReadonlyMap<string, string | null>;
    readonly drop: readonly string[];
  } => {
    const standard: Partial<Record<PdfStandardProperty, string>> = {};
    for (const key of PDF_STANDARD_PROPERTIES)
      if (after.standard[key] !== before.standard[key]) standard[key] = after.standard[key];
    const was = new Map(before.custom.map(({ name, value }) => [name, value]));
    const now = new Map(after.custom.map(({ name, value }) => [name, value]));
    const own = new Set(read.custom.map(({ name }) => name));
    const custom = new Map<string, string | null>();
    const drop: string[] = [];
    for (const [name, value] of now) if (was.get(name) !== value) custom.set(name, value);
    for (const name of was.keys()) {
      if (now.has(name)) continue;
      if (own.has(name)) custom.set(name, null);
      else drop.push(name);
    }
    return { standard, custom, drop };
  },
} as const;
