// The keys an edit keeps for itself beyond saving and moving (docs/specs/029-sheets/grid-and-editing.md "Editing",
// "Formulas"; keyboard-shortcuts.md): a line break, array entry, F4's anchors, Shift+F1 and F1 showing the function
// help card and sizing it, F2 and Ctrl+E switching range selection (D814), F9 the result preview (D816), and the
// formula bar's resize keys (D815), read as Google gives them for the platform. Ctrl+Enter is a Mac's line break;
// elsewhere it fills, as ⌘+Enter does on a Mac.
import type { OfficePlatform } from '@/lib/office/shortcut-notation';

type EditKey = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>;

export type FormulaKey =
  | 'lineBreak'
  | 'arrayEntry'
  | 'anchors'
  | 'helpShown'
  | 'helpSize'
  | 'rangeSelection'
  | 'previews'
  | 'barTaller'
  | 'barShorter';

// The modifiers beside Ctrl that resize the formula bar: none on a PC, Option on a Mac, Shift on ChromeOS.
const RESIZE_WITH: Record<OfficePlatform, { altKey: boolean; shiftKey: boolean }> = {
  pc: { altKey: false, shiftKey: false },
  mac: { altKey: true, shiftKey: false },
  chromeos: { altKey: false, shiftKey: true },
};

function resizeKey(e: EditKey, platform: OfficePlatform): FormulaKey | null {
  const want = RESIZE_WITH[platform];
  if (!e.ctrlKey || e.metaKey || e.altKey !== want.altKey || e.shiftKey !== want.shiftKey)
    return null;
  return e.key === 'ArrowDown' ? 'barTaller' : 'barShorter';
}

export function formulaKey(e: EditKey, platform: OfficePlatform): FormulaKey | null {
  const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
  if (e.key === 'F4') return plain && !e.shiftKey ? 'anchors' : null;
  if (e.key === 'F1') return plain ? (e.shiftKey ? 'helpShown' : 'helpSize') : null;
  if (e.key === 'F2') return plain && !e.shiftKey ? 'rangeSelection' : null;
  if (e.key === 'F9') return plain && !e.shiftKey ? 'previews' : null;
  if (e.key === 'e' && e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) return 'rangeSelection';
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') return resizeKey(e, platform);
  if (e.key !== 'Enter') return null;
  if (e.altKey) return 'lineBreak';
  if ((e.ctrlKey || e.metaKey) && e.shiftKey) return 'arrayEntry';
  if (platform === 'mac' && e.ctrlKey && !e.metaKey) return 'lineBreak';
  return null;
}
