// One v6 page read whole (docs/specs/020-import-export/remarkable-import.md "The page format"): its header, its blocks
// built into rmscene's scene tree (MIT, Rick Lupton), and the tree walked back to front into lines, each with the
// offset its group places it at, and the typed text. A group hung from a line of typed text sits below that line, as
// rmc places it (MIT, Rick Lupton; R12).
import { readBlocks, type RmBlock, type RmItemValue, type RmLine, type RmRootText } from './blocks';
import { orderCrdtItems, type CrdtItem } from './crdt-sequence';
import { idKey, readOr, type CrdtId } from './data-stream';
import { PARAGRAPH_STYLE, textParagraphs, type RmParagraph } from './text';

export const RM_HEADER_V6 = 'reMarkable .lines file, version=6          ';
const RM_HEADER_PREFIX = 'reMarkable .lines file, version=';

/** Where typed text starts above its stated top, in tablet units (rmc's TEXT_TOP_Y). */
export const RM_TEXT_TOP = -88;
/** How tall a paragraph is per style, in tablet units (rmc's LINE_HEIGHTS); any other style: 70. */
export const RM_PARAGRAPH_PITCH = 70;
const PARAGRAPH_PITCH_BY_STYLE: Readonly<Record<number, number>> = {
  [PARAGRAPH_STYLE.heading]: 150,
  [PARAGRAPH_STYLE.bullet]: 35,
  [PARAGRAPH_STYLE.bullet2]: 35,
  [PARAGRAPH_STYLE.checkbox]: 35,
  [PARAGRAPH_STYLE.checkboxChecked]: 35,
};
export const paragraphPitch = (style: number): number =>
  PARAGRAPH_PITCH_BY_STYLE[style] ?? RM_PARAGRAPH_PITCH;

// The two anchors that hang a group from the top or the bottom of the typed text, not from a line of it.
const ANCHOR_TOP = '0:281474976710654';
const ANCHOR_BOTTOM = '0:281474976710655';
const ROOT = '0:1';

/** A line placed on the page: its group's offset already added to its points. */
export type RmPlacedLine = RmLine & { readonly layer: number };

export type RmPage = {
  readonly lines: readonly RmPlacedLine[];
  readonly text?: { readonly root: RmRootText; readonly paragraphs: readonly RmParagraph[] };
  /** The page's size in tablet units, when it states one. */
  readonly paper?: readonly [number, number];
  /** Layers holding at least one line, and those hidden on the tablet (left out). */
  readonly layers: { readonly withLines: number; readonly hidden: number };
  readonly unknownBlocks: number;
  readonly unreadableBlocks: number;
  /** Highlights of a PDF's text: nothing a notebook page shows. */
  readonly glyphs: number;
};

export type RmPageRead =
  | { readonly ok: true; readonly page: RmPage }
  | { readonly ok: false; readonly rejection: 'page-too-old' | 'page-unreadable' };

type Group = {
  visible: boolean;
  anchor?: { char: CrdtId; originX: number };
  children: CrdtItem<RmItemValue | null>[];
};

function headerOf(bytes: Uint8Array): 'v6' | 'older' | 'unknown' {
  const head = new TextDecoder().decode(bytes.subarray(0, RM_HEADER_V6.length));
  if (head === RM_HEADER_V6) return 'v6';
  return head.startsWith(RM_HEADER_PREFIX) ? 'older' : 'unknown';
}

/** The page's size when it states none: the reMarkable 2's, in tablet units (R11). */
export const RM_DEFAULT_PAGE: readonly [number, number] = [1404, 1872];

/**
 * Where each anchor hangs a group: the y of each paragraph and of each of its characters; with no typed text, the top
 * and the bottom of the page.
 */
function anchorPositions(text: RmPage['text'], pageHeight: number): Map<string, number> {
  const at = new Map<string, number>();
  if (!text) {
    at.set(ANCHOR_TOP, 0);
    at.set(ANCHOR_BOTTOM, pageHeight);
    return at;
  }
  let y = text.root.y + RM_TEXT_TOP;
  at.set(ANCHOR_TOP, y);
  for (const p of text.paragraphs) {
    at.set(idKey(p.start), y);
    for (const c of p.chars) at.set(idKey(c), y);
    y += paragraphPitch(p.style);
  }
  at.set(ANCHOR_BOTTOM, y);
  return at;
}

