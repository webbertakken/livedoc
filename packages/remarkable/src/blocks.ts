// The blocks of a v6 page a notebook import needs (docs/specs/020-import-export/remarkable-import.md "The page format"),
// read as rmscene's `scene_stream` reads them (MIT, Rick Lupton). A block of a type not known here is passed over and
// counted unknown; a block whose content cannot be read is passed over and counted unreadable; reading goes on. Only a
// broken framing (a block's length past the end of the page) stops it.
import { idKey, readOr, RmFormatError, type CrdtId } from './data-stream';
import type { CrdtItem } from './crdt-sequence';
import { TaggedReader, type Lww, type MainBlock } from './tagged-reader';

export type RmPoint = {
  readonly x: number;
  readonly y: number;
  readonly speed: number;
  readonly direction: number;
  /** In quarter units: 4 is one unit wide. */
  readonly width: number;
  /** 0 to 255. */
  readonly pressure: number;
};

export type RmLine = {
  readonly tool: number;
  readonly colour: number;
  readonly thicknessScale: number;
  readonly points: readonly RmPoint[];
  /** The line's own colour, red, green, blue and alpha, when the tablet wrote one. */
  readonly rgba?: readonly [number, number, number, number];
};

/** What a scene item names: a line, a group (layer) by its node id, or a highlight of a PDF's text. */
export type RmItemValue =
  | { readonly kind: 'line'; readonly line: RmLine }
  | { readonly kind: 'group'; readonly node: CrdtId }
  | { readonly kind: 'glyph' };

export type RmTextItem = CrdtItem<string | number>;

export type RmRootText = {
  readonly items: readonly RmTextItem[];
  /** Paragraph styles keyed by the character id that starts the paragraph. */
  readonly styles: ReadonlyMap<string, number>;
  readonly x: number;
  readonly y: number;
  readonly width: number;
};

export type RmBlock =
  | { readonly kind: 'tree'; readonly node: CrdtId; readonly parent: CrdtId }
  | {
      readonly kind: 'node';
      readonly node: CrdtId;
      readonly label: string;
      readonly visible: boolean;
      readonly anchor?: { readonly char: CrdtId; readonly originX: number };
    }
  | { readonly kind: 'item'; readonly parent: CrdtId; readonly item: CrdtItem<RmItemValue | null> }
  | { readonly kind: 'text'; readonly text: RmRootText }
  | { readonly kind: 'info'; readonly paper?: readonly [number, number] };

export type RmBlocks = { blocks: RmBlock[]; unknown: number; unreadable: number };

const BLOCK = {
  migration: 0x00,
  sceneTree: 0x01,
  treeNode: 0x02,
  glyph: 0x03,
  group: 0x04,
  line: 0x05,
  textItem: 0x06,
  rootText: 0x07,
  tombstone: 0x08,
  authors: 0x09,
  pageInfo: 0x0a,
  sceneInfo: 0x0d,
} as const;

// Known and of no use to an import: who wrote, and the tablet's own counters.
const PASSED_OVER: ReadonlySet<number> = new Set([BLOCK.migration, BLOCK.authors, BLOCK.pageInfo]);
// What each scene item block's value subblock says it holds (rmscene's ITEM_TYPE).
const ITEM_TYPE: Readonly<Record<number, number>> = {
  [BLOCK.glyph]: 0x01,
  [BLOCK.group]: 0x02,
  [BLOCK.line]: 0x03,
  [BLOCK.textItem]: 0x05,
  [BLOCK.tombstone]: 0x00,
};
const PARAGRAPH_FORMAT_MARK = 17;
const POINT_BYTES: Readonly<Record<number, number>> = { 1: 0x18, 2: 0x0e };
// rmscene's version 1 point scaling (from ddvk's reader).
const V1_SPEED = 4;
const V1_WIDTH = 4;
const V1_PRESSURE = 255;
const TWO_PI = Math.PI * 2;
const V1_DIRECTION = 255 / TWO_PI;

