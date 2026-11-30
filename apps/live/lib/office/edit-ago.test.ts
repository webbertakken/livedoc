// editing-surface.md "The title row" (Last edit); settings.md "Activity Dashboard": how long ago, in words.
import { describe, expect, it } from 'vitest';
import { lastEditAgo } from './edit-ago';

const now = Date.UTC(2026, 10, 27, 12);

describe('lastEditAgo', () => {
  it('says just now, then minutes, hours and days ago', () => {
    expect(lastEditAgo(now - 30_000, now)).toBe('just now');
    expect(lastEditAgo(now + 5_000, now)).toBe('just now');
    expect(lastEditAgo(now - 60_000, now)).toBe('1 minute ago');
    expect(lastEditAgo(now - 5 * 60_000, now)).toBe('5 minutes ago');
    expect(lastEditAgo(now - 3 * 3_600_000, now)).toBe('3 hours ago');
    expect(lastEditAgo(now - 2 * 86_400_000, now)).toBe('2 days ago');
  });
});
