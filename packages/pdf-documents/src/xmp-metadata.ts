// A PDF's XMP metadata (docs/specs/035-pdf-documents/document-tools.md "Description"): the standard properties and
// the conformance claims read from it, and properties written into it in step with the information dictionary, every
// other part of it kept as the file wrote it. DOM-free, on the repo's one XML parser, so the browser's engine and the
// room bake alike: a property's old elements and attributes are cut out of the text, and one description holding the
// new values is put before the RDF's end.
import {
  attributeOf,
  childElements,
  escapeXmlAttribute,
  escapeXmlText,
  parseXml,
  textContent,
  type XmlElement,
} from '@livedoc/office-packages';
import type { PdfStandardProperty, StandardValues } from './document-properties';

export const XMP_NS = {
  rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
  dc: 'http://purl.org/dc/elements/1.1/',
  pdf: 'http://ns.adobe.com/pdf/1.3/',
  pdfx: 'http://ns.adobe.com/pdfx/1.3/',
  pdfaid: 'http://www.aiim.org/pdfa/ns/id/',
  pdfuaid: 'http://www.aiim.org/pdfua/ns/id/',
  pdfxid: 'http://www.npes.org/pdfx/ns/id/',
  xmp: 'http://ns.adobe.com/xap/1.0/',
  xml: 'http://www.w3.org/XML/1998/namespace',
} as const;

/** The XMP properties a standard one is written to: the first is the one read. */
const HOMES: Readonly<Record<PdfStandardProperty, readonly (readonly [string, string])[]>> = {
  title: [[XMP_NS.dc, 'title']],
  author: [[XMP_NS.dc, 'creator']],
  subject: [[XMP_NS.dc, 'description']],
  keywords: [
    [XMP_NS.pdf, 'Keywords'],
    [XMP_NS.dc, 'subject'],
  ],
};

/** What else Properties shows of the metadata: the program that made it, the producer, and the dates as written. */
export type XmpFacts = {
  readonly creator?: string;
  readonly producer?: string;
  readonly created?: string;
  readonly modified?: string;
};

/** Where each fact is in the metadata. */
const FACTS: Readonly<Record<keyof XmpFacts, readonly [string, string]>> = {
  creator: [XMP_NS.xmp, 'CreatorTool'],
  producer: [XMP_NS.pdf, 'Producer'],
  created: [XMP_NS.xmp, 'CreateDate'],
  modified: [XMP_NS.xmp, 'ModifyDate'],
};

/** What the metadata says: the standard properties it holds, its facts, and the conformance claims it makes. */
export type XmpRead = {
  readonly standard: Partial<StandardValues>;
  readonly facts: XmpFacts;
  /** Each claim, as "PDF/A-2b", "PDF/UA-1" or "PDF/X-4", in that order. */
  readonly conformance: readonly string[];
};

/** Properties to write: the standard ones set (empty taking one away), custom ones by name (null taking one away). */
export type XmpWriting = {
  readonly standard: Partial<StandardValues>;
  readonly custom: ReadonlyMap<string, string | null>;
};

/** A standard a file claims to meet: PDF/A, PDF/UA or PDF/X (saving.md "Conformance claims"). */
export type ConformanceClaim = 'pdfa' | 'pdfua' | 'pdfx';

/** The claim a property of the metadata makes; null for any other property. */
function claimOf(uri: string, local: string): ConformanceClaim | null {
  if (uri === XMP_NS.pdfaid) return 'pdfa';
  if (uri === XMP_NS.pdfuaid) return 'pdfua';
  // The older PDF/X files write theirs among the extension properties.
  if (uri === XMP_NS.pdfxid || (uri === XMP_NS.pdfx && local.startsWith('GTS_PDFX'))) return 'pdfx';
  return null;
}

const descriptionsOf = (rdf: XmlElement): XmlElement[] =>
  childElements(rdf).filter((child) => child.uri === XMP_NS.rdf && child.local === 'Description');

/** The RDF element: the root, or under it (`x:xmpmeta`), as deep as the packet puts it. */
function rdfOf(element: XmlElement): XmlElement | null {
  if (element.uri === XMP_NS.rdf && element.local === 'RDF') return element;
  for (const child of childElements(element)) {
    const found = rdfOf(child);
    if (found) return found;
  }
  return null;
}

/** A property's value as text: an Alt's default (else first) item, a Seq's or Bag's items joined, else its text. */
function valueOf(property: XmlElement): string {
  const container = childElements(property).find(
    (child) => child.uri === XMP_NS.rdf && ['Alt', 'Seq', 'Bag'].includes(child.local),
  );
  if (!container) return textContent(property).trim();
  const items = childElements(container).filter(
    (child) => child.uri === XMP_NS.rdf && child.local === 'li',
  );
  if (container.local === 'Alt') {
    const own = items.find((item) => attributeOf(item, XMP_NS.xml, 'lang') === 'x-default');
    return textContent(own ?? items[0] ?? container).trim();
  }
  return items.map((item) => textContent(item).trim()).join('; ');
}

