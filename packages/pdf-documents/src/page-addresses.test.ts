// docs/specs/035-pdf-documents/objects.md "Links": Create links from addresses, what reads as an address and which
// are linked already.
import { describe, expect, it } from 'vitest';
import { PDF_LINK_MAX_CHARS } from './limits';
import { PageAddresses } from './page-addresses';
import { pageOf } from './testing/page-texts';

const written = (text: string) =>
  PageAddresses.find(pageOf([{ text, x: 72, y: 700 }])).map((found) => found.written);

describe('the addresses on a page', () => {
  it('reads http, https and www addresses and email addresses, each as a reader opens it', () => {
    const page = pageOf([
      { text: 'See https://example.com/a?b=1 or http://example.org,', x: 72, y: 700 },
      { text: 'www.livedoc.example and ada@example.co.uk.', x: 72, y: 680 },
    ]);
    expect(PageAddresses.find(page).map(({ written, address }) => [written, address])).toEqual([
      ['https://example.com/a?b=1', 'https://example.com/a?b=1'],
      ['http://example.org', 'http://example.org/'],
      ['www.livedoc.example', 'https://www.livedoc.example/'],
      ['ada@example.co.uk', 'mailto:ada@example.co.uk'],
    ]);
  });

  it('leaves out the punctuation ending it and a closing bracket it does not open', () => {
    expect(written('(see https://example.com/x).')).toEqual(['https://example.com/x']);
    expect(written('https://en.example.org/wiki/A_(b)!')).toEqual([
      'https://en.example.org/wiki/A_(b)',
    ]);
    expect(written('"www.example.com";')).toEqual(['www.example.com']);
    // An email address inside a web address is the web address's.
    expect(written('https://ada@example.com/x')).toEqual(['https://ada@example.com/x']);
  });

  it('reads none that names no domain, a reader would not open, or runs past the longest link', () => {
    expect(written('https:// www. http://localhost ftp://example.com javascript:alert(1)')).toEqual(
      [],
    );
    expect(written('nobody@ ada@example')).toEqual([]);
    expect(written(`https://example.com/${'a'.repeat(PDF_LINK_MAX_CHARS)}`)).toEqual([]);
    // The reader's mark of a word broken at a line's end ends it.
    expect(written('www.exam\u0002ple.com')).toEqual([]);
    expect(written('https://example.com/a\u0002b')).toEqual(['https://example.com/a']);
    // Inside a word it is no address.
    expect(written('xhttps://example.com')).toEqual([]);
  });

  it('finds an address broken across lines as far as its line’s end, its span and its lines', () => {
    const page = pageOf([
      { text: 'Go to https://example.com/very', x: 72, y: 700 },
      { text: '/long/path now', x: 72, y: 680 },
    ]);
    const [found] = PageAddresses.find(page);
    expect(found!.written).toBe('https://example.com/very');
    expect(page.text.slice(...found!.span)).toBe('https://example.com/very');
    // One quad, on the first line: 24 characters, 6 points each, from x 108.
    expect(found!.quads).toEqual([[108, 708, 252, 708, 108, 700, 252, 700]]);
  });

  it('leaves out an address whose middle lies inside a link', () => {
    const page = pageOf([{ text: 'a https://one.example b https://two.example', x: 72, y: 700 }]);
    const found = PageAddresses.find(page);
    // The first's middle is at x 141; the second's at x 273.
    expect(
      PageAddresses.unlinked(found, [[100, 690, 170, 720]]).map((each) => each.written),
    ).toEqual(['https://two.example']);
    expect(PageAddresses.unlinked(found, [])).toHaveLength(2);
  });
});
