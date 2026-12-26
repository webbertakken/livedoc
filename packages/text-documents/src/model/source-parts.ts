// The parts of a file a text document keeps and does not draw (docs/specs/034-text-documents/standard-mapping.md "Kept
// content"): an OpenDocument package's entries, an OOXML package's parts with the relationships that name them.
import { resolvePartName } from '@livedoc/office-packages';
import type { KeptEntry, OdfSource, OoxmlSource } from './text-document';

type Source = OdfSource | OoxmlSource;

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
    if (source.format === 'odf') return { ...source, entries: parts };
    const relationships = new Map(
      [...source.relationships]
        .filter(([from]) => !out.has(from))
        .map(([from, held]) => [
          from,
          held.filter((r) => r.external || !out.has(resolvePartName(from, r.target) ?? '')),
        ]),
    );
    return { ...source, parts, relationships };
  },
} as const;
