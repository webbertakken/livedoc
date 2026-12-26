// What an OpenDocument file's kept entries are, once some of what named them is gone (docs/specs/034-text-documents/
// standard-mapping.md "Kept content"): every entry a link of the standing XML reaches, an object's whole folder with
// the picture that stands in for it, and what the entries reached link to in turn. What nothing in the file named when
// it was opened is the file's own, and stays.
import { looksLikeXml, resolvePartName, startTagsIn } from '@livedoc/office-packages';
import type { OdfSource } from '../model/text-document';
import type { Anchors } from './anchors';

/** The entries a document's writing is in. */
export const ODF_ANCHOR_PARTS = { body: 'content.xml', notes: 'content.xml' } as const;

/** The package's own entries: its fonts, toolbars and saved versions, which are no part of the writing. */
const PACKAGE_ENTRIES =
  /^(?:Configurations2\/|Fonts\/|Versions\/|META-INF\/|VersionList\.xml$|manifest\.rdf$|layout-cache$)/;
const REPLACEMENTS = 'ObjectReplacements/';

/** The entries the texts link to, resolved from where each stands. */
function linkedFrom(entry: string, xml: string): string[] {
  const linked: string[] = [];
  for (const { attributes } of startTagsIn(xml))
    for (const { name, value } of attributes) {
      const target = name === 'href' ? resolvePartName(entry, value) : undefined;
      if (target !== undefined) linked.push(target);
    }
  return linked;
}

/** The names of the entries that the anchors, the source's own XML and `own` reach. */
function reachedEntries(
  source: OdfSource,
  anchors: Anchors,
  own: readonly string[],
): ReadonlySet<string> {
  const reached = new Set<string>();
  const seen = new Set<string>();
  const kept = [
    ...source.fontFaces,
    ...source.styles,
    ...source.automaticStyles.map(({ xml }) => xml),
    ...source.pageStyles.map(({ xml }) => xml),
    ...source.masterStyles,
  ].map(({ xml }) => xml);
  const queue = [...[...anchors.texts.values()].flat(), ...kept].flatMap((xml) =>
    linkedFrom(ODF_ANCHOR_PARTS.body, xml),
  );
  queue.push(...own);
  for (let target = queue.pop(); target !== undefined; target = queue.pop()) {
    if (seen.has(target)) continue;
    seen.add(target);
    if (!target.startsWith(REPLACEMENTS)) queue.push(`${REPLACEMENTS}${target}`);
    for (const { name, data } of source.entries) {
      if (reached.has(name) || (name !== target && !name.startsWith(`${target}/`))) continue;
      reached.add(name);
      if (looksLikeXml(data)) queue.push(...linkedFrom(name, new TextDecoder().decode(data)));
    }
  }
  return reached;
}

/** An OpenDocument file's source with the entries the anchors still reach, and what is the file's own. */
export function standingOdf(source: OdfSource, anchors: Anchors): OdfSource {
  const own =
    source.own?.parts ??
    source.entries.flatMap(({ name }) => (PACKAGE_ENTRIES.test(name) ? [name] : []));
  const reached = reachedEntries(source, anchors, own);
  return { ...source, entries: source.entries.filter(({ name }) => reached.has(name)) };
}

/** The source with what nothing in the file names, its anchors the XML as the file has it. */
export function withOwnOdf(source: OdfSource, anchors: Anchors): OdfSource {
  const reached = reachedEntries(source, anchors, []);
  return {
    ...source,
    own: {
      parts: source.entries.flatMap(({ name }) =>
        reached.has(name) && !PACKAGE_ENTRIES.test(name) ? [] : [name],
      ),
    },
  };
}
