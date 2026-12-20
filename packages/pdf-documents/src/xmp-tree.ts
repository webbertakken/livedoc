// A PDF's XMP metadata as Properties' read-only tree (docs/specs/035-pdf-documents/document-tools.md "Additional
// metadata"): a branch a schema, in the order first used, its properties as written, an array's items numbered (an
// Alt's by language), a structure's fields by name; at most `PDF_XMP_TREE_NODES_MAX` entries. DOM-free and pure.
import {
  attributeOf,
  childElements,
  parseXml,
  textContent,
  type XmlElement,
} from '@livedoc/office-packages';
import { PDF_XMP_TREE_NODES_MAX } from './limits';

const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const XML = 'http://www.w3.org/XML/1998/namespace';
const XMLNS = 'http://www.w3.org/2000/xmlns/';

/** An entry of the tree: a name, and either its value or what it holds. */
export type XmpNode =
  | { readonly name: string; readonly value: string }
  | { readonly name: string; readonly children: readonly XmpNode[] };

/** A schema: its prefix, its namespace, and its properties in the order written. */
export type XmpSchema = {
  readonly prefix: string;
  readonly uri: string;
  readonly properties: readonly XmpNode[];
};

/** The tree, and whether it was cut at `PDF_XMP_TREE_NODES_MAX` entries. */
export type XmpTreeRead = {
  readonly schemas: readonly XmpSchema[];
  readonly nodes: number;
  readonly cut: boolean;
};

/** The stored file's XMP as Additional metadata reads it: none, unreadable, or its tree. */
export type PdfXmpRead =
  | { readonly state: 'none' }
  | { readonly state: 'unreadable' }
  | { readonly state: 'read'; readonly tree: XmpTreeRead };

const ARRAYS = new Set(['Seq', 'Bag', 'Alt']);

/** Whether an attribute is a property: never RDF's own, a namespace declaration, nor `xml:lang`. */
const isPropertyAttribute = ({ uri }: { uri: string }): boolean =>
  uri !== '' && uri !== RDF && uri !== XMLNS && uri !== XML;

const nameOf = (element: { prefix: string; local: string }): string =>
  element.prefix ? `${element.prefix}:${element.local}` : element.local;

/** Counts entries as they are made, refusing past the limit. */
class Budget {
  used = 0;
  cut = false;
  take(): boolean {
    if (this.used >= PDF_XMP_TREE_NODES_MAX) {
      this.cut = true;
      return false;
    }
    this.used += 1;
    return true;
  }
}

/** A structure's fields: its own property attributes, then its property elements. */
function fieldsOf(holder: XmlElement, budget: Budget): XmpNode[] {
  const fields: XmpNode[] = [];
  for (const attribute of holder.attributes.filter(isPropertyAttribute)) {
    if (!budget.take()) return fields;
    fields.push({ name: nameOf(attribute), value: attribute.value.trim() });
  }
  for (const child of childElements(holder)) {
    if (!budget.take()) return fields;
    fields.push(propertyOf(child, nameOf(child), budget));
  }
  return fields;
}

/** A property (or an array's item) named `name`, its value read from `element`. */
function propertyOf(element: XmlElement, name: string, budget: Budget): XmpNode {
  const resource = attributeOf(element, RDF, 'resource');
  if (resource !== undefined) return { name, value: resource.trim() };
  if (attributeOf(element, RDF, 'parseType') === 'Resource')
    return { name, children: fieldsOf(element, budget) };
  const inner = childElements(element);
  const array = inner.find((child) => child.uri === RDF && ARRAYS.has(child.local));
  if (array) {
    const items = childElements(array).filter((child) => child.uri === RDF && child.local === 'li');
    const children: XmpNode[] = [];
    for (const [at, item] of items.entries()) {
      if (!budget.take()) break;
      const lang = array.local === 'Alt' ? attributeOf(item, XML, 'lang') : undefined;
      children.push(propertyOf(item, `[${lang ?? at + 1}]`, budget));
    }
    return { name, children };
  }
  const nested = inner.find((child) => child.uri === RDF && child.local === 'Description');
  if (nested) return { name, children: fieldsOf(nested, budget) };
  if (inner.length > 0 || element.attributes.some(isPropertyAttribute))
    return { name, children: fieldsOf(element, budget) };
  return { name, value: textContent(element).trim() };
}

/** The RDF element: the root, or under it (`x:xmpmeta`), as deep as the packet puts it. */
function rdfOf(element: XmlElement): XmlElement | null {
  if (element.uri === RDF && element.local === 'RDF') return element;
  for (const child of childElements(element)) {
    const found = rdfOf(child);
    if (found) return found;
  }
  return null;
}

export const XmpTree = {
  /** The metadata's tree; null where it is no XMP this reads. */
  read: (text: string): XmpTreeRead | null => {
    const parsed = parseXml(text, 'XMP');
    if (!parsed.ok) return null;
    const rdf = rdfOf(parsed.root);
    if (!rdf) return null;
    const budget = new Budget();
    const schemas = new Map<string, { prefix: string; properties: XmpNode[] }>();
    const schemaFor = (uri: string, prefix: string): XmpNode[] | null => {
      const held = schemas.get(uri);
      if (held) return held.properties;
      if (!budget.take()) return null;
      const made = { prefix, properties: [] };
      schemas.set(uri, made);
      return made.properties;
    };
    const descriptions = childElements(rdf).filter(
      (child) => child.uri === RDF && child.local === 'Description',
    );
    walk: for (const description of descriptions) {
      for (const attribute of description.attributes.filter(isPropertyAttribute)) {
        const properties = schemaFor(attribute.uri, attribute.prefix);
        if (!properties || !budget.take()) break walk;
        properties.push({ name: nameOf(attribute), value: attribute.value.trim() });
      }
      for (const child of childElements(description)) {
        const properties = schemaFor(child.uri, child.prefix);
        if (!properties || !budget.take()) break walk;
        properties.push(propertyOf(child, nameOf(child), budget));
      }
    }
    return {
      schemas: [...schemas].map(([uri, { prefix, properties }]) => ({ prefix, uri, properties })),
      nodes: budget.used,
      cut: budget.cut,
    };
  },
} as const;
