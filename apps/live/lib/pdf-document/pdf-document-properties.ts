// File > Properties' Description (docs/specs/035-pdf-documents/document-tools.md "Description"): what it says of the
// file, each value as a person reads it, its copy, and Apply: what changed made one undo step, live for everyone.
import {
  DocumentProperties,
  INITIAL_VIEW_ENTRY,
  InitialView,
  PdfChange,
  PdfChangeset,
  PdfDate,
  PdfLiveChanges,
  type CustomNameRefusal,
  type InitialViewSet,
  type PageInfo,
  type PageName,
  type PdfPropertiesRead,
  type PropertiesShown,
} from '@livedoc/pdf-documents';
import type * as Y from 'yjs';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { pdfPageSizeNamed, pdfSizeShown } from './pdf-page-resize';
import { pdfSizeText } from './pdf-pill';
import { PDF_LOCAL_ORIGIN, type PdfUndo } from './pdf-undo';

export const PDF_PROPERTIES_COPY = {
  title: 'Properties',
  reading: 'Reading properties…',
  failed: 'The properties couldn’t be read.',
  none: 'None',
  yes: 'Yes',
  no: 'No',
  custom: 'Custom properties',
  noCustom: 'No custom properties.',
  add: 'Add property',
  name: 'Name',
  value: 'Value',
  apply: 'Apply',
  remove: 'Remove',
  removeOf: (name: string) => `Remove ${name}`,
  applied: 'Properties changed.',
  refusals: {
    empty: 'Name the property.',
    form: 'A name is letters and digits, starting with a letter, at most 64.',
    standard: 'That name is one of the standard properties.',
    taken: 'There is a property of that name already.',
  } satisfies Readonly<Record<CustomNameRefusal, string>>,
} as const;

/** The four a person changes, labelled, in the order shown. */
export const PDF_STANDARD_FIELDS = [
  ['title', 'Title'],
  ['author', 'Author'],
  ['subject', 'Subject'],
  ['keywords', 'Keywords'],
] as const;

/** A date as the file writes it (a PDF date or an XMP date) in the person's locale; as written where it is no date. */
export function pdfDateShown(written: string): string {
  if (written === '') return PDF_PROPERTIES_COPY.none;
  const ms = PdfDate.read(written) ?? Date.parse(written);
  return Number.isFinite(ms)
    ? new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    : written;
}

/** A page's size as Resize pages gives it: "210 × 297 mm (A4)". */
export function pdfPageSizeText({ width, height }: Pick<PageInfo, 'width' | 'height'>): string {
  const [w, h] = pdfSizeShown([width, height]);
  const named = pdfPageSizeNamed([width, height]);
  const mm = `${w.toLocaleString('en-GB')} × ${h.toLocaleString('en-GB')} mm`;
  return named ? `${mm} (${named.name})` : mm;
}

/** What the file is, beside the four a person changes: what the Description shows as text. */
export type PdfPropertiesFacts = {
  readonly name: string;
  readonly firstPage: Pick<PageInfo, 'width' | 'height'> | null;
  readonly pages: number;
  readonly bytes: number;
  readonly version: string | null;
};

/** The Description's facts, each labelled, in the order shown. */
export function pdfPropertiesFacts(
  read: PdfPropertiesRead,
  facts: PdfPropertiesFacts,
): readonly (readonly [string, string])[] {
  const { none, yes, no } = PDF_PROPERTIES_COPY;
  const or = (text: string) => text || none;
  return [
    ['File name', or(facts.name)],
    ['Created', pdfDateShown(read.created)],
    ['Modified', pdfDateShown(read.modified)],
    ['Application', or(read.creator)],
    ['PDF producer', or(read.producer)],
    ['PDF version', or(facts.version ?? '')],
    ['Page size', facts.firstPage ? pdfPageSizeText(facts.firstPage) : none],
    ['Pages', facts.pages.toLocaleString('en-GB')],
    ['File size', pdfSizeText(facts.bytes)],
    ['Tagged PDF', read.tagged ? yes : no],
    ['Conformance', read.conformance.join(', ') || none],
    ['Fast web view', read.linearised ? yes : no],
  ];
}

/** The properties shown now: the file's, the live changes over them. */
export const pdfPropertiesShown = (doc: Y.Doc, read: PdfPropertiesRead): PropertiesShown =>
  DocumentProperties.shown(read, PdfLiveChanges.properties(doc));

/** The initial view shown now: the file's, the live changes over it (document-tools.md "Initial view"). */
export const pdfInitialViewShown = (doc: Y.Doc, read: PdfPropertiesRead): InitialView =>
  InitialView.shown(read.initialView, PdfLiveChanges.initialView(doc));

/**
 * Apply (document-tools.md "Description", "Initial view"): what changed from `before` to `after`, and the initial
 * view's parts `view` sets, as one step made at `page`; answers how many changed, 0 where none did; null where it was
 * refused.
 */
export function applyPdfProperties(
  { doc, undo, page }: { doc: Y.Doc; undo: PdfUndo | null; page: PageName },
  read: PdfPropertiesRead,
  before: PropertiesShown,
  after: PropertiesShown,
  view: InitialViewSet = {},
): number | null {
  const delta = DocumentProperties.delta(read, before, after);
  const entries = doc.getMap<unknown>('document');
  const properties = PdfChange.setProperties(entries.has('properties'), delta);
  const initialView = PdfChange.setInitialView(entries.has(INITIAL_VIEW_ENTRY), view);
  const changes = initialView ? [...properties, initialView] : properties;
  if (changes.length === 0) return 0;
  const apply = () => PdfChangeset.apply(doc, changes, PDF_LOCAL_ORIGIN);
  const result = undo ? undo.step({ page }, apply) : apply();
  if (!result.ok) {
    debugLog(`[pdf] properties-refused reason=${result.refusal}`);
    return null;
  }
  debugLog(`[pdf] properties-set count=${changes.length}`);
  if (properties.length > 0) track('Pdf', 'Changed', 'Properties');
  if (initialView) track('Pdf', 'Changed', 'InitialView');
  return (
    Object.keys(delta.standard).length +
    delta.custom.size +
    delta.drop.length +
    Object.keys(view).length
  );
}
