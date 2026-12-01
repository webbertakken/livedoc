// The canvas tool a mode starts with (docs/specs/007-editor/editor-modes.md "The tool a mode starts with"): Select in
// every mode, Hand in Plan (a board's cards take the pointer themselves), and Hand on a phone, where a drag should move
// the canvas. Plan also leaves Eraser and Format out (docs/specs/026-plan/plan-mode.md). The core's tool picker reads
// the left-out set; the canvas state's upkeep (hooks/canvas/useModeDefaultTool.ts) picks the start.
import type { EditorMode } from '@livedoc/document';
import type { CanvasTool } from '@/components/palette/palette.types';

export const PLAN_LEFT_OUT_TOOLS: ReadonlySet<string> = new Set(['eraser', 'format']);

export function modeDefaultTool(mode: EditorMode, mobile: boolean): CanvasTool {
  return mobile || mode === 'plan' ? 'pan' : 'select';
}