function buildGroups(blocks: readonly RmBlock[], counts: { unreadable: number }) {
  const groups = new Map<string, Group>([[ROOT, { visible: true, children: [] }]]);
  let root: RmRootText | undefined;
  let paper: readonly [number, number] | undefined;
  for (const b of blocks) {
    if (b.kind === 'tree') {
      if (groups.has(idKey(b.node))) counts.unreadable += 1;
      else groups.set(idKey(b.node), { visible: true, children: [] });
    } else if (b.kind === 'node') {
      const group = groups.get(idKey(b.node));
      if (!group) counts.unreadable += 1;
      else {
        group.visible = b.visible;
        if (b.anchor) group.anchor = b.anchor;
      }
    } else if (b.kind === 'item') {
      const parent = groups.get(idKey(b.parent));
      const value = b.item.value;
      const known = value?.kind !== 'group' || groups.has(idKey(value.node));
      if (!parent || !known) counts.unreadable += 1;
      else parent.children.push(b.item);
    } else if (b.kind === 'text') root = b.text;
    else paper = b.paper;
  }
  return { groups, root, paper };
}

type Walk = {
  groups: Map<string, Group>;
  anchors: Map<string, number>;
  lines: RmPlacedLine[];
  glyphs: number;
  unreadable: number;
  layerHasLines: Set<number>;
  hidden: number;
};

function walkGroup(
  w: Walk,
  key: string,
  dx: number,
  dy: number,
  layer: number,
  depth: number,
): void {
  const group = w.groups.get(key)!;
  // A group that names itself, or one too deep for any real page, is not walked into again.
  if (depth > w.groups.size) {
    w.unreadable += 1;
    return;
  }
  const children = readOr(
    () => orderCrdtItems(group.children),
    () => null,
  );
  if (!children) {
    w.unreadable += 1;
    return;
  }
  let nextLayer = 0;
  for (const { value } of children) {
    if (!value) continue;
    if (value.kind === 'glyph') w.glyphs += 1;
    else if (value.kind === 'line') {
      w.lines.push({
        ...value.line,
        points: value.line.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })),
        layer,
      });
      w.layerHasLines.add(layer);
    } else {
      const child = w.groups.get(idKey(value.node))!;
      // The root's own groups are the page's layers, back to front.
      const childLayer = key === ROOT ? nextLayer++ : layer;
      if (!child.visible) {
        w.hidden += 1;
        continue;
      }
      const anchorY = child.anchor ? (w.anchors.get(idKey(child.anchor.char)) ?? 0) : 0;
      const anchorX = child.anchor?.originX ?? 0;
      walkGroup(w, idKey(value.node), dx + anchorX, dy + anchorY, childLayer, depth + 1);
    }
  }
}

function typedText(root: RmRootText, counts: { unreadable: number }): RmPage['text'] {
  return readOr(
    () => ({ root, paragraphs: textParagraphs(root) }),
    () => {
      counts.unreadable += 1;
      return undefined;
    },
  );
}

/** A page's bytes read: refused by name when they are no v6 page, else its lines and text. */
export function readPage(bytes: Uint8Array): RmPageRead {
  const header = headerOf(bytes);
  if (header === 'older') return { ok: false, rejection: 'page-too-old' };
  if (header === 'unknown') return { ok: false, rejection: 'page-unreadable' };
  const read = readOr(
    () => readBlocks(bytes, RM_HEADER_V6.length),
    () => null,
  );
  if (!read) return { ok: false, rejection: 'page-unreadable' };
  const counts = { unreadable: read.unreadable };
  const { groups, root, paper } = buildGroups(read.blocks, counts);
  const text = root ? typedText(root, counts) : undefined;
  const w: Walk = {
    groups,
    anchors: anchorPositions(text, (paper ?? RM_DEFAULT_PAGE)[1]),
    lines: [],
    glyphs: 0,
    unreadable: counts.unreadable,
    layerHasLines: new Set(),
    hidden: 0,
  };
  walkGroup(w, ROOT, 0, 0, 0, 0);
  return {
    ok: true,
    page: {
      lines: w.lines,
      ...(text ? { text } : {}),
      ...(paper ? { paper } : {}),
      layers: { withLines: w.layerHasLines.size, hidden: w.hidden },
      unknownBlocks: read.unknown,
      unreadableBlocks: w.unreadable,
      glyphs: w.glyphs,
    },
  };
}
