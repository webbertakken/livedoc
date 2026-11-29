// Styles merged (docs/specs/027-repositories/native-files.md "A text document", both moved: Styles and lists): a style
// is the same style on both sides by its name, compared by the formatting it gives with its parents and the document's
// defaults; one the file changed is taken when the tab left it as the base had it, written so it means in the tab what
// it means in the file; one both changed differently stays the tab's, a conflict. Only the styles the file's body uses
// are merged; one the tab lacks is added when a paragraph first uses it (format-carrier.ts).
import type { Style } from '../model/styles';
import type { TextDocument } from '../model/text-document';
import { formattingBeyond, type FormatCarrier } from './format-carrier';
import { mergeProperty } from './merge-formatting';
import { stableKey } from '../compare/compare-tokens';
import { valueWords } from './formatting-words';
import {
  effectiveOf,
  sideNamesOf,
  styleMeaning,
  withoutKept,
  type SideNames,
} from './merge-normal';
import { stylesUsed } from './unapplied-document';

/** A style both changed differently, by its name. */
export type StyleConflict = {
  readonly style: string;
  /** What the file's style gives otherwise than the tab's, each property with the file's value. */
  readonly words: string;
};

export type StylesMerged = {
  /** `updated style "<name>"`, one a style taken. */
  readonly results: readonly string[];
  readonly conflicts: readonly StyleConflict[];
};

export type StylesInput = {
  readonly base: TextDocument;
  readonly ours: TextDocument;
  readonly file: TextDocument;
  readonly carrier: FormatCarrier;
};

const byName = (document: TextDocument) => new Map(document.styles.map((s) => [s.name, s]));

/** Each property the file's style gives otherwise than the tab's, with the file's value. */
function differenceWords(
  ours: Style,
  oursNames: SideNames,
  file: Style,
  fileNames: SideNames,
): string {
  const [o, f] = [effectiveOf(oursNames, ours.id), effectiveOf(fileNames, file.id)];
  const differ = (a: Record<string, unknown>, b: Record<string, unknown>) =>
    [...new Set([...Object.keys(a), ...Object.keys(b)])]
      .filter((k) => stableKey(withoutKept(a[k])) !== stableKey(withoutKept(b[k])))
      .map((k) => `${k} ${valueWords(withoutKept(b[k]))}`);
  return [...differ(o.paragraph, f.paragraph), ...differ(o.text, f.text)].join(', ');
}

/** How many parents a style has in its side, a loop counted once. */
function depthOf(style: Style, names: SideNames): number {
  const seen = new Set<string>();
  let at: Style | undefined = style;
  while (at?.parent !== undefined && !seen.has(at.id)) {
    seen.add(at.id);
    at = names.styles.get(at.parent);
  }
  return seen.size;
}

/** The tab's style written as the file's: its id and role kept, its parent and next by name. */
function taken(ours: Style, file: Style, fileNames: SideNames, carrier: FormatCarrier): Style {
  const mapped = file.parent === undefined ? undefined : carrier.styleId(file.parent);
  const parent = mapped === ours.id ? undefined : mapped;
  const nextName = file.next === undefined ? undefined : fileNames.styles.get(file.next)?.name;
  const next = nextName === file.name ? ours.id : nextName && carrier.oursStyle(nextName)?.id;
  return {
    id: ours.id,
    name: file.name,
    family: file.family,
    ...(parent === undefined ? {} : { parent }),
    ...(next === undefined ? {} : { next }),
    ...(ours.role === undefined ? {} : { role: ours.role }),
    ...formattingBeyond(effectiveOf(fileNames, file.id), effectiveOf(carrier.oursNames(), parent)),
  };
}

/** Each style the file's body uses merged into the tab, parents first. */
export function mergeStyles({ base, ours, file, carrier }: StylesInput): StylesMerged {
  const [baseNames, oursNames, fileNames] = [
    sideNamesOf(base),
    sideNamesOf(ours),
    sideNamesOf(file),
  ];
  const results: string[] = [];
  const conflicts: StyleConflict[] = [];
  const [was, held, now] = [byName(base), byName(ours), byName(file)];
  const used = [...stylesUsed(file.body, fileNames, new Set())]
    .flatMap((name) => (now.has(name) ? [now.get(name)!] : []))
    .sort((a, b) => depthOf(a, fileNames) - depthOf(b, fileNames));
  for (const t of used) {
    const [a, o] = [was.get(t.name), held.get(t.name)];
    if (!o) continue;
    const merged = mergeProperty(
      a ? styleMeaning(a, baseNames) : styleMeaning(o, oursNames),
      styleMeaning(o, oursNames),
      styleMeaning(t, fileNames),
    );
    // Added on both sides under one name, meaning otherwise: neither is the base's, so both changed.
    if (merged === 'conflict' || (!a && merged === 'take'))
      conflicts.push({ style: t.name, words: differenceWords(o, oursNames, t, fileNames) });
    else if (merged === 'take') {
      carrier.replaceStyle(taken(o, t, fileNames, carrier));
      results.push(`updated style "${t.name}"`);
    }
  }
  return { results, conflicts };
}
