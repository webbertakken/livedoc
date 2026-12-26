// docs/specs/020-import-export/office-packages.md: what a part names is read off its tags, whatever the prefix and quotes.
import { describe, expect, it } from 'vitest';
import { startTagsIn } from './start-tags';

const read = (xml: string) =>
  [...startTagsIn(xml)].map(
    (tag) => `${tag.element} ${tag.attributes.map((a) => `${a.name}=${a.value}`).join(' ')}`,
  );

describe('startTagsIn', () => {
  it('reads each tag’s attributes by their local names, in either quotes', () => {
    expect(read(`<c:chart r:id="rId5" x='a "b"'/><p>text</p><q z = "1"></q>`)).toEqual([
      'chart id=rId5 x=a "b"',
      'q z=1',
    ]);
  });

  it('resolves character references, and leaves one past Unicode as written', () => {
    expect(read('<a h="A &amp; B &lt;&gt;&quot;&apos; &#65;&#x42; &#x110000;"/>')).toEqual([
      'a h=A & B <>"\' AB &#x110000;',
    ]);
  });

  it('reads nothing from text, closing tags and declarations', () => {
    expect(read('<?xml version="1.0"?><!-- a="b" --><p>say id="rId5" aloud</p>')).toEqual([]);
  });

  it('keeps a “>” inside a value', () => {
    expect(read('<w:t v="a > b" w="c"/>')).toEqual(['t v=a > b w=c']);
  });
});
