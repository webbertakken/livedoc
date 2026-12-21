// A named place's row menu in the Places tab (docs/specs/035-pdf-documents/objects.md "Named places": Rename, Delete),
// as the office shell's context entries, offered in Editing.
import type { OfficeEntry } from '@/lib/office/office-catalogue';

export const PLACE_RENAME = 'pdf-place-rename';
export const PLACE_DELETE = 'pdf-place-delete';

export const PDF_PLACE_MENU: readonly OfficeEntry[] = [
  { kind: 'item', id: PLACE_RENAME, label: 'Rename', level: 'edit', status: 'built' },
  { kind: 'item', id: PLACE_DELETE, label: 'Delete', level: 'edit', status: 'built' },
];
