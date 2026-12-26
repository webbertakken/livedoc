// The parts of a file a text document keeps and does not draw (docs/specs/034-text-documents/standard-mapping.md "Kept
// content"): an OpenDocument package's entries, an OOXML package's parts with the relationships that name them.
import { resolvePartName } from '@livedoc/office-packages';
import type { FilesOwn, KeptEntry, OdfSource, OoxmlSource } from './text-document';

type Source = OdfSource | OoxmlSource;

/** What is the file's own, of what is left: an entry is named by its part and its id, which for a person is a name. */
function ownLeft(own: FilesOwn, out: ReadonlySet<string>, left: OoxmlSource['relationships']) {
  const named = new Set([...left].flatMap(([from, held]) => held.map(({ id }) => `${from}#${id}`)));
  const gone = [...out].map((part) => `${part}#`);
  return {
    parts: own.parts.filter((part) => !out.has(part)),
    relationships: own.relationships.filter((name) => named.has(name)),
    entries: own.entries.filter((name) => !gone.some((part) => name.startsWith(part))),
  };
}

export const SourceParts = {
  of: (source: Source | undefined): readonly KeptEntry[] =>
    source?.format === 'odf' ? source.entries : (source?.parts ?? []),

  bytes: (source: Source | undefined): number =>
    SourceParts.of(source).reduce((sum, part) => sum + part.data.byteLength, 0),

  /** The source with each part as `change` hands it on; one it answers null for is left out with what names it. */
  map: (source: Source, change: (part: KeptEntry) => KeptEntry | null): Source => {
    const out = new Set<string>();
    const parts = SourceParts.of(source).flatMap((part) => {
      const kept = change(part);
      if (kept === null) out.add(part.name);
      return kept ?? [];
    });
    if (source.format === 'odf') {
      const own = source.own && { parts: source.own.parts.filter((name) => !out.has(name)) };
      return { ...source, entries: parts, ...(own ? { own } : {}) };
    }
    const relationships = new Map(
      [...source.relationships]
        .filter(([from]) => !out.has(from))
        .map(([from, held]) => [
          from,
          held.filter((r) => r.external || !out.has(resolvePartName(from, r.target) ?? '')),
        ]),
    );
    const own = source.own && ownLeft(source.own, out, relationships);
    return { ...source, parts, relationships, ...(own ? { own } : {}) };
  },
} as const;
