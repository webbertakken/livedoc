// Where the office shell remembers its panels in this browser (docs/specs/004-interface-design/office-shell.md "Side
// panels"): the right panel's width, one for every kind, and which panels are open, per kind.
import {
  readLocalStorageSafe,
  safeJson,
  storedRecord,
  writeLocalStorageSafe,
} from '@/lib/local-storage-safe';
import {
  clampPanelWidth,
  OFFICE_PANELS_KEY,
  OpenPanels,
  type OfficePanelSpec,
} from './office-panels';

export const OFFICE_PANEL_WIDTH_KEY = 'livedoc:v2:office-panel-width';

export function readOfficePanelWidth(): number {
  const raw = readLocalStorageSafe(OFFICE_PANEL_WIDTH_KEY);
  return clampPanelWidth(raw === null ? Number.NaN : Number(raw));
}

export function writeOfficePanelWidth(width: number): void {
  writeLocalStorageSafe(OFFICE_PANEL_WIDTH_KEY, String(clampPanelWidth(width)));
}

function storedPanels(): Record<string, unknown> {
  const raw = readLocalStorageSafe(OFFICE_PANELS_KEY);
  return (raw === null ? null : storedRecord(safeJson(raw))) ?? {};
}

/** The kind's open panels as remembered; `first` (none unless given) while nothing is remembered for the kind. */
export function readOpenPanels(
  kind: string,
  panels: readonly OfficePanelSpec[],
  first: OpenPanels = OpenPanels.none,
): OpenPanels {
  const stored = storedPanels()[kind];
  return OpenPanels.parse(stored === undefined ? first : stored, panels);
}

export function writeOpenPanels(kind: string, open: OpenPanels): void {
  writeLocalStorageSafe(OFFICE_PANELS_KEY, JSON.stringify({ ...storedPanels(), [kind]: open }));
}
