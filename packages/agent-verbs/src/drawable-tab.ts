// The tabs a reMarkable tablet can be sent (docs/specs/020-import-export/remarkable-import.md R31): a tab with a canvas
// to write on, drawn as a PDF page by `notebook send`; `tab ls` says which are, so a program skips the rest unasked.

import type { TabKind } from '@livedoc/document';

const DRAWABLE: ReadonlySet<string> = new Set<TabKind>(['diagram', 'event-storming']);

export const isDrawableTabKind = (kind: string): boolean => DRAWABLE.has(kind);
