// The marker widths a Sketch-mode pen offers (docs/specs/023-draw-mode/draw-mode.md "Pens"), shared by the pens and
// by every import that lands ink (docs/specs/020-import-export/board-scene.md "Widths").

// A marker width's preset name, stored in place of its px.
export type PenWidthId = 'fine' | 'medium' | 'bold';

// Subtle at 100%: a line, not a felt tip. Tuned with the operator: Medium is
// 1.5 px, a notch either side. The floor is 1 px, the least `penWidth` validates.
export const WHITEBOARD_PEN_WIDTHS: readonly { id: PenWidthId; label: string; px: number }[] = [
  { id: 'fine', label: 'Fine', px: 1 },
  { id: 'medium', label: 'Medium', px: 1.5 },
  { id: 'bold', label: 'Bold', px: 2.5 },
];
