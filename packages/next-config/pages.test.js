import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { pagesOf } from './index.js';

const APPS = join(import.meta.dirname, '..', '..', 'apps');

function appWith(...files) {
  const root = mkdtempSync(join(tmpdir(), 'pages-'));
  for (const file of files) {
    mkdirSync(join(root, file, '..'), { recursive: true });
    writeFileSync(join(root, file), '');
  }
  return root;
}

describe('pagesOf', () => {
  it('names each folder with a page, under the path the app is served at', () => {
    const app = appWith('page.tsx', 'canvas/page.mdx', 'canvas/layout.tsx', 'canvas/zoom/page.mdx');

    expect(pagesOf(app, '/help')).toEqual(['/help', '/help/canvas', '/help/canvas/zoom']);
    expect(pagesOf(app)).toEqual(['/', '/canvas', '/canvas/zoom']);
  });

  it('keeps a blank as a blank, and leaves out what is not in the address', () => {
    const app = appWith('document/[id]/page.tsx', '(inside)/new/page.tsx', '_parts/page.tsx');

    expect(pagesOf(app)).toEqual(['/document/[id]', '/new']);
  });

  it('gives none for a folder that is not there', () => {
    expect(pagesOf('/nowhere/app')).toEqual([]);
  });
});

// docs/specs/017-telemetry/reflex.md "The words": an address of a document or a form is a secret, so every page whose
// address holds one is a blank there.
describe("the apps' own pages", () => {
  it.each([
    ['live', '', ['/document/[id]', '/form/[code]', '/explorer/home', '/new']],
    ['marketing', '', ['/about', '/about/alternatives/[slug]']],
    ['help', '/help', ['/help', '/help/policies/privacy-policy']],
    ['telemetry', '/telemetry', ['/telemetry']],
  ])('%s has its pages', (app, basePath, some) => {
    expect(pagesOf(join(APPS, app, 'app'), basePath)).toEqual(expect.arrayContaining(some));
  });
});
