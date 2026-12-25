import { describe, expect, it } from 'vitest';
import { nextDevArgs } from '../../../scripts/next-dev-args.mjs';

// docs/specs/016-platform/nextjs.md "The dev server": a dev server listens on this machine alone unless it is started
// with `--network`.

describe('nextDevArgs', () => {
  it('listens on this machine alone', () => {
    expect(nextDevArgs({ port: 4002, webpack: false, network: false })).toEqual([
      'dev',
      '--turbopack',
      '-p',
      '4002',
      '-H',
      'localhost',
    ]);
  });

  it('listens on the network when asked by name', () => {
    expect(nextDevArgs({ port: 4002, webpack: false, network: true })).not.toContain('-H');
  });

  it('leaves Turbopack out for webpack', () => {
    expect(nextDevArgs({ port: 4002, webpack: true, network: false })).not.toContain('--turbopack');
  });
});
