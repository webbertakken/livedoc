'use client';

// A page read from the file's tags (docs/specs/035-pdf-documents/accessibility.md "The accessible tree"): headings at
// their level, lists, tables with their header cells, figures with their alternative text. Every element is a `div` or
// a `span` with its role, so a file's malformed tree (a row outside a table) never breaks the page's own markup.
import { Fragment, type ReactNode } from 'react';
import { INLINE_TAG_TYPES, type TagNode, type TracedText } from '@livedoc/pdf-documents';
import { PdfTreeText } from './PdfTreeText';

// The tree's text: plain, or traced to the page's text so what is selected and found is marked in it.
type Node = TagNode<string | TracedText>;

type Role = { role?: string; level?: number };

const HEADING = /^H([1-6])$/;

const ROLES: Readonly<Record<string, Role>> = {
  // A heading with no level reads at level 2 (default).
  H: { role: 'heading', level: 2 },
  P: { role: 'paragraph' },
  L: { role: 'list' },
  LI: { role: 'listitem' },
  TOC: { role: 'list' },
  TOCI: { role: 'listitem' },
  Table: { role: 'table' },
  THead: { role: 'rowgroup' },
  TBody: { role: 'rowgroup' },
  TFoot: { role: 'rowgroup' },
  TR: { role: 'row' },
  TD: { role: 'cell' },
  BlockQuote: { role: 'blockquote' },
  Note: { role: 'note' },
  Code: { role: 'code' },
};

// What a figure or a formula without alternative text is announced as: its kind, never a guess.
const PICTURES: Readonly<Record<string, string>> = { Figure: 'Figure', Formula: 'Formula' };

function roleOf(type: string, inHeaderRow: boolean): Role {
  const heading = HEADING.exec(type);
  if (heading) return { role: 'heading', level: Number(heading[1]) };
  // A header cell heads its column where its row holds only header cells, else its row (default).
  if (type === 'TH') return { role: inHeaderRow ? 'columnheader' : 'rowheader' };
  return ROLES[type] ?? {};
}

const isHeaderRow = (node: Node): boolean =>
  node.type === 'TR' &&
  node.kids.length > 0 &&
  node.kids.every((kid) => typeof kid !== 'string' && 'type' in kid && kid.type === 'TH');

function TagElement({
  node,
  inHeaderRow,
  layer,
}: {
  node: Node;
  inHeaderRow: boolean;
  layer: Uint8Array | null;
}) {
  const lang = node.lang || undefined;
  const picture = PICTURES[node.type];
  if (picture) return <span role="img" aria-label={node.alt || picture} lang={lang} />;
  const { role, level } = roleOf(node.type, inHeaderRow);
  const Element = INLINE_TAG_TYPES.has(node.type) ? 'span' : 'div';
  return (
    <Element role={role} aria-level={level} lang={lang}>
      <TagKids kids={node.kids} inHeaderRow={isHeaderRow(node)} layer={layer} />
    </Element>
  );
}

function TagKids({
  kids,
  inHeaderRow,
  layer,
}: {
  kids: Node['kids'];
  inHeaderRow: boolean;
  layer: Uint8Array | null;
}): ReactNode {
  return kids.map((kid, at) => (
    <Fragment key={at}>
      {at > 0 && ' '}
      {typeof kid === 'string' || 'origins' in kid ? (
        <PdfTreeText text={kid} layer={layer} />
      ) : (
        <TagElement node={kid} inHeaderRow={inHeaderRow} layer={layer} />
      )}
    </Fragment>
  ));
}

/** The page's tags; `layer` marks the selected and found runs of text traced to the page (`TextMarks.layer`). */
export function PdfPageTags({
  nodes,
  layer = null,
}: {
  nodes: readonly Node[];
  layer?: Uint8Array | null;
}) {
  return <TagKids kids={nodes} inHeaderRow={false} layer={layer} />;
}
