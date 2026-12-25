// The wall's arithmetic (docs/specs/013-workspace/explorer-designs.md "Lightbox"): from the room there is and the
// slider's step, how many pictures stand in a row and how tall each is, so every height is known before it is drawn.

/** The least a picture is wide at each step, in px: a contact sheet first, two across a desktop last. */
export const WALL_STEPS = [104, 156, 236, 348, 560] as const;
export const WALL_GAP_PX = 16;
/** Between one row and the next, whose edge line parts them already. */
export const ROW_GAP_PX = 6;
/** A picture is as wide as a screen is. */
const PICTURE_RATIO = 10 / 16;
/** The name's line under a picture, at normal text. */
const CAPTION_PX = 28;
/** The line over a picture, where a day, week or month is written on the first it holds. */
const EDGE_PX = 24;

export type WallGrid = {
  columns: number;
  tile: number;
  picture: number;
  /** The line over a picture, and the one under it, as tall as the text in them. */
  edge: number;
  caption: number;
  /** Names are drawn from the second step on. */
  captions: boolean;
  /** A row of tiles, its edge line and the gap under it. */
  row: number;
};

export function wallGrid(width: number, step: number, textScale = 1): WallGrid {
  const least = WALL_STEPS[step] ?? WALL_STEPS[2];
  const gap = gapAt(step);
  const columns = Math.max(1, Math.floor((width + gap) / (least + gap)));
  const tile = Math.max(1, (width - gap * (columns - 1)) / columns);
  const picture = Math.round(tile * PICTURE_RATIO);
  const captions = step > 0;
  const edge = EDGE_PX * textScale;
  const caption = CAPTION_PX * textScale;
  return {
    columns,
    tile,
    picture,
    edge,
    caption,
    captions,
    row: edge + picture + (captions ? caption : 0) + gap,
  };
}

export const gapAt = (step: number) => (step === 0 ? 8 : WALL_GAP_PX);

/** How tall a run of `count` tiles stands. */
export const wallHeight = (count: number, grid: WallGrid) =>
  Math.ceil(count / grid.columns) * grid.row;
