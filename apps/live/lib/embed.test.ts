import { describe, expect, it } from 'vitest';
import { buildEmbedSnippet, embedUrlFor } from './embed';

describe('embedUrlFor', () => {
  it('builds the query-form embed URL on the given origin', () => {
    expect(embedUrlFor('https://docs.nu', 'abc123')).toBe('https://docs.nu/embed?s=abc123');
  });

  it('works for self-hosted origins (docs/specs/013-workspace/embeds.md self-hosting)', () => {
    expect(embedUrlFor('https://diagrams.internal.example', 'abc123')).toBe(
      'https://diagrams.internal.example/embed?s=abc123',
    );
  });

  it('URL-encodes the share code', () => {
    expect(embedUrlFor('https://docs.nu', 'a/b?c')).toBe('https://docs.nu/embed?s=a%2Fb%3Fc');
  });
});

describe('buildEmbedSnippet', () => {
  it('emits an iframe pointing at the embed URL with the default size', () => {
    const snippet = buildEmbedSnippet('https://docs.nu', 'abc123');
    expect(snippet).toContain('src="https://docs.nu/embed?s=abc123"');
    expect(snippet).toContain('width="800"');
    expect(snippet).toContain('height="500"');
    expect(snippet).toContain('allowfullscreen');
    expect(snippet.startsWith('<iframe ')).toBe(true);
    expect(snippet.endsWith('</iframe>')).toBe(true);
  });
});

// docs/specs/029-sheets/files-and-print.md "Copies, sharing and publishing" (D704): Opens on a sheet.
describe('opening on a tab', () => {
  it('pins the tab the embed opens on with #t=', () => {
    expect(embedUrlFor('https://docs.nu', 'abc', 'tab 2')).toBe(
      'https://docs.nu/embed?s=abc#t=tab%202',
    );
    expect(buildEmbedSnippet('https://docs.nu', 'abc', 't2')).toContain(
      'src="https://docs.nu/embed?s=abc#t=t2"',
    );
  });
});
