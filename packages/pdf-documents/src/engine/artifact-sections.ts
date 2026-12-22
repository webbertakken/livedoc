// The artifacts another program marked in a page's content (docs/specs/035-pdf-documents/document-tools.md "Another
// program's headers and footers"): each marked-content section `/Artifact` whose properties name a `/Type` and a
// `/Subtype`, LiveDoc's own (`/LiveDocSet`) left out, in the order the content opens them, and whether anything is
// drawn inside. Pure: a content stream's decoded bytes in, its sections out; properties named rather than written in
// place are looked up by the caller. Strings, inline pictures and comments are stepped over, never read as operators.
import { PDF_ARTIFACT_PROPERTIES_MAX_DEPTH, PDF_ARTIFACT_SECTIONS_MAX } from '../limits';
import { ContentScanner } from './content-scanner';
import { HEADER_ARTIFACT, HEADER_SET_KEY } from './header-artifacts';

/** A value of a section's properties, as far as a section is judged by them. */
export type ArtifactValue =
  | { readonly kind: 'name'; readonly name: string }
  | { readonly kind: 'dict'; readonly entries: ReadonlyMap<string, ArtifactValue> }
  | { readonly kind: 'other' };

/** One section another program marked as an artifact: its type and subtype, and whether it draws anything. */
export type ArtifactSection = {
  readonly type: string;
  readonly subtype: string;
  readonly paints: boolean;
};

/** What an artifact section is, as a header and footer set or a watermark is told from the rest. */
export type ArtifactKind = 'header' | 'watermark' | 'background' | 'other';

/** The properties a page's `/Properties` names, by name; null where it names none. */
export type ArtifactProperties = (name: string) => ReadonlyMap<string, ArtifactValue> | null;

// The operators that draw: text shown, paths painted, shadings, pictures and forms; an inline picture ends at `EI`.
const PAINTS = new Set([
  'Tj',
  'TJ',
  "'",
  '"',
  'S',
  's',
  'f',
  'F',
  'f*',
  'B',
  'B*',
  'b',
  'b*',
  'sh',
  'Do',
  'EI',
]);
const OTHER: ArtifactValue = { kind: 'other' };

/** A dictionary or array read from its opening bracket; other where it nests past the limit or never closes. */
function readNested(
  scanner: ContentScanner,
  bracket: 'dict' | 'array',
  depth: number,
): ArtifactValue {
  const items: ArtifactValue[] = [];
  for (let token = scanner.next(); token; token = scanner.next()) {
    if (token.kind === 'close') {
      if (token.bracket !== bracket || bracket === 'array') return OTHER;
      const entries = new Map<string, ArtifactValue>();
      for (let at = 0; at + 1 < items.length; at += 2) {
        const key = items[at]!;
        if (key.kind === 'name') entries.set(key.name, items[at + 1]!);
      }
      return { kind: 'dict', entries };
    }
    if (token.kind === 'open') {
      if (depth >= PDF_ARTIFACT_PROPERTIES_MAX_DEPTH) return OTHER;
      items.push(readNested(scanner, token.bracket, depth + 1));
    } else if (token.kind === 'value') items.push(token.value);
    else return OTHER;
  }
  return OTHER;
}

/** The section a `BDC`'s properties make, where it is an artifact another program marked with a type and subtype. */
function sectionOf(
  tag: ArtifactValue | undefined,
  properties: ArtifactValue | undefined,
  named: ArtifactProperties,
): Omit<ArtifactSection, 'paints'> | null {
  if (tag?.kind !== 'name' || tag.name !== HEADER_ARTIFACT || !properties) return null;
  const entries =
    properties.kind === 'dict'
      ? properties.entries
      : properties.kind === 'name'
        ? named(properties.name)
        : null;
  if (!entries || entries.has(HEADER_SET_KEY)) return null;
  const type = entries.get('Type');
  const subtype = entries.get('Subtype');
  if (type?.kind !== 'name' || subtype?.kind !== 'name') return null;
  return { type: type.name, subtype: subtype.name };
}

/**
 * Each artifact section another program marked with a type and subtype in a content stream, in the order opened, and
 * whether anything is drawn inside it; at most `PDF_ARTIFACT_SECTIONS_MAX`.
 */
export function artifactSectionsOf(
  content: Uint8Array,
  named: ArtifactProperties,
): ArtifactSection[] {
  const scanner = new ContentScanner(content);
  const sections: { type: string; subtype: string; paints: boolean }[] = [];
  // Every marked-content section open, an artifact's by its place in `sections`, any other's as null.
  const open: (number | null)[] = [];
  let operands: ArtifactValue[] = [];
  for (let token = scanner.next(); token; token = scanner.next()) {
    if (token.kind === 'value') {
      operands.push(token.value);
      continue;
    }
    if (token.kind === 'open') {
      operands.push(readNested(scanner, token.bracket, 1));
      continue;
    }
    if (token.kind === 'close') continue;
    const { word } = token;
    if (word === 'ID') scanner.inlineData();
    if (word === 'BMC') open.push(null);
    else if (word === 'BDC') {
      const section = sectionOf(operands.at(-2), operands.at(-1), named);
      if (section && sections.length < PDF_ARTIFACT_SECTIONS_MAX) {
        open.push(sections.length);
        sections.push({ ...section, paints: false });
      } else open.push(null);
    } else if (word === 'EMC') open.pop();
    else if (PAINTS.has(word)) for (const at of open) if (at !== null) sections[at]!.paints = true;
    operands = [];
  }
  return sections;
}

/** What a section is: a header or footer, a watermark, or any other artifact. */
export const artifactKindOf = ({ type, subtype }: Omit<ArtifactSection, 'paints'>): ArtifactKind =>
  type !== 'Pagination'
    ? 'other'
    : subtype === 'Header' || subtype === 'Footer'
      ? 'header'
      : subtype === 'Watermark'
        ? 'watermark'
        : subtype === 'Background'
          ? 'background'
          : 'other';
