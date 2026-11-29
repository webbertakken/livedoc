import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkFocusRings, formatFocusRingViolations, unstyledRings } from './focus-ring-guard';

function scan(source: string, name = 'Control.tsx') {
  const root = mkdtempSync(join(tmpdir(), 'focus-ring-guard-'));
  mkdirSync(join(root, 'components'), { recursive: true });
  writeFileSync(join(root, 'components', name), source);
  return checkFocusRings({ root });
}

describe('focus-ring guard', () => {
  it('names each variant whose ring outline-none hides', () => {
    expect(
      unstyledRings('outline-none focus-visible:outline-2 focus-visible:outline-sky-500'),
    ).toEqual(['focus-visible:']);
    expect(unstyledRings('outline-none group-focus:outline focus-visible:outline-1')).toEqual([
      'group-focus:',
      'focus-visible:',
    ]);
  });

  it('accepts a ring with its style, a ring with no outline-none, and outline-none alone', () => {
    expect(
      unstyledRings('outline-none focus-visible:outline-2 focus-visible:outline-solid'),
    ).toEqual([]);
    expect(
      unstyledRings('outline-none focus-visible:outline-dashed focus-visible:outline-1'),
    ).toEqual([]);
    expect(unstyledRings('focus-visible:outline-2 focus-visible:outline-sky-500')).toEqual([]);
    expect(unstyledRings('outline-none focus:ring-2')).toEqual([]);
  });

  it('flags a class constant, a className attribute and a list built in parts', () => {
    const v = scan(`const NAME = 'px-2 outline-none focus-visible:outline-2';
export const A = ({ on }: { on: boolean }) => (
  <>
    <a className={NAME} />
    <b className="outline-none focus-visible:outline-2 focus-visible:outline-sky-500" />
    <i className={\`outline-none \${on ? 'focus-visible:outline-2' : ''}\`} />
  </>
);`);
    expect(v.map((x) => x.line)).toEqual([1, 5, 6]);
    expect(formatFocusRingViolations(v)).toContain(
      'components/Control.tsx:1  px-2 outline-none focus-visible:outline-2  (outline-none hides this ring',
    );
  });

  it('passes a file with no outline-none, and fixed lists', () => {
    expect(scan(`export const A = () => <a className="focus-visible:outline-2" />;`)).toEqual([]);
    expect(
      scan(
        `export const A = () => <a className="outline-none focus-visible:outline-2 focus-visible:outline-solid" />;`,
      ),
    ).toEqual([]);
  });
});
