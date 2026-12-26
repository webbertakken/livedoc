// The comments and names in what LiveDoc keeps of a file and does not draw (docs/specs/034-text-documents/review.md
// "What a Viewer receives", "Undrawn content"): one reading of the XML of both formats, for whoever may have the
// document without its review (a Viewer's copy, a copy made without comments and suggestions). A comment goes out whole, a tracked change stays and loses its writer and its date.
// Everything else is handed on as the file has it, byte for byte; what may hold a review and cannot be read is left out.
import {
  listZip,
  looksLikeXml,
  ODF_NS,
  oleKind,
  resolvePartName,
  rewriteXml,
  startsWithZip,
  type KeptXml,
  type XmlEditOf,
  type XmlName,
} from '@livedoc/office-packages';
import type { KeptEntry, OdfSource, OoxmlSource } from '../model/text-document';
import { W_NS, W_STRICT_NS } from '../ooxml/ooxml-names';
import type { Source } from './live-source';
import { isObject } from './live-values';

/** Who made a change, once nobody may read who did: the same for every change (default). */
export const NOBODY_NAMED = 'Someone';
/** The date of a change of an OpenDocument file, which has to have one: the first a computer counts (default). */
const NO_DATE = '1970-01-01T00:00:00';

/** Word's own extensions of the format, a namespace for each year. */
const WORD_EXTENSIONS = 'http://schemas.microsoft.com/office/word/';
const isWord = (uri: string) =>
  uri === W_NS || uri === W_STRICT_NS || uri.startsWith(WORD_EXTENSIONS);

const WORD_COMMENT = new Set([
  'comment',
  'commentRangeStart',
  'commentRangeEnd',
  'commentReference',
  'annotationRef',
  // Which comment answers which, its lasting id, its time, and the list of those who commented.
  'commentEx',
  'commentId',
  'commentExtensible',
  'person',
  // Another file put in whole, its own comments and names with it, which nothing here reads or draws.
  'altChunk',
]);
/** What names the writer of a Word change, and when it was made; `null` is taken out. */
const WORD_WRITER: Readonly<Record<string, string | null>> = {
  author: NOBODY_NAMED,
  initials: null,
  date: null,
  dateUtc: null,
};
const ODF_COMMENT = new Set(['annotation', 'annotation-end']);
/** The writer and date of a change as OpenOffice's first files name them, attributes of the change. */
const ODF_WRITER: Readonly<Record<string, string | null>> = {
  'chg-author': NOBODY_NAMED,
  'chg-date-time': null,
};

const isChangeInfo = (name: XmlName | undefined) =>
  name?.uri === ODF_NS.office && name.local === 'change-info';

const editOf: XmlEditOf = (element, parent) => {
  if (isWord(element.uri)) {
    if (WORD_COMMENT.has(element.local)) return 'remove';
    return {
      attribute: ({ uri, local }) => (uri === '' || isWord(uri) ? WORD_WRITER[local] : undefined),
    };
  }
  if (element.uri === ODF_NS.office && ODF_COMMENT.has(element.local)) return 'remove';
  if (isChangeInfo(parent)) {
    if (element.uri === ODF_NS.dc && element.local === 'creator') return { text: NOBODY_NAMED };
    if (element.uri === ODF_NS.dc && element.local === 'date') return { text: NO_DATE };
    // What its writer said of the change.
    return 'remove';
  }
  return {
    attribute: ({ uri, local }) =>
      isWord(uri) ? WORD_WRITER[local] : uri === ODF_NS.office ? ODF_WRITER[local] : undefined,
  };
};

/** The names a review is written with: XML without any of them holds none, and is not read further. */
const REVIEW_NAMES =
  /comment|annotation|person|altChunk|author|initials|change-info|chg-date-time|[:\s]date(?:Utc)?\s*=/;

/** The encoding an XML part is written in, by its byte order: the two an office file may use. */
function encodingOf([a, b]: Uint8Array): 'utf-8' | 'utf-16le' | 'utf-16be' {
  if ((a === 0xff && b === 0xfe) || (a === 0x3c && b === 0)) return 'utf-16le';
  return (a === 0xfe && b === 0xff) || (a === 0 && b === 0x3c) ? 'utf-16be' : 'utf-8';
}

function decoded(data: Uint8Array, encoding: string): string | null {
  try {
    return new TextDecoder(encoding, { fatal: true, ignoreBOM: false }).decode(data);
  } catch {
    return null;
  }
}

