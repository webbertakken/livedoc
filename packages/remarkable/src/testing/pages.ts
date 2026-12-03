// Test-only: v6 pages built block by block, for the paths no real page takes, and rmscene's pages by name.
import { readFileSync } from 'node:fs';
import { pageBytes, type PageBytes } from './page-bytes';

export const fixture = (name: string): Uint8Array<ArrayBuffer> =>
  new Uint8Array(readFileSync(new URL(`../../fixtures/rmscene/${name}`, import.meta.url)));

type Id = [number, number];
const END: Id = [0, 0];
export const ROOT: Id = [0, 1];

export const sceneTree = (w: PageBytes, node: Id, parent: Id = ROOT) =>
  w.block(0x01, 1, (b) =>
    b
      .id(1, ...node)
      .id(2, 0, 0)
      .bool(3, true)
      .sub(4, (s) => s.id(1, ...parent)),
  );

export const treeNode = (
  w: PageBytes,
  node: Id,
  opts: { visible?: boolean; anchor?: { char: Id; originX: number } } = {},
) =>
  w.block(0x02, 1, (b) => {
    b.id(1, ...node)
      .lwwString(2, 'Layer')
      .lwwBool(3, opts.visible ?? true);
    if (opts.anchor)
      b.lwwId(7, opts.anchor.char).lwwByte(8, 1).lwwFloat(9, 0).lwwFloat(10, opts.anchor.originX);
  });

type Link = { id: Id; left?: Id; right?: Id; parent?: Id };

const itemHead = (b: PageBytes, l: Link, deleted = 0) =>
  b
    .id(1, ...(l.parent ?? ROOT))
    .id(2, ...l.id)
    .id(3, ...(l.left ?? END))
    .id(4, ...(l.right ?? END))
    .int(5, deleted);

export const groupItem = (w: PageBytes, l: Link, node: Id) =>
  w.block(0x04, 1, (b) => itemHead(b, l).sub(6, (s) => s.u8(2).id(2, ...node)));

export type TestLine = {
  tool?: number;
  colour?: number;
  thickness?: number;
  points?: { x: number; y: number; width?: number; pressure?: number }[];
  rgba?: number;
  moveId?: boolean;
};

export const lineItem = (w: PageBytes, l: Link, line: TestLine = {}, version = 2) =>
  w.block(0x05, version, (b) =>
    itemHead(b, l).sub(6, (s) => {
      s.u8(3)
        .int(1, line.tool ?? 15)
        .int(2, line.colour ?? 0)
        .double(3, line.thickness ?? 2)
        .float(4, 0)
        .sub(5, (p) => {
          for (const pt of line.points ?? [{ x: 0, y: 0 }]) {
            p.f32(pt.x).f32(pt.y);
            if (version === 1)
              p.f32(1)
                .f32(0)
                .f32((pt.width ?? 8) / 4)
                .f32((pt.pressure ?? 128) / 255);
            else
              p.u16(1)
                .u16(pt.width ?? 8)
                .u8(0)
                .u8(pt.pressure ?? 128);
          }
        })
        .id(6, 0, 1);
      if (line.moveId) s.id(7, 0, 9);
      if (line.rgba !== undefined) s.int(8, line.rgba);
    }),
  );

export const deletedItem = (w: PageBytes, type: number, l: Link) =>
  w.block(type, 1, (b) => itemHead(b, l, 1));

export const glyphItem = (w: PageBytes, l: Link) =>
  w.block(0x03, 1, (b) => itemHead(b, l).sub(6, (s) => s.u8(1)));

type TextRun = { id: Id; left?: Id; right?: Id; text?: string; format?: number; deleted?: number };

export const rootText = (
  w: PageBytes,
  runs: TextRun[],
  opts: { styles?: [Id, number][]; x?: number; y?: number; width?: number; mark?: number } = {},
) =>
  w.block(0x07, 1, (b) =>
    b
      .id(1, 0, 0)
      .sub(2, (s) =>
        s
          .sub(1, (t) =>
            t.sub(1, (u) => {
              u.varuint(runs.length);
              for (const run of runs)
                u.sub(0, (v) => {
                  v.id(2, ...run.id)
                    .id(3, ...(run.left ?? END))
                    .id(4, ...(run.right ?? END))
                    .int(5, run.deleted ?? 0);
                  if (run.text !== undefined || run.format !== undefined)
                    v.string(6, run.text ?? '', run.format);
                });
            }),
          )
          .sub(2, (t) =>
            t.sub(1, (u) => {
              const styles = opts.styles ?? [];
              u.varuint(styles.length);
              for (const [char, style] of styles)
                u.crdt(...char)
                  .id(1, 0, 1)
                  .sub(2, (v) => v.u8(opts.mark ?? 17).u8(style));
            }),
          ),
      )
      .sub(3, (s) => s.f64(opts.x ?? -468).f64(opts.y ?? 234))
      .float(4, opts.width ?? 936),
  );

export const sceneInfo = (w: PageBytes, paper?: [number, number], fields = 4) =>
  w.block(0x0d, 1, (b) => {
    b.lwwId(1, [0, 11]);
    if (fields > 1) b.lwwBool(2, true);
    if (fields > 2) b.lwwBool(3, true);
    if (paper) b.sub(5, (s) => s.u32(paper[0]).u32(paper[1]));
  });

/** One layer (0:11) under the root, its lines as `fill` writes them. */
export const oneLayerPage = (fill: (w: PageBytes) => unknown = () => {}) =>
  pageBytes((w) => {
    sceneTree(w, [0, 11]);
    treeNode(w, [0, 11]);
    groupItem(w, { id: [0, 13] }, [0, 11]);
    fill(w);
  });
