import { describe, expect, it } from 'vitest';
import {
  ADMISSION_HOLD_MS,
  admissionUntil,
  earliestEnd,
  parseAdmissionRenewal,
  renewalCovers,
} from './room-admission';

// docs/specs/015-api/api.md "An admission has an end".

const RENEWAL = {
  ask: 'A1',
  role: 'edit',
  tabScope: null,
  shareCode: null,
  account: true,
  personTag: 'p',
  workbenchPairing: null,
  adderKey: 'k',
  owner: false,
  payer: null,
  until: 5,
};

describe('admissionUntil', () => {
  it('is the hold, or the end of what gave it when that comes first', () => {
    expect(admissionUntil(null, 10)).toBe(10 + ADMISSION_HOLD_MS);
    expect(admissionUntil(undefined, 10)).toBe(10 + ADMISSION_HOLD_MS);
    expect(admissionUntil(20, 10)).toBe(20);
    expect(admissionUntil(10 + 2 * ADMISSION_HOLD_MS, 10)).toBe(10 + ADMISSION_HOLD_MS);
  });
});

describe('earliestEnd', () => {
  it('is the first of the ends there are, null when nothing ends', () => {
    expect(earliestEnd(null, undefined)).toBeNull();
    expect(earliestEnd(7, null, 3)).toBe(3);
  });
});

describe('parseAdmissionRenewal', () => {
  it('reads a renewal', () => {
    expect(parseAdmissionRenewal(RENEWAL)).toEqual(RENEWAL);
  });

  it.each([
    null,
    'renewal',
    { ...RENEWAL, ask: 1 },
    { ...RENEWAL, role: 'admin' },
    { ...RENEWAL, until: null },
    { ...RENEWAL, account: 1 },
    { ...RENEWAL, owner: undefined },
    { ...RENEWAL, tabScope: 1 },
    { ...RENEWAL, shareCode: undefined },
    { ...RENEWAL, personTag: 1 },
    { ...RENEWAL, workbenchPairing: 1 },
    { ...RENEWAL, adderKey: 1 },
    { ...RENEWAL, payer: 1 },
  ])('refuses %j', (body) => {
    expect(parseAdmissionRenewal(body)).toBeNull();
  });
});

describe('renewalCovers', () => {
  it.each([
    ['the same', { verifiedRole: 'edit' }, { role: 'edit', tabScope: null }, true],
    ['a higher level', { verifiedRole: 'view' }, { role: 'edit', tabScope: null }, true],
    ['a lower level', { verifiedRole: 'edit' }, { role: 'view', tabScope: null }, false],
    [
      'the same tab',
      { verifiedRole: 'edit', tabScope: 't' },
      { role: 'edit', tabScope: 't' },
      true,
    ],
    [
      'all tabs now',
      { verifiedRole: 'edit', tabScope: 't' },
      { role: 'edit', tabScope: null },
      true,
    ],
    [
      'another tab',
      { verifiedRole: 'edit', tabScope: 't' },
      { role: 'edit', tabScope: 'u' },
      false,
    ],
    ['one tab of all', { verifiedRole: 'edit' }, { role: 'edit', tabScope: 't' }, false],
    ['a session of no level', {}, { role: 'edit', tabScope: null }, false],
  ] as const)('judges %s', (_name, session, renewal, covers) => {
    expect(renewalCovers(session, renewal)).toBe(covers);
  });
});