function readPoint(r: TaggedReader, version: number): RmPoint {
  const d = r.data;
  const x = d.float32();
  const y = d.float32();
  if (version === 1) {
    const speed = d.float32() * V1_SPEED;
    const direction = d.float32() * V1_DIRECTION;
    const width = Math.round(d.float32() * V1_WIDTH);
    return { x, y, speed, direction, width, pressure: d.float32() * V1_PRESSURE };
  }
  const speed = d.uint16();
  const width = d.uint16();
  const direction = d.uint8();
  return { x, y, speed, direction, width, pressure: d.uint8() };
}

function readLine(r: TaggedReader, version: number): RmLine {
  const pointBytes = POINT_BYTES[version];
  if (!pointBytes) throw new RmFormatError(`unknown line version ${version}`);
  const tool = r.int(1);
  const colour = r.int(2);
  const thicknessScale = r.double(3);
  r.float(4);
  const points = r.subblock(5, (size) => {
    if (size % pointBytes !== 0)
      throw new RmFormatError(`point data of ${size} bytes is no whole number of points`);
    return Array.from({ length: size / pointBytes }, () => readPoint(r, version));
  });
  r.id(6);
  // A move id when there is room for one (rmscene reads it only with 3 bytes left).
  if (r.remainingInBlock() >= 3 && r.data.peekTag(7, 0xf)) r.id(7);
  const rgba = r.colourOptional(8);
  return { tool, colour, thicknessScale, points, ...(rgba ? { rgba } : {}) };
}

function readItemValue(r: TaggedReader, block: MainBlock): RmItemValue | null {
  switch (block.type) {
    case BLOCK.line:
      return { kind: 'line', line: readLine(r, block.version) };
    case BLOCK.group:
      return { kind: 'group', node: r.id(2) };
    case BLOCK.glyph:
      return { kind: 'glyph' };
    default:
      // A text item or a tombstone carries nothing a page shows.
      return null;
  }
}

function readItemBlock(r: TaggedReader, block: MainBlock): RmBlock {
  const parent = r.id(1);
  const id = r.id(2);
  const left = r.id(3);
  const right = r.id(4);
  const deletedLength = r.int(5);
  let value: RmItemValue | null = null;
  if (r.hasSubblock(6))
    value = r.subblock(6, () => {
      const type = r.data.uint8();
      if (type !== ITEM_TYPE[block.type])
        throw new RmFormatError(`item type ${type} in a block of type ${block.type}`);
      return readItemValue(r, block);
    });
  return { kind: 'item', parent, item: { id, left, right, deletedLength, value } };
}

function readTextItem(r: TaggedReader): RmTextItem {
  return r.subblock(0, () => {
    const id = r.id(2);
    const left = r.id(3);
    const right = r.id(4);
    const deletedLength = r.int(5);
    let value: string | number = '';
    if (r.hasSubblock(6)) {
      const { text, format } = r.stringWithFormat(6);
      // A format is stored on an empty string: it is one or the other.
      value = format ?? text;
    }
    return { id, left, right, deletedLength, value };
  });
}

function readTextFormat(r: TaggedReader): [string, number] {
  const char = r.data.crdtId();
  r.id(1);
  const style = r.subblock(2, () => {
    if (r.data.uint8() !== PARAGRAPH_FORMAT_MARK) throw new RmFormatError('unknown text format');
    return r.data.uint8();
  });
  return [idKey(char), style];
}

const counted = <T>(r: TaggedReader, read: () => T): T[] =>
  Array.from({ length: r.data.varuint() }, read);

