// redaction-and-protection.md "What each row reads and removes": a page that would no longer look as it did is not
// written, and a file that still holds what was ticked is not handed over.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { HIDDEN_LEFT, HiddenInformation, type HiddenRemoval } from '../hidden-information';
import { readerWasm } from '../testing/fixtures';
import { allSaid, HIDDEN_WAYS, HIDDEN_WORD } from '../testing/hidden-ways';
import { startReader, type Pdfium } from './reader';
import { removeHidden } from './remove-hidden';
import { areAlike } from './shown-by-drawing';

vi.mock('./shown-by-drawing', async (original) => ({
  ...(await original<typeof import('./shown-by-drawing')>()),
  areAlike: vi.fn(() => true),
}));

const REMOVAL: HiddenRemoval = {
  kinds: new Set(['hiddenText']),
  marks: 'remove',
  keepTitle: true,
};
const PART = HIDDEN_WAYS['words of a line under a filled shape'][1];

let pdfium: Pdfium;

beforeAll(async () => {
  pdfium = await startReader(readerWasm());
});

beforeEach(() => {
  vi.mocked(areAlike).mockReset().mockReturnValue(true);
});

describe('a page that looks otherwise without what is hidden', () => {
  it('is not written', async () => {
    vi.mocked(areAlike).mockReturnValue(false);

    expect(await removeHidden(pdfium, HIDDEN_WAYS['invisible text'][1], REMOVAL, null)).toBeNull();
  });

  it('is written without its hidden texts where it is their letters that make it so', async () => {
    vi.mocked(areAlike).mockReturnValueOnce(false);

    const written = await removeHidden(pdfium, HIDDEN_WAYS['invisible text'][1], REMOVAL, null);

    expect(allSaid(HiddenInformation.file(written)!.bytes)).not.toContain(HIDDEN_WORD);
  });

  it('is never said to be rid of letters it still holds', async () => {
    vi.mocked(areAlike).mockReturnValue(false);
    const log = vi.fn();

    expect(await removeHidden(pdfium, PART, REMOVAL, null, { log })).toBe(HIDDEN_LEFT);
    expect(log).toHaveBeenCalledWith('[pdf] hidden-left kinds=hiddenText');
  });
});
