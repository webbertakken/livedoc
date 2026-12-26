import { describe, expect, it } from 'vitest';
import { lockOf } from './lock-relayed';

describe('lockOf', () => {
  it.each([
    [{ kind: 'tab-meta', tabId: 't', patch: { locked: true } }, true],
    [{ kind: 'tab-meta', tabId: 't', patch: { locked: false } }, false],
    [{ kind: 'tab-meta', tabId: 't', patch: {}, clear: ['locked'] }, false],
    [{ kind: 'tab', tabId: 't', tab: { locked: true } }, true],
    [{ kind: 'tab', tabId: 't', tab: {} }, false],
  ])('reads the lock of %j', (op, locked) => {
    expect(lockOf(op)).toEqual({ tabId: 't', locked });
  });

  it.each([
    [{ kind: 'tab-meta', tabId: 't', patch: { name: 'x' } }],
    [{ kind: 'el', tabId: 't', op: { kind: 'remove', id: 'e' } }],
    [{ kind: 'tab-meta', patch: { locked: true } }],
    [null],
  ])('reads none in %j', (op) => {
    expect(lockOf(op)).toBeNull();
  });
});