/** A property of the descriptions, as an element or an attribute; null where none holds it. */
function find(descriptions: readonly XmlElement[], uri: string, local: string): string | null {
  for (const description of descriptions) {
    const attribute = attributeOf(description, uri, local);
    if (attribute !== undefined) return attribute;
    const element = childElements(description).find(
      (child) => child.uri === uri && child.local === local,
    );
    if (element) return valueOf(element);
  }
  return null;
}

function conformanceOf(descriptions: readonly XmlElement[]): string[] {
  const claims: string[] = [];
  const part = find(descriptions, XMP_NS.pdfaid, 'part');
  if (part)
    claims.push(
      `PDF/A-${part}${(find(descriptions, XMP_NS.pdfaid, 'conformance') ?? '').toLowerCase()}`,
    );
  const ua = find(descriptions, XMP_NS.pdfuaid, 'part');
  if (ua) claims.push(`PDF/UA-${ua}`);
  const x =
    find(descriptions, XMP_NS.pdfxid, 'GTS_PDFXVersion') ??
    find(descriptions, XMP_NS.pdfx, 'GTS_PDFXConformance') ??
    find(descriptions, XMP_NS.pdfx, 'GTS_PDFXVersion');
  if (x) claims.push(x);
  return claims;
}

/** Where a start tag ends: after its `>`, quotes stepped over. */
function startTagEnd(source: string, from: number): number {
  let quote: string | null = null;
  for (let at = from; at < source.length; at += 1) {
    const char = source[at]!;
    if (quote) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '>') return at + 1;
  }
  return source.length;
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

type Splice = { readonly from: number; readonly to: number; readonly text: string };

/** The cuts that take every property `isCut` names out of the descriptions, written as an element or an attribute. */
function cutsOf(
  source: string,
  descriptions: readonly XmlElement[],
  isCut: (uri: string, local: string) => boolean,
): Splice[] {
  const cuts: Splice[] = [];
  for (const description of descriptions) {
    const end = startTagEnd(source, description.start);
    const attributes = description.attributes.filter(({ uri, local }) => isCut(uri, local));
    if (attributes.length > 0) {
      let tag = source.slice(description.start, end);
      for (const { prefix, local } of attributes)
        tag = tag.replace(
          new RegExp(
            `\\s+${escapeRegExp(prefix)}:${escapeRegExp(local)}\\s*=\\s*("[^"]*"|'[^']*')`,
          ),
          '',
        );
      cuts.push({ from: description.start, to: end, text: tag });
    }
    for (const child of childElements(description))
      if (isCut(child.uri, child.local)) cuts.push({ from: child.start, to: child.end, text: '' });
  }
  return cuts;
}

/** `source` with each splice put in its place. */
function spliced(source: string, splices: readonly Splice[]): string {
  let out = source;
  for (const { from, to, text } of [...splices].sort((a, b) => b.from - a.from))
    out = out.slice(0, from) + text + out.slice(to);
  return out;
}

function alt(value: string): string {
  return `<rdf:Alt><rdf:li xml:lang="x-default">${escapeXmlText(value)}</rdf:li></rdf:Alt>`;
}

/** The new values as XMP properties, in a fixed order. */
function propertiesXml({ standard, custom }: XmpWriting): string {
  const parts: string[] = [];
  if (standard.title) parts.push(`<dc:title>${alt(standard.title)}</dc:title>`);
  if (standard.author)
    parts.push(
      `<dc:creator><rdf:Seq><rdf:li>${escapeXmlText(standard.author)}</rdf:li></rdf:Seq></dc:creator>`,
    );
  if (standard.subject) parts.push(`<dc:description>${alt(standard.subject)}</dc:description>`);
  if (standard.keywords) {
    parts.push(`<pdf:Keywords>${escapeXmlText(standard.keywords)}</pdf:Keywords>`);
    const words = standard.keywords
      .split(/[,;]/)
      .map((word) => word.trim())
      .filter(Boolean);
    if (words.length > 0)
      parts.push(
        `<dc:subject><rdf:Bag>${words.map((word) => `<rdf:li>${escapeXmlText(word)}</rdf:li>`).join('')}</rdf:Bag></dc:subject>`,
      );
  }
  for (const [name, value] of [...custom].sort(([a], [b]) => (a < b ? -1 : 1)))
    if (value) parts.push(`<pdfx:${name}>${escapeXmlText(value)}</pdfx:${name}>`);
  return parts.join('');
}

