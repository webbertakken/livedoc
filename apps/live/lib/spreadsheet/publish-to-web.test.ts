// docs/specs/029-sheets/files-and-print.md "Copies, sharing and publishing" (D704): what is published, and where.
import { describe, expect, it } from 'vitest';
import type { ShareLink } from '@livedoc/api-schema';
import { publishedAddress, publishedLinks } from './publish-to-web';

const link = (over: Partial<ShareLink>): ShareLink => ({
  code: 'c',
  documentId: 'd',
  role: 'view',
  createdAt: 1,
  expiry: 'never',
  expiresAt: null,
  tabId: null,
  ...over,
});

describe('publishedLinks', () => {
  it('is every active view link to All tabs, oldest first', () => {
    const links = [
      link({ code: 'late', createdAt: 5 }),
      link({ code: 'edit', role: 'edit' }),
      link({ code: 'part', role: 'participate' }),
      link({ code: 'tab', tabId: 't1' }),
      link({ code: 'gone', expiry: 'week', expiresAt: 99 }),
      link({ code: 'soon', expiry: 'week', expiresAt: 101, createdAt: 2 }),
      link({ code: 'first', createdAt: 1 }),
    ];
    expect(publishedLinks(links, 100).map((l) => l.code)).toEqual(['first', 'soon', 'late']);
  });

  it('is none for a workbook never published', () => {
    expect(publishedLinks([], 1)).toEqual([]);
  });
});

describe('publishedAddress', () => {
  it('is the share view for the Link, the embed for the Embed', () => {
    expect(publishedAddress('https://docs.nu', 'abc', null, 'link')).toBe(
      'https://docs.nu/document/shared?s=abc',
    );
    expect(publishedAddress('https://docs.nu', 'abc', null, 'embed')).toContain(
      'src="https://docs.nu/embed?s=abc"',
    );
  });

  it('opens on the sheet chosen', () => {
    expect(publishedAddress('https://docs.nu', 'abc', 't2', 'link')).toBe(
      'https://docs.nu/document/shared?s=abc#t=t2',
    );
    expect(publishedAddress('https://docs.nu', 'abc', 't2', 'embed')).toContain(
      'src="https://docs.nu/embed?s=abc#t=t2"',
    );
  });
});