function readRootText(r: TaggedReader): RmBlock {
  const id = r.id(1);
  if (id.part1 !== 0 || id.part2 !== 0) throw new RmFormatError('root text is not block 0:0');
  const { items, styles } = r.subblock(2, () => ({
    items: r.subblock(1, () => r.subblock(1, () => counted(r, () => readTextItem(r)))),
    styles: r.subblock(2, () => r.subblock(1, () => counted(r, () => readTextFormat(r)))),
  }));
  const [x, y] = r.subblock(3, () => [r.data.float64(), r.data.float64()] as const);
  const width = r.float(4);
  return { kind: 'text', text: { items, styles: new Map(styles), x, y, width } };
}

function readTreeNode(r: TaggedReader): RmBlock {
  const node = r.id(1);
  const label = r.lwwString(2).value;
  const visible = r.lwwBool(3).value;
  if (r.remainingInBlock() <= 0) return { kind: 'node', node, label, visible };
  const char: Lww<CrdtId> = r.lwwId(7);
  r.lwwByte(8);
  r.lwwFloat(9);
  const originX = r.lwwFloat(10).value;
  return { kind: 'node', node, label, visible, anchor: { char: char.value, originX } };
}

function readSceneTree(r: TaggedReader): RmBlock {
  const node = r.id(1);
  r.id(2);
  r.bool(3);
  const parent = r.subblock(4, () => r.id(1));
  return { kind: 'tree', node, parent };
}

function readSceneInfo(r: TaggedReader): RmBlock {
  r.lwwId(1);
  if (r.remainingInBlock() > 0) r.lwwBool(2);
  if (r.remainingInBlock() > 0) r.lwwBool(3);
  if (r.remainingInBlock() > 0) return { kind: 'info', paper: r.intPair(5) };
  return { kind: 'info' };
}

function readBlockContent(r: TaggedReader, block: MainBlock): RmBlock {
  switch (block.type) {
    case BLOCK.sceneTree:
      return readSceneTree(r);
    case BLOCK.treeNode:
      return readTreeNode(r);
    case BLOCK.rootText:
      return readRootText(r);
    case BLOCK.sceneInfo:
      return readSceneInfo(r);
    default:
      return readItemBlock(r, block);
  }
}

const isItemBlock = (type: number): boolean => type in ITEM_TYPE;
const KNOWN: ReadonlySet<number> = new Set([
  BLOCK.sceneTree,
  BLOCK.treeNode,
  BLOCK.rootText,
  BLOCK.sceneInfo,
]);

const BLOCK_HEADER_BYTES = 8;

/**
 * The page's blocks after its header. Throws `RmFormatError` when the framing breaks before any block was read; a
 * break after some is counted unreadable and the blocks before it are kept.
 */
export function readBlocks(bytes: Uint8Array, start: number): RmBlocks {
  const r = new TaggedReader(bytes);
  r.data.seek(start);
  const out: RmBlocks = { blocks: [], unknown: 0, unreadable: 0 };
  let read = 0;
  while (r.data.remaining > 0) {
    if (r.data.remaining < BLOCK_HEADER_BYTES) return framingBroken(out, read);
    const size = r.data.uint32();
    r.data.uint8();
    r.data.uint8();
    const version = r.data.uint8();
    const type = r.data.uint8();
    const offset = r.data.position;
    if (size > r.data.remaining) return framingBroken(out, read);
    const block: MainBlock = { offset, size, type, version };
    read += 1;
    if (PASSED_OVER.has(type)) {
      r.data.seek(offset + size);
      continue;
    }
    if (!KNOWN.has(type) && !isItemBlock(type)) {
      out.unknown += 1;
      r.data.seek(offset + size);
      continue;
    }
    r.block = block;
    readOr(
      () => {
        const value = readBlockContent(r, block);
        r.endAt(offset + size);
        out.blocks.push(value);
      },
      () => {
        out.unreadable += 1;
        r.data.seek(offset + size);
      },
    );
    r.block = null;
  }
  return out;
}

function framingBroken(out: RmBlocks, read: number): RmBlocks {
  if (read === 0) throw new RmFormatError('the page has no readable block');
  out.unreadable += 1;
  return out;
}
