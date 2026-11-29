import { describe, expect, it } from 'vitest';
import { defaultCopyFolder } from './copy-folder';

const folders = [{ id: 'f1', name: 'Reports' }];

// docs/specs/034-text-documents/files-and-print.md "Make a copy": the source's folder for its owner, else My Documents.
describe('defaultCopyFolder', () => {
  it('starts in the source’s folder for its owner', () => {
    expect(defaultCopyFolder({ isOwner: true, teamId: null, folderId: 'f1', folders })).toBe('f1');
  });

  it('starts in My Documents for anyone else, a team’s document, or a folder that is not theirs', () => {
    expect(defaultCopyFolder({ isOwner: false, teamId: null, folderId: 'f1', folders })).toBeNull();
    expect(defaultCopyFolder({ isOwner: true, teamId: 't1', folderId: 'f1', folders })).toBeNull();
    expect(
      defaultCopyFolder({ isOwner: true, teamId: null, folderId: 'gone', folders }),
    ).toBeNull();
    expect(defaultCopyFolder({ isOwner: true, teamId: null, folderId: null, folders })).toBeNull();
  });
});
