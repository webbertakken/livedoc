import { fuzzMarkup } from '@livedoc/icons/markup-fuzz';
import { describe, expect, it } from 'vitest';
import type { TextDocument } from '../model/text-document';
import { textDocumentPageSvg } from '../art/page-svg';
import { CONSTRUCTS } from '../testing/constructs';
import { epubFiles } from './epub';
import { webPageHtml } from './web-page';

// Every field of a text document is written escaped, in the Web Page, the EPUB and its page's picture
// (docs/specs/006-document/document-structure.md "Markup is written escaped").
const WHEN = new Date('2026-11-28T10:20:30.456Z');
const decoder = new TextDecoder();

const WRITERS: Record<string, (document: TextDocument) => string> = {
  'web page': (document) => webPageHtml(document).html,
  epub: (document) =>
    epubFiles(document, { when: WHEN, identifier: 'urn:uuid:1234' })
      .map((file) => decoder.decode(file.data))
      .join('\n'),
  picture: (document) => textDocumentPageSvg(document) ?? '',
};

describe.each(Object.entries(WRITERS))('the %s of a text document', (_name, write) => {
  it.each(Object.keys(CONSTRUCTS))('writes no field of %s as it is', (construct) => {
    const { raw, renders } = fuzzMarkup(CONSTRUCTS[construct]!('odf'), write);

    expect(raw).toEqual([]);
    expect(renders).toBeGreaterThan(10);
  });
});
