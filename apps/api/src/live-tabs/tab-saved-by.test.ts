import { describe, expect, it } from 'vitest';
import { tabSavedBy } from './tab-saved-by';

const asked = (method: string, path: string) => ({ method, url: `https://docs.nu${path}` });

describe('tabSavedBy', () => {
  it('names the tab of a whole-tab save', () => {
    expect(tabSavedBy(asked('PUT', '/api/documents/D/tabs/t1?s=CODE'))).toBe('t1');
  });

  it.each([
    asked('GET', '/api/documents/D/tabs/t1'),
    asked('PUT', '/api/documents/D/tabs/t1/name'),
    asked('PUT', '/api/documents/D'),
  ])('names none for $method $url', (request) => {
    expect(tabSavedBy(request)).toBeNull();
  });
});