/** An XML part without its review; the same bytes when it holds none, null when that cannot be told. */
function xmlPart(data: Uint8Array): Uint8Array | null {
  const encoding = encodingOf(data);
  const read = decoded(data, encoding);
  // Bytes that are no text hold a review only where its names stand among them.
  if (read === null)
    return encoding !== 'utf-8' || REVIEW_NAMES.test(new TextDecoder().decode(data)) ? null : data;
  if (!REVIEW_NAMES.test(read)) return data;
  const text = rewriteXml(read, editOf);
  if (text === null) return null;
  if (text === read) return data;
  return new TextEncoder().encode(
    encoding === 'utf-8'
      ? text
      : text.replace(/^(<\?xml[^>]*?encoding=)(["'])[^"']*\2/, '$1$2UTF-8$2'),
  );
}

/** What a package inside the file is known by to hold writing or a review of its own. */
const REVIEWED_ENTRY =
  /(?:^|\/)(?:comments|threadedComments|commentAuthors|authors|persons|people|revisions|embeddings)|^word\/|(?:^|\/)content\.xml$/i;

/** Whether a file inside the file may hold a review nobody here can read: a Word file, a workbook with comments. */
function holdsUnreadReview(data: Uint8Array): boolean {
  if (oleKind(data) !== undefined) return true;
  if (!startsWithZip(data)) return false;
  const listed = listZip(data);
  return !listed.ok || listed.entries.some((entry) => REVIEWED_ENTRY.test(entry.name));
}

const NOTHING = new Uint8Array();

/** A part without its review: null leaves it out, with what names it. */
function partWithout(part: KeptEntry): KeptEntry | null {
  if (/[/+]xml$/i.test(part.mediaType) || looksLikeXml(part.data)) {
    const data = xmlPart(part.data);
    return data === null ? null : data === part.data ? part : { ...part, data };
  }
  // Emptied, its place kept: the drawing of a chart or an object stands without the file behind it.
  return holdsUnreadReview(part.data) ? { ...part, data: NOTHING } : part;
}

/** The parts that hold comments, or another file put in whole, by their type or the type of what names them. */
const COMMENTS_TYPE = /wordprocessingml\.(?:comments|people)/i;
const COMMENTS_RELATIONSHIP = /\/(?:comments\w*|people|aFChunk)$/;

const isKept = (value: unknown): value is KeptXml =>
  isObject(value) && typeof value.xml === 'string' && isObject(value.ns);

/** A start tag kept alone (a section's), read by closing it. */
function startTagWithout({ xml, ns }: KeptXml): string | null {
  const name = /^<([^\s/>]+)/.exec(xml)?.[1];
  const close = `</${name}>`;
  const read = name === undefined ? null : rewriteXml(xml + close, editOf, ns);
  return read?.endsWith(close) ? read.slice(0, -close.length) : null;
}

/** A kept element without its review: null when it was a comment, or may hold one and cannot be read. */
function keptWithout(kept: KeptXml): KeptXml | null {
  if (!REVIEW_NAMES.test(kept.xml)) return kept;
  const xml = rewriteXml(kept.xml, editOf, kept.ns) ?? startTagWithout(kept);
  if (!xml) return null;
  return xml === kept.xml ? kept : { ...kept, xml };
}

const NO_XML: KeptXml = { xml: '', ns: {} };

/** A value without the review in the XML it keeps, at any depth and under any name; the same value when it has none. */
function valueWithout(value: unknown): unknown {
  if (isKept(value)) return keptWithout(value) ?? NO_XML;
  if (Array.isArray(value)) {
    const items = value.flatMap((item: unknown) => {
      const kept = valueWithout(item);
      return kept === NO_XML ? [] : [kept];
    });
    return items.length === value.length && items.every((item, i) => item === value[i])
      ? value
      : items;
  }
  if (!isObject(value)) return value;
  const entries = Object.entries(value).map(([key, inner]) => [key, valueWithout(inner)] as const);
  return entries.every(([key, inner]) => inner === value[key])
    ? value
    : Object.fromEntries(entries);
}

function ooxmlWithout(source: OoxmlSource): OoxmlSource {
  const out = new Set<string>();
  for (const [from, relationships] of source.relationships)
    for (const { type, target, external } of relationships) {
      const name = external ? undefined : resolvePartName(from, target);
      if (name !== undefined && COMMENTS_RELATIONSHIP.test(type)) out.add(name);
    }
  const parts = source.parts.flatMap((part) => {
    const kept =
      out.has(part.name) || COMMENTS_TYPE.test(part.mediaType) ? null : partWithout(part);
    if (kept === null) out.add(part.name);
    return kept ?? [];
  });
  const relationships = new Map(
    [...source.relationships]
      .filter(([from]) => !out.has(from))
      .map(([from, held]) => [
        from,
        held.filter((r) => r.external || !out.has(resolvePartName(from, r.target) ?? '')),
      ]),
  );
  return { ...source, parts, relationships };
}

/** LibreOffice's saved versions of the document: who saved each, what they said of it, and each one whole. */
const SAVED_VERSIONS = /^(?:VersionList\.xml$|Versions\/)/;

const odfWithout = (source: OdfSource): OdfSource => ({
  ...source,
  entries: source.entries.flatMap((entry) =>
    SAVED_VERSIONS.test(entry.name) ? [] : (partWithout(entry) ?? []),
  ),
});

export const UndrawnReview = {
  /** Any value of the document (an attribute, a style, a text's formatting) without the review in the XML it keeps. */
  without: <T>(value: T): T => valueWithout(value) as T,
  /** What a file brought around the document, without its comments and names. */
  withoutSource: (source: Source): Source => {
    const kept = valueWithout(source) as Source;
    return kept.format === 'ooxml' ? ooxmlWithout(kept) : odfWithout(kept);
  },
} as const;
