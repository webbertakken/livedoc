// @vitest-environment jsdom
// docs/specs/029-sheets/imports.md "What the web is asked": a link a formula worked out where another document is
// read shows its whole address before it opens; any other opens at once.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openHyperlink } from './open-hyperlink';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const HREF = 'https://example.com/?d=Secret%20one';
const open = vi.spyOn(window, 'open');

beforeEach(() => open.mockReturnValue(null));
afterEach(() => open.mockReset());

describe('openHyperlink', () => {
  it('opens a plain link at once, in a new tab with no opener, asking nothing', () => {
    const confirm = vi.fn();
    void openHyperlink({ k: 'web', href: HREF }, confirm);
    expect(open).toHaveBeenCalledWith(HREF, '_blank', 'noopener,noreferrer');
    expect(confirm).not.toHaveBeenCalled();
  });

  it.each([
    [true, 1],
    [false, 0],
  ])('shows a worked-out link’s whole address first (agreed: %s)', async (agreed, opened) => {
    const confirm = vi.fn(async () => agreed);
    await openHyperlink({ k: 'web', href: HREF, workedOut: true }, confirm);
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining(HREF) as string }),
    );
    expect(open).toHaveBeenCalledTimes(opened);
  });
});
