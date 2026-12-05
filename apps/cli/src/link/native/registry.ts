// The native adapters (docs/specs/027-repositories/native-files.md "What a link writes"): one entry a kind written
// as a native file. A kind adds its adapter here; a document whose native tab has no adapter keeps its mirror file.

import type { TabKind } from '@livedoc/document';
import type { NativeAdapter } from './native-adapter';
import { PDF_DOCUMENT_ADAPTER } from './pdf-adapter';
import { SPREADSHEET_ADAPTER } from './spreadsheet-adapter';
import { TEXT_DOCUMENT_ADAPTER } from './text-document-adapter';

export const NATIVE_ADAPTERS: readonly NativeAdapter[] = [
  TEXT_DOCUMENT_ADAPTER,
  SPREADSHEET_ADAPTER,
  PDF_DOCUMENT_ADAPTER,
];

/** The adapter that writes tabs of this kind, or null when none does. */
export const nativeAdapterOf = (tabKind: TabKind): NativeAdapter | null =>
  NATIVE_ADAPTERS.find((a) => a.tabKind === tabKind) ?? null;
