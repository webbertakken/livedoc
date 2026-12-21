// The artifacts another program marked in a file's pages (docs/specs/035-pdf-documents/document-tools.md "Another
// program's headers and footers"): each page's own content streams read for their artifact sections, a section's
// properties named from the page's `/Properties` looked up there. Read with the writer, so the surface and the bake
// read the same; a page with none is left out.
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfRef,
  PdfStream,
  type PDF,
  type PdfObject,
} from '@libpdf/core';
import type { ArtifactsFound } from '../engine-contract';
import { PageName } from '../page-name';
import {
  artifactKindOf,
  artifactSectionsOf,
  type ArtifactSection,
  type ArtifactValue,
} from './artifact-sections';
import { inherited } from './inherited';

/** Each page's artifact sections another program marked, by name; pages with none left out. */
export type PageArtifacts = ReadonlyMap<PageName, readonly ArtifactSection[]>;

const LATIN1 = new TextDecoder('latin1');

const resolved = (pdf: PDF, value: PdfObject | undefined): PdfObject | undefined =>
  value instanceof PdfRef ? (pdf.getObject(value) ?? undefined) : value;

/** A properties value as a section is judged by it: names, and dictionaries of them; references followed once. */
function valueOf(pdf: PDF, value: PdfObject | undefined, depth = 0): ArtifactValue {
  const read = resolved(pdf, value);
  if (read instanceof PdfName) return { kind: 'name', name: read.value };
  if (read instanceof PdfDict && depth === 0) {
    const entries = new Map<string, ArtifactValue>();
    for (const [key, each] of read) entries.set(key.value, valueOf(pdf, each, depth + 1));
    return { kind: 'dict', entries };
  }
  return { kind: 'other' };
}

/** The content streams a page draws from, in order. */
function streamsOf(pdf: PDF, page: PdfDict): PdfStream[] {
  const contents = resolved(pdf, page.get('Contents'));
  const list = contents instanceof PdfArray ? [...contents] : [contents];
  return list.flatMap((each) => {
    const stream = resolved(pdf, each);
    return stream instanceof PdfStream ? [stream] : [];
  });
}

/** One page's artifact sections, its content streams read as one. */
function sectionsOn(pdf: PDF, page: PdfDict): ArtifactSection[] {
  const parts = streamsOf(pdf, page).map((stream) => stream.getDecodedData());
  // A stream without the tag holds no section: most pages are passed over without being read token by token.
  if (!parts.some((part) => LATIN1.decode(part).includes('/Artifact'))) return [];
  const joined = new Uint8Array(parts.reduce((sum, part) => sum + part.length + 1, 0));
  let at = 0;
  for (const part of parts) {
    joined.set(part, at);
    // The streams are read as one, a white byte between each (ISO 32000-2, 7.8.2).
    joined[at + part.length] = 0x0a;
    at += part.length + 1;
  }
  const resources = resolved(pdf, inherited(pdf, page, 'Resources'));
  const properties =
    resources instanceof PdfDict ? resolved(pdf, resources.get('Properties')) : undefined;
  return artifactSectionsOf(joined, (name) => {
    if (!(properties instanceof PdfDict)) return null;
    const value = valueOf(pdf, properties.get(name));
    return value.kind === 'dict' ? value.entries : null;
  });
}

/** Each page's artifact sections another program marked, by its name; `names` the inserted pages' by object number. */
export function readPageArtifacts(
  pdf: PDF,
  names: ReadonlyMap<number, PageName> = new Map(),
): PageArtifacts {
  const found = new Map<PageName, readonly ArtifactSection[]>();
  for (const page of pdf.getPages()) {
    const sections = sectionsOn(pdf, page.dict);
    if (sections.length === 0) continue;
    const object = page.ref.objectNumber;
    found.set(names.get(object) ?? PageName.ofObject(object), sections);
  }
  return found;
}

/** How many pages hold each kind found. */
export function artifactsFound(artifacts: PageArtifacts): ArtifactsFound {
  let headers = 0;
  let watermarks = 0;
  let backgrounds = 0;
  for (const sections of artifacts.values()) {
    const kinds = new Set(sections.map(artifactKindOf));
    if (kinds.has('header')) headers += 1;
    if (kinds.has('watermark')) watermarks += 1;
    if (kinds.has('background')) backgrounds += 1;
  }
  return { headers, watermarks, backgrounds };
}
