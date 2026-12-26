// What a file brought around the document, as far as the document still names it (docs/specs/034-text-documents/
// standard-mapping.md "Kept content"): the one reading of it, for every file written and every copy handed on.
import type { TextDocument } from '../model/text-document';
import { anchorsOf } from './anchors';
import { ODF_ANCHOR_PARTS, standingOdf } from './standing-odf';
import { ooxmlAnchorParts, standingOoxml } from './standing-ooxml';

/** The document with the parts of its file that something in it still names, and those that are the file's own. */
export function withStandingSource(document: TextDocument): TextDocument {
  const { source } = document;
  if (!source) return document;
  return {
    ...document,
    source:
      source.format === 'odf'
        ? standingOdf(source, anchorsOf(document, ODF_ANCHOR_PARTS))
        : standingOoxml(source, anchorsOf(document, ooxmlAnchorParts(source))),
  };
}
