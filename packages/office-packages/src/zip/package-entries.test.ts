// docs/specs/020-import-export/office-packages.md "Reading a package": what a package's markup holds is counted before
// anything parses it, since a few bytes of it can take a thousand times their size in memory.
import { describe, expect, it } from 'vitest';
import { PACKAGE_BUDGETS, SERVER_PACKAGE_BUDGETS } from '../limits';
import { elementsIn } from './elements';
import { readPackageEntries } from './package-entries';
import { writeZip } from './zip-writer-fixture';

const zip = (name: string, elements: number) =>
  writeZip([{ name, data: `<a>${'<b/>'.repeat(elements - 1)}</a>`, method: 'deflate' }]);

describe('the elements of a package', () => {
  it('are counted as they open, never as they close, nor in a comment or a declaration', () => {
    const text = '<?xml version="1.0"?><!-- 1 < 2 --><w:p><w:r/></w:p>';
    expect(elementsIn(new TextEncoder().encode(text))).toBe(2);
  });

  it.each(['word/document.xml', 'word/document.anything'])(
    'are held to a ceiling in %s',
    async (name) => {
      const most = { ...PACKAGE_BUDGETS, elements: 100 };
      expect((await readPackageEntries(zip(name, 100), most)).ok).toBe(true);
      expect(await readPackageEntries(zip(name, 101), most)).toMatchObject({
        ok: false,
        rejection: 'package_too_large',
        entry: name,
      });
    },
  );

  it('have no ceiling in a browser, and one on a server', async () => {
    const heavy = zip('content.xml', SERVER_PACKAGE_BUDGETS.elements + 1);
    expect((await readPackageEntries(heavy)).ok).toBe(true);
    expect((await readPackageEntries(heavy, SERVER_PACKAGE_BUDGETS)).ok).toBe(false);
  });
});
