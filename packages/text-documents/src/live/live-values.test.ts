// docs/specs/034-text-documents/live-editing-and-storage.md "The layout": bytes are a value, never an object of numbers.
import { describe, expect, it } from 'vitest';
import { isObject, sameValue } from './live-values';

describe('isObject', () => {
  it('takes keys and values for an object, and neither a list, bytes, a Map nor a date', () => {
    expect(isObject({ a: 1 })).toBe(true);
    expect(isObject(Object.create(null))).toBe(true);
    for (const value of [null, undefined, 'x', 1, [1], new Uint8Array([1]), new Map(), new Date(0)])
      expect(isObject(value)).toBe(false);
  });
});

describe('sameValue', () => {
  // Kept fonts run to megabytes: they are compared as bytes, never as JSON.
  it('compares kept bytes as bytes, and every other value by its content', () => {
    expect(sameValue(new Uint8Array([1, 2]), new Uint8Array([1, 2]))).toBe(true);
    expect(sameValue(new Uint8Array([1, 2]), new Uint8Array([1, 3]))).toBe(false);
    expect(sameValue(new Uint8Array([1]), new Uint8Array([1, 2]))).toBe(false);
    expect(sameValue(new Uint8Array([1]), [1])).toBe(false);
    expect(
      sameValue({ a: [1, { b: new Uint8Array([9]) }] }, { a: [1, { b: new Uint8Array([9]) }] }),
    ).toBe(true);
    expect(sameValue({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
    expect(sameValue({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(sameValue({ a: 1 }, { b: 1 })).toBe(false);
    expect(sameValue([1, 2], [1])).toBe(false);
    expect(sameValue('x', 'x')).toBe(true);
    expect(sameValue(undefined, null)).toBe(false);
    expect(sameValue({ a: 1, b: undefined }, { a: 1 })).toBe(true);
    expect(sameValue({}, new Uint8Array())).toBe(false);
  });
});