function descriptionXml(writing: XmpWriting): string {
  const inner = propertiesXml(writing);
  if (!inner) return '';
  const ns = (['rdf', 'dc', 'pdf', 'pdfx'] as const)
    .map((prefix) => `xmlns:${prefix}="${escapeXmlAttribute(XMP_NS[prefix])}"`)
    .join(' ');
  return `<rdf:Description rdf:about="" ${ns}>${inner}</rdf:Description>`;
}

/** The fixed id every XMP packet header carries (XMP part 1, 7.3.2). */
const PACKET_ID = 'W5M0MpCehiHzreSzNTczkc9d';

export const Xmp = {
  /** What the metadata says; null where it is no XMP this reads. */
  read: (text: string): XmpRead | null => {
    const parsed = parseXml(text, 'XMP');
    if (!parsed.ok) return null;
    const rdf = rdfOf(parsed.root);
    if (!rdf) return null;
    const descriptions = descriptionsOf(rdf);
    const standard: Partial<Record<PdfStandardProperty, string>> = {};
    for (const [property, [home]] of Object.entries(HOMES) as [
      PdfStandardProperty,
      (typeof HOMES)[PdfStandardProperty],
    ][]) {
      const value = find(descriptions, home![0], home![1]);
      if (value) standard[property] = value;
    }
    const facts: Partial<Record<keyof XmpFacts, string>> = {};
    for (const [fact, [uri, local]] of Object.entries(FACTS) as [
      keyof XmpFacts,
      readonly [string, string],
    ][]) {
      const value = find(descriptions, uri, local);
      if (value) facts[fact] = value;
    }
    return { standard, facts, conformance: conformanceOf(descriptions) };
  },

  /**
   * The metadata with the properties written in: each one written cut out of every description, as an element or an
   * attribute, and those with a value put in one description of their own; the rest kept as written. A packet of its
   * own where `text` is null; null where `text` is no XMP this reads.
   */
  write: (text: string | null, writing: XmpWriting): string | null => {
    if (text === null) {
      return (
        `<?xpacket begin="\uFEFF" id="${PACKET_ID}"?>` +
        `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="${XMP_NS.rdf}">` +
        descriptionXml(writing) +
        `</rdf:RDF></x:xmpmeta><?xpacket end="w"?>`
      );
    }
    const parsed = parseXml(text, 'XMP');
    if (!parsed.ok) return null;
    const rdf = rdfOf(parsed.root);
    if (!rdf) return null;
    const { source } = parsed;
    const written: (readonly [string, string])[] = [
      ...(Object.keys(writing.standard) as PdfStandardProperty[]).flatMap((key) => HOMES[key]),
      ...[...writing.custom.keys()].map((name) => [XMP_NS.pdfx, name] as const),
    ];
    const splices = cutsOf(source, descriptionsOf(rdf), (uri, local) =>
      written.some(([u, l]) => u === uri && l === local),
    );
    const added = descriptionXml(writing);
    const rdfStartEnd = startTagEnd(source, rdf.start);
    if (rdfStartEnd >= rdf.end && source.slice(rdf.start, rdf.end).endsWith('/>')) {
      // An empty RDF written as one tag is opened to hold the description.
      const tag = source.slice(rdf.start, rdf.end);
      const name = `${rdf.prefix ? `${rdf.prefix}:` : ''}RDF`;
      splices.push({
        from: rdf.start,
        to: rdf.end,
        text: `${tag.slice(0, -2).trimEnd()}>${added}</${name}>`,
      });
    } else if (added) {
      const close = source.lastIndexOf('</', rdf.end - 1);
      splices.push({ from: close, to: close, text: added });
    }
    return spliced(source, splices);
  },

  /**
   * The metadata with its conformance claims cut out and the rest kept as written, and which they were; null where it
   * makes none, or is no XMP this reads.
   */
  withoutClaims: (
    text: string,
  ): { readonly text: string; readonly claims: readonly ConformanceClaim[] } | null => {
    const parsed = parseXml(text, 'XMP');
    const rdf = parsed.ok ? rdfOf(parsed.root) : null;
    if (!parsed.ok || !rdf) return null;
    const found = new Set<ConformanceClaim>();
    const cuts = cutsOf(parsed.source, descriptionsOf(rdf), (uri, local) => {
      const claim = claimOf(uri, local);
      if (claim) found.add(claim);
      return claim !== null;
    });
    if (found.size === 0) return null;
    const claims = (['pdfa', 'pdfua', 'pdfx'] as const).filter((claim) => found.has(claim));
    return { text: spliced(parsed.source, cuts), claims };
  },
} as const;
