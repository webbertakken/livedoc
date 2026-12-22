// The entries of an annotation both the writer and the reader name (docs/specs/035-pdf-documents/marks.md "In the
// file"). Apart from the writer (annotate.ts), so reading a page's marks loads none of it.

/** The standard's Locked flag (`F` bit 8): the annotation is not moved, changed or deleted. */
export const LOCKED = 128;
/** The `DS` property a combed Text's comb rides, in points (fields.md "Comb spacing"). */
export const COMB_STYLE = '-livedoc-comb';
/** LiveDoc's private entry on a Pinned file's `FileAttachment`: the key of the bytes it embeds (marks.md "In the
 *  file"), so it is read back as LiveDoc's only where the bytes are those. */
export const PINNED_FILE_KEY = 'LDk';
/** LiveDoc's private entry on an Area highlight's `Square` (marks.md "In the file"): any other is a Rectangle. */
export const AREA_HIGHLIGHT_KEY = 'LDh';
/** LiveDoc's own entry on a `Redact`: its overlay's family where it is not Helvetica, which `DA` cannot name. */
export const OVERLAY_FONT_KEY = 'LDo';
