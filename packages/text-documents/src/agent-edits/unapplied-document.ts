// The document's own changes a merge of text leaves out (docs/specs/027-repositories/native-files.md "A text
// document", both moved): the styles its paragraphs use, its headers and footers, page setup, watermark, notes,
// comments, other tabs and properties, each kind at most once, read as they mean (merge-normal.ts). Pure.
import { stableKey } from '../compare/compare-tokens';
import type { Block, Inline } from '../model/blocks';
import type { HeaderFooterSetOf, HeaderFooter } from '../model/headers';
import type { TextDocument } from '../model/text-document';
import {
  blocksMeaning,
  sideNamesOf,
  styleMeaning,
  withoutKept,
  type SideNames,
} from './merge-normal';
import type { UnappliedKind } from './unapplied-changes';

type Side = { readonly document: TextDocument; readonly names: SideNames };

/** Every note's blocks, in reading order. */
const notesOf = (blocks: readonly Block[]): (readonly Block[])[] =>
  blocks.flatMap((block): (readonly Block[])[] =>
    block.type === 'paragraph'
      ? block.inlines.flatMap((i: Inline) => (i.type === 'note' ? [i.blocks] : []))
      : block.type === 'table'
        ? block.rows.flatMap((row) => row.cells.flatMap((cell) => notesOf(cell.blocks)))
        : [],
  );

/** The names of the styles the body's paragraphs and runs use. */
export function stylesUsed(
  blocks: readonly Block[],
  names: SideNames,
  into: Set<string>,
): Set<string> {
  const add = (id: string | undefined) => {
    const name = id === undefined ? undefined : names.styles.get(id)?.name;
    if (name !== undefined) into.add(name);
  };
  for (const block of blocks)
    if (block.type === 'paragraph') {
      add(block.style);
      for (const inline of block.inlines) if ('style' in inline) add(inline.style);
    } else if (block.type === 'table')
      for (const row of block.rows)
        for (const cell of row.cells) stylesUsed(cell.blocks, names, into);
  return into;
}

/** Whether a style the file's body uses means otherwise than the base's of that name; one the base lacks is new. */
function stylesDiffer(base: Side, file: Side): boolean {
  const byName = (side: Side) => new Map([...side.names.styles.values()].map((s) => [s.name, s]));
  const [was, now] = [byName(base), byName(file)];
  return [...stylesUsed(file.document.body, file.names, new Set())].some((name) => {
    const [a, b] = [was.get(name), now.get(name)];
    return (
      a !== undefined &&
      b !== undefined &&
      styleMeaning(a, base.names) !== styleMeaning(b, file.names)
    );
  });
}

const headersMeaning = (side: Side): unknown => {
  const { headers } = side.document.section;
  const set = (s: HeaderFooterSetOf<HeaderFooter> | undefined) =>
    Object.fromEntries(
      Object.entries(s ?? {}).map(([slot, h]) => [slot, blocksMeaning(h.blocks, side.names)]),
    );
  return headers
    ? [set(headers.header), set(headers.footer), headers.differentFirst, headers.differentOddEven]
    : null;
};

/** Page setup as it means: a header's or footer's distance only where both sides say one. */
function setupMeaning(side: Side, other: Side): unknown {
  const { setup, headers: _, ...section } = side.document.section;
  const { margins, ...size } = setup;
  const said = other.document.section.setup.margins;
  const { header, footer, ...edges } = margins;
  return withoutKept({
    section,
    size,
    edges,
    header: said.header === undefined ? undefined : header,
    footer: said.footer === undefined ? undefined : footer,
    pageless: side.document.pageless,
  });
}

const commentsKey = (document: TextDocument): string =>
  (document.comments ?? [])
    .map((t) =>
      stableKey({
        resolved: t.resolved,
        comments: t.comments.map((c) => ({ text: c.text, author: c.author.name })),
      }),
    )
    .sort()
    .join('\n');

/** Title, subject and description; an empty one is none. */
const propertiesKey = ({ metadata: m }: TextDocument): string =>
  stableKey([m.title || null, m.subject || null, m.description || null]);

const tabsMeaning = (side: Side): unknown =>
  (side.document.tabs?.more ?? []).map((tab) => [tab.name, blocksMeaning(tab.body, side.names)]);

/** Each kind of the document's own changes from `base` to `file`, at most once. */
export function documentChanges(base: TextDocument, file: TextDocument): UnappliedKind[] {
  const a: Side = { document: base, names: sideNamesOf(base) };
  const b: Side = { document: file, names: sideNamesOf(file) };
  const differs = (read: (side: Side, other: Side) => unknown) =>
    stableKey(read(a, b)) !== stableKey(read(b, a));
  const kinds: UnappliedKind[] = [];
  if (stylesDiffer(a, b)) kinds.push('formatting');
  if (differs(headersMeaning)) kinds.push('a header or footer');
  if (differs(setupMeaning)) kinds.push('page setup');
  if (differs((s) => withoutKept(s.document.watermark ?? null))) kinds.push('a watermark');
  if (differs((s) => notesOf(s.document.body).map((n) => blocksMeaning(n, s.names))))
    kinds.push('a note');
  if (commentsKey(base) !== commentsKey(file)) kinds.push('a comment');
  if (differs(tabsMeaning)) kinds.push('a document tab');
  if (propertiesKey(base) !== propertiesKey(file)) kinds.push('document properties');
  return kinds;
}
