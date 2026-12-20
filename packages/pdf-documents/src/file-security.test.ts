// document-tools.md "Security", security.md "Links and actions": an action is wanted, never performed, by its type;
// one LiveDoc follows, shows or performs is not listed; one of a type the standard does not name is "other".
import { describe, expect, it } from 'vitest';
import { FileSecurity } from './file-security';

describe('what an action is wanted as', () => {
  it('names each kind LiveDoc never performs', () => {
    expect(FileSecurity.wantedOf('Launch')).toBe('launch');
    expect(FileSecurity.wantedOf('JavaScript')).toBe('script');
    expect(FileSecurity.wantedOf('Rendition')).toBe('media');
    expect(FileSecurity.wantedOf('GoTo3DView')).toBe('other');
    expect(FileSecurity.wantedOf(null)).toBe('other');
  });

  it('leaves out what LiveDoc follows, shows or performs', () => {
    for (const type of ['GoTo', 'GoToR', 'GoToE', 'URI', 'Thread', 'ResetForm'])
      expect(FileSecurity.wantedOf(type)).toBeNull();
  });
});
