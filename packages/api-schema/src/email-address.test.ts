import { describe, expect, it } from 'vitest';
import { isEmailAddress } from './email-address';

describe('isEmailAddress', () => {
  it.each([
    'ada@example.com',
    'a.b+c@mail.example.org',
    "o'neil@example.com",
    'ada@müller.example',
  ])('takes %s', (email) => {
    expect(isEmailAddress(email)).toBe(true);
  });

  it.each([
    'ada',
    'ada@example',
    'a@b@c.com',
    '@example.com',
    'ada@.com',
    'ada@example.',
    'ada@example.com.',
    '"ada"@example.com',
    'ada(1)@example.com',
    'bob,ada@example.com',
    '<ada@example.com>',
    'a da@example.com',
    '',
  ])('refuses %j', (email) => {
    expect(isEmailAddress(email)).toBe(false);
  });

  it('refuses an address over 254 characters', () => {
    expect(isEmailAddress(`${'a'.repeat(243)}@example.com`)).toBe(false);
    expect(isEmailAddress(`${'a'.repeat(242)}@example.com`)).toBe(true);
  });
});
