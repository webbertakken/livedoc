// A version as the history's routes answer it (docs/specs/029-sheets/sheet-store.md "The history's api").
import type { SheetVersionDto } from '@livedoc/api-schema';
import type { SheetVersionRecord } from '../sheet-history/versions';

export const versionDto = (v: SheetVersionRecord): SheetVersionDto => ({
  id: v.id,
  kind: v.kind,
  name: v.name,
  takenAt: v.takenAt,
  takenBy: v.takenBy,
  restoredFrom: v.restoredFrom,
  editors: [...v.editors],
});
