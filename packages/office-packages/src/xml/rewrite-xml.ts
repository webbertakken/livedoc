// XML rewritten in place, read as a stream: only the elements and attributes an edit names change, every other character
// stays as the file wrote it. No tree is built, so a part of several megabytes costs its text and nothing more.
import { SaxesParser, type SaxesAttributeNS } from 'saxes';
import { escapeXmlAttribute, escapeXmlText } from './xml-write';
import type { XmlBindings } from './xml-tree';

/** A name resolved by its namespace; an attribute with no prefix has none. */
export type XmlName = { readonly uri: string; readonly local: string };

/** What an edit does with an element: taken out whole, its content replaced by text, or some attributes changed. */
export type XmlEdit =
  | 'remove'
  | { readonly text: string }
  /** Each attribute's new value, `null` to take it out, `undefined` to leave it as it is. */
  | { readonly attribute: (name: XmlName) => string | null | undefined };

/** Asked once for each element that stays, its parent given; `undefined` leaves the element as it is. */
export type XmlEditOf = (element: XmlName, parent: XmlName | undefined) => XmlEdit | undefined;

const ATTRIBUTE = /\s+([^\s=/>]+)\s*=\s*(?:"[^"]*"|'[^']*')/g;

class DoctypeRefused extends Error {}

/**
 * The XML with its edits made; the same string when none was. `bindings` are the prefixes declared above kept XML.
 * `null` when it is no well-formed XML, or brings a DOCTYPE: nobody can say then what it holds.
 */
export function rewriteXml(text: string, editOf: XmlEditOf, bindings?: XmlBindings): string | null {
  const parser = new SaxesParser({
    xmlns: true,
    position: true,
    ...(bindings ? { fragment: true, additionalNamespaces: { ...bindings } } : {}),
  });
  const cuts: { from: number; to: number; put: string }[] = [];
  const open: XmlName[] = [];
  let tagStart = 0;
  // The element being replaced: what is inside it is not asked about.
  let within: { depth: number; from: number; edit: 'remove' | { readonly text: string } } | null =
    null;
  parser.on('doctype', () => {
    throw new DoctypeRefused();
  });
  parser.on('opentagstart', () => {
    // The parser has read past the name: the tag starts at the last `<` before here.
    tagStart = text.lastIndexOf('<', parser.position - 1);
  });
  parser.on('opentag', (tag) => {
    const parent = open.at(-1);
    open.push({ uri: tag.uri, local: tag.local });
    if (within) return;
    const edit = editOf({ uri: tag.uri, local: tag.local }, parent);
    if (!edit) return;
    if (edit === 'remove') within = { depth: open.length, from: tagStart, edit };
    else if ('text' in edit) within = { depth: open.length, from: parser.position, edit };
    else {
      const values = new Map<string, string | null>();
      for (const a of Object.values(tag.attributes as Record<string, SaxesAttributeNS>)) {
        const value = edit.attribute({ uri: a.uri, local: a.local });
        if (value !== undefined && value !== a.value) values.set(a.name, value);
      }
      if (values.size === 0) return;
      const put = text
        .slice(tagStart, parser.position)
        .replace(ATTRIBUTE, (written, name: string) => {
          const value = values.get(name);
          if (value === undefined) return written;
          return value === null ? '' : ` ${name}="${escapeXmlAttribute(value)}"`;
        });
      cuts.push({ from: tagStart, to: parser.position, put });
    }
  });
  parser.on('closetag', (tag) => {
    if (within?.depth === open.length) {
      const { from, edit } = within;
      if (edit === 'remove') cuts.push({ from, to: parser.position, put: '' });
      else if (!tag.isSelfClosing)
        cuts.push({
          from,
          to: text.lastIndexOf('</', parser.position - 1),
          put: escapeXmlText(edit.text),
        });
      within = null;
    }
    open.pop();
  });
  try {
    parser.write(text).close();
  } catch {
    return null;
  }
  if (cuts.length === 0) return text;
  let out = '';
  let at = 0;
  for (const { from, to, put } of cuts) {
    out += text.slice(at, from) + put;
    at = to;
  }
  return out + text.slice(at);
}
