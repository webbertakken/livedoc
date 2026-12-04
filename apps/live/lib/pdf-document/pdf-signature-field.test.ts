// docs/specs/035-pdf-documents/signing.md "Drawn signatures": a press inside a signature field (one the file shows).
import { describe, expect, it } from 'vitest';
import type { PageField } from '@livedoc/pdf-documents';
import { signatureFieldAt } from './pdf-signature-field';

const field = (over: Partial<PageField>) =>
  ({
    name: 'f',
    type: 'signature',
    rect: [100, 100, 300, 140],
    hidden: false,
    ...over,
  }) as PageField;

describe('signatureFieldAt', () => {
  it('is the signature field the press lands inside, edges included', () => {
    const sign = field({ name: 'sign' });
    expect(signatureFieldAt([field({ type: 'text' }), sign], { x: 300, y: 120 })).toBe(sign);
  });

  it('is none outside every field, in a hidden one, or in a field of another type', () => {
    expect(signatureFieldAt([field({})], { x: 50, y: 120 })).toBeNull();
    expect(signatureFieldAt([field({ hidden: true })], { x: 200, y: 120 })).toBeNull();
    expect(signatureFieldAt([field({ type: 'text' })], { x: 200, y: 120 })).toBeNull();
  });
});
