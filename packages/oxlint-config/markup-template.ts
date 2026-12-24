// Untagged markup guard (docs/specs/003-system-architecture/linting.md, `livedoc/no-untagged-markup`): a value put
// in a quoted attribute goes through the `markup` tag of @livedoc/icons, which keeps it inside the quotes whatever
// type it holds. The tag reads one template at a time, so an attribute's value also closes in the template, or the
// string, that opens it.

/** Stands for a template's value in its joined text. */
const VALUE = '\0';

// An element, or a run of attributes. A selector (`[data-id="…"]`), a
// header (`attachment; filename="…"`) and a query are neither.
const IS_MARKUP = /<[a-z/!?\0]|^\0*\s*[\w:-]+=["']/i;
// eslint-disable-next-line eslint/no-control-regex -- the value's stand-in is a control character no source text holds.
const VALUE_IN_ATTRIBUTE = /=(?:"[^"<>]*\0|'[^'<>]*\0)/;
const OPEN_ATTRIBUTE = /[\w:-]=(?:"[^"<>]*|'[^'<>]*)$/;

/** Whether a template's text, given piece by piece, puts a value in an attribute. */
export function writesAttribute(pieces: readonly string[]): boolean {
  const text = pieces.join(VALUE);
  return IS_MARKUP.test(text) && VALUE_IN_ATTRIBUTE.test(text);
}

/** Whether markup text ends inside an attribute's value, so that whatever is appended lands between its quotes. */
export function leavesAttributeOpen(pieces: readonly string[]): boolean {
  const text = pieces.join(VALUE);
  return IS_MARKUP.test(text) && OPEN_ATTRIBUTE.test(text);
}

export const UNTAGGED_MARKUP_MESSAGES = {
  untagged:
    'Write markup with the `markup` tag of @livedoc/icons (markup`<line x1="${x}"/>`): it keeps a value inside its attribute whatever it holds.',
  open: 'Close an attribute in the template that opens it, so the `markup` tag sees the whole value.',
};

// Files whose markup is no page's: tests, their fixtures and scripts, and the writers of an office file's or a PDF's
// XML parts, which escape through @livedoc/office-packages. Globs resolve from each workspace's own oxlint config;
// @livedoc/office-packages turns the rule off in its own.
export const UNTAGGED_MARKUP_EXEMPT = [
  '**/*.test.ts',
  '**/*.test.tsx',
  '**/*.spec.ts',
  '**/e2e/**',
  '**/testing/**',
  '**/corpus/**',
  '**/__fixtures__/**',
  '**/test-support.ts',
  '**/scripts/**',
  '**/src/odf/**',
  '**/src/ooxml/**',
  '**/src/files/**',
  '**/comments-xfdf-write.ts',
  '**/field-data.ts',
  '**/xmp-metadata.ts',
];
