// @vitest-environment jsdom
// docs/specs/019-marketing/marketing-site.md "Past notices": each notice is dated, links the contact form, and the
// lost-edits notice names the save status exactly as the editor's title row shows it.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CONTACT_FORM_URL } from '@livedoc/ui';
import { PAST_NOTICES } from './past-notices';

// The editor's save-status words (apps/live office-save-status.ts), apostrophes as typeset.
const SAVE_STATUS_WORDS = [
  ...readFileSync(
    resolve(__dirname, '../../live/components/office/office-save-status.ts'),
    'utf8',
  ).matchAll(/words: (['"])(.+?)\1/g),
].map((m) => m[2]!.replace(/'/g, '’').replace('...', '…'));

describe('PAST_NOTICES', () => {
  it('dates each notice and gives each a unique anchor', () => {
    expect(new Set(PAST_NOTICES.map((n) => n.id)).size).toBe(PAST_NOTICES.length);
    for (const n of PAST_NOTICES) expect(n.resolved.iso).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('names the save status as the editor shows it, and links the contact form', () => {
    const notice = PAST_NOTICES.find((n) => n.id === 'spreadsheet-edits-before-leaving')!;
    const { container } = render(<p>{notice.body}</p>);
    const text = container.textContent ?? '';
    // The notice names what a spreadsheet saved to LiveDoc showed on its day: not This Browser's, nor the pause.
    const others = ['Saved in This Browser', 'Saving is paused'];
    const shown = SAVE_STATUS_WORDS.filter((w) => !others.includes(w));
    expect(shown).toHaveLength(4);
    for (const words of shown) expect(text).toContain(`“${words}”`);
    expect(container.querySelector('a')?.getAttribute('href')).toBe(CONTACT_FORM_URL);
  });
});
