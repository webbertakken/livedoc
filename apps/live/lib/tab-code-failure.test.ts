// docs/specs/017-telemetry/telemetry.md "TabCode.<Kind>.<Class>.<Build>": a tab's code that fails a load something
// waited on is never unrecorded: a telemetry event of fixed tokens, and a bug report's Recent errors.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  reportTabCodeFailure,
  resetTabCodeFailuresForTests,
  tabCodeFailureClass,
  tabCodeFailureType,
  TAB_CODE_FAILURE_CAP,
} from './tab-code-failure';

const MISSING = new Error(
  'Module 436675 was instantiated because it was required from module 30233, but the module factory is not available.',
);
const chunk = Object.assign(new Error('Loading chunk 3 failed.'), { name: 'ChunkLoadError' });
const timeout = Object.assign(new Error('took too long'), { name: 'TimeoutError' });

beforeEach(() => resetTabCodeFailuresForTests());

describe('tabCodeFailureClass', () => {
  it('names each failure class', () => {
    expect(tabCodeFailureClass(MISSING)).toBe('ModuleMissing');
    expect(tabCodeFailureClass(chunk)).toBe('ChunkLoad');
    expect(
      tabCodeFailureClass(new TypeError('Failed to fetch dynamically imported module: x')),
    ).toBe('ChunkLoad');
    expect(tabCodeFailureClass(timeout)).toBe('Timeout');
    expect(tabCodeFailureClass(new Error('else'))).toBe('Other');
    expect(tabCodeFailureClass('a string')).toBe('Other');
  });
});

describe('tabCodeFailureType', () => {
  it('ties the failure to its build, in at most 40 characters of fixed tokens', () => {
    const type = tabCodeFailureType('Canvas', MISSING, '9a3926910b2e');
    expect(type).toBe('TabCode.Canvas.ModuleMissing.9a39269');
    expect(type.length).toBeLessThanOrEqual(40);
    expect(tabCodeFailureType('Family', MISSING, null)).toBe('TabCode.Family.ModuleMissing.dev');
  });

  it('never carries a message, a module id or a URL', () => {
    const type = tabCodeFailureType('Text', new Error('https://x.test/a.js 1234'), 'abcdef0');
    expect(type).toBe('TabCode.Text.Other.abcdef0');
  });
});

describe('reportTabCodeFailure', () => {
  it('tracks it and adds it to the Recent errors', () => {
    const track = vi.fn();
    const record = vi.fn();
    reportTabCodeFailure('Canvas', MISSING, { track, record, build: '9a3926910b' });
    expect(track).toHaveBeenCalledWith('Error', 'Client', 'TabCode.Canvas.ModuleMissing.9a39269');
    expect(record).toHaveBeenCalledWith(
      'code',
      expect.stringContaining('module factory is not available'),
    );
  });

  it('caps each type per page load', () => {
    const track = vi.fn();
    const record = vi.fn();
    for (let i = 0; i < TAB_CODE_FAILURE_CAP + 3; i += 1)
      reportTabCodeFailure('Canvas', MISSING, { track, record, build: 'b' });
    expect(track).toHaveBeenCalledTimes(TAB_CODE_FAILURE_CAP);
    reportTabCodeFailure('Family', MISSING, { track, record, build: 'b' });
    expect(track).toHaveBeenCalledTimes(TAB_CODE_FAILURE_CAP + 1);
  });
});
