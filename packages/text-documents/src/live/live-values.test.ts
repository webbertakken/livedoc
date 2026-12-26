// docs/specs/034-text-documents/live-editing-and-storage.md "The layout": bytes are a value, never an object of numbers.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { isObject, sameValue } from './live-values';

describe('isObject', () => {
  it('takes keys and values for an object, and neither a list, bytes, a Map, a date nor a Yjs type', () => {
    expect(isObject({ a: 1 })).toBe(true);
    expect(isObject(Object.create(null))).toBe(true);
    const values = [null, undefined, 'x', 1, [1], new Uint8Array([1]), new Map(), new Date(0)];
    for (const value of [...values, new Y.Map(), new Y.XmlText()])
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

  // A Yjs type points back at its document: walked as an object it would never end.
  it('takes a Yjs type for the same only when it is the very same', () => {
    const doc = new Y.Doc();
    const [a, b] = [doc.getMap('a'), doc.getMap('b')];
    expect(sameValue({ held: a }, { held: a })).toBe(true);
    expect(sameValue({ held: a }, { held: b })).toBe(false);
  });
});
