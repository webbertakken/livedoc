// redaction-and-protection.md "Finding text to redact": the five patterns, each match whole, digits past the most left
// out, impossible dates and numbers failing their checks no match.
import { describe, expect, it } from 'vitest';
import {
  joinedSpans,
  passesElevenTest,
  passesLuhn,
  RedactionPatterns,
  type RedactionPattern,
} from './redaction-patterns';

const found = (text: string, pattern: RedactionPattern): string[] =>
  RedactionPatterns.spans(text, pattern).map(([start, end]) => text.slice(start, end));

describe('email addresses', () => {
  it('finds addresses, leaving out the sentence’s full stop', () => {
    expect(found('Mail ada.lovelace+notes@example.co.uk. Or a@b.io', 'email')).toEqual([
      'ada.lovelace+notes@example.co.uk',
      'a@b.io',
    ]);
  });

  it('finds no address without a domain of letters at its end', () => {
    expect(found('user@localhost, user@10.0.0.1, @example.com', 'email')).toEqual([]);
  });
});

describe('phone numbers', () => {
  it('finds international numbers by their plus, 8 to 15 digits', () => {
    expect(found('Call +44 20 7946 0958 or +31 6 12345678.', 'phone')).toEqual([
      '+44 20 7946 0958',
      '+31 6 12345678',
    ]);
    expect(found('+1 234', 'phone')).toEqual([]);
  });

  it('finds national numbers starting with 0, 9 to 11 digits', () => {
    expect(found('Office: 020 7946 0958, mobile 06-12345678, (020) 794 6095.', 'phone')).toEqual([
      '020 7946 0958',
      '06-12345678',
      '(020) 794 6095',
    ]);
    expect(found('Room 0123', 'phone')).toEqual([]);
  });

  it('leaves digits past the most out of the match', () => {
    expect(found('020 7946 0958 2026', 'phone')).toEqual(['020 7946 0958']);
  });

  it('finds North American numbers, their area code from 2', () => {
    expect(found('(212) 555-0187 and 212-555-0188, not 112-555-0189', 'phone')).toEqual([
      '(212) 555-0187',
      '212-555-0188',
    ]);
  });

  it('never starts inside a longer run of digits', () => {
    expect(found('ref 10020 7946 0958', 'phone')).toEqual([]);
    expect(found('ref A020 7946 0958', 'phone')).toEqual([]);
  });
});

describe('dates', () => {
  it('finds ISO, numeric and written dates', () => {
    expect(
      found(
        'On 2026-12-20, 20/12/2026, 12.20.26, 20-12-2026, 20 December 2026, December 20, 2026, Dec 20 2026, 3rd Sept. 2025.',
        'date',
      ),
    ).toEqual([
      '2026-12-20',
      '20/12/2026',
      '12.20.26',
      '20-12-2026',
      '20 December 2026',
      'December 20, 2026',
      'Dec 20 2026',
      '3rd Sept. 2025',
    ]);
  });

  it('finds no impossible date, nor mixed separators', () => {
    expect(found('2026-13-01, 31/02/2026, 30 February 2024, 12/20-2026', 'date')).toEqual([]);
    expect(found('29/02/2024 but not 29/02/2023', 'date')).toEqual(['29/02/2024']);
  });
});

describe('credit card numbers', () => {
  it('finds 13 to 19 digits passing the Luhn check, grouped or not', () => {
    expect(
      found('Visa 4111 1111 1111 1111, Amex 3782-822463-10005, 5555555555554444.', 'card'),
    ).toEqual(['4111 1111 1111 1111', '3782-822463-10005', '5555555555554444']);
  });

  it('finds none failing the Luhn check', () => {
    expect(found('4111 1111 1111 1112', 'card')).toEqual([]);
  });

  it('passes the Luhn check as the card schemes reckon it', () => {
    expect(passesLuhn('79927398713')).toBe(true);
    expect(passesLuhn('79927398710')).toBe(false);
    expect(passesLuhn('')).toBe(false);
  });
});

describe('national identity numbers', () => {
  it('finds a U.S. Social Security number, but not one never issued', () => {
    expect(
      found(
        'SSN 123-45-6789; 000-12-3456 666-12-3456 912-34-5678 123-00-4567 123-45-0000',
        'identity',
      ),
    ).toEqual(['123-45-6789']);
  });

  it('finds a U.K. National Insurance number, spaced or not, but not one never issued', () => {
    expect(found('NI AB 12 34 56 C, ab123456d; GB123456A, DA123456A', 'identity')).toEqual([
      'AB 12 34 56 C',
      'ab123456d',
    ]);
  });

  it('finds a Dutch BSN passing the eleven test', () => {
    expect(found('BSN 111222333, not 111222334', 'identity')).toEqual(['111222333']);
    expect(passesElevenTest('123456782')).toBe(true);
    expect(passesElevenTest('000000000')).toBe(false);
    expect(passesElevenTest('12345678')).toBe(false);
  });
});

describe('joinedSpans', () => {
  it('makes overlapping spans one, in order, keeping those that only touch apart', () => {
    expect(
      joinedSpans([
        [10, 20],
        [0, 5],
        [15, 30],
        [5, 8],
      ]),
    ).toEqual([
      [0, 5],
      [5, 8],
      [10, 30],
    ]);
  });
});
