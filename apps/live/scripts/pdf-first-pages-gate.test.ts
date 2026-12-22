// docs/specs/035-pdf-documents/performance.md "Budgets": the first pages' code, and the workspace's beyond it, weighed
// in a built export: the chunk list each part's loader asks for, less what is there already.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PDF_PARTS, weighPdfParts } from './pdf-first-pages-gate.mjs';

let out = '';
afterEach(() => rmSync(out, { recursive: true, force: true }));

const listOf = (...files: string[]) => JSON.stringify(files.map((file) => `static/chunks/${file}`));

function exported(chunks: Record<string, string>) {
  out = mkdtempSync(join(tmpdir(), 'pdf-gate-'));
  mkdirSync(join(out, '_next/static/chunks'), { recursive: true });
  mkdirSync(join(out, 'document'));
  writeFileSync(
    join(out, 'document/placeholder.html'),
    '<script src="/live/_next/static/chunks/page.js" async></script>',
  );
  for (const [file, source] of Object.entries(chunks))
    writeFileSync(join(out, '_next/static/chunks', file), source);
  return out;
}

const PARTS = {
  'page.js': `load(${listOf('first.js', 'shared.js', 'page.js', 'look.css')})`,
  'first.js': `"data-pdf-first-pages"; load(${listOf('work.js', 'shared.js', 'more.js')})`,
  'shared.js': 'shared',
  'work.js': '"data-pdf-snapshot-said"',
  'more.js': 'more',
};

describe('what a PDF tab loads', () => {
  it('counts the first pages’ chunks beyond the page’s own scripts, and the workspace’s beyond both', () => {
    const [first, workspace] = weighPdfParts(exported(PARTS));

    expect(first).toMatchObject({ name: 'first pages', chunks: ['first.js', 'shared.js'] });
    expect(workspace).toMatchObject({ name: 'workspace', chunks: ['work.js', 'more.js'] });
    expect(first!.bytes).toBeGreaterThan(0);
  });

  it('takes the heaviest list where several places load a part', () => {
    const heavy = 'x'.repeat(50);
    const chunks = {
      ...PARTS,
      'other.js': `load(${listOf('first.js', 'shared.js', 'heavy.js')})`,
      'heavy.js': heavy,
    };

    expect(weighPdfParts(exported(chunks))[0]!.chunks).toEqual([
      'first.js',
      'shared.js',
      'heavy.js',
    ]);
  });

  it('weighs a part no list names by its own chunk', () => {
    const { 'page.js': _page, ...rest } = PARTS;

    expect(weighPdfParts(exported(rest))[0]!.chunks).toEqual(['first.js']);
  });

  it('refuses an export where a part’s mark is gone, rather than pass it unweighed', () => {
    expect(() => weighPdfParts(exported({ 'page.js': '' }))).toThrow('no chunk draws');
  });

  it('holds the first pages to 48 KiB', () => {
    expect(PDF_PARTS[0]).toMatchObject({ name: 'first pages', kib: 48 });
  });
});
