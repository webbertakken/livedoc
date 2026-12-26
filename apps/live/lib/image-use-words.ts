// What the Image Gallery says of where an image is (docs/specs/009-elements/images.md "What holds an image"): in the
// documents that show it, else in the version histories that still hold it; and what deleting it costs there.
import type { ImageUse } from '@livedoc/api-schema';

const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const split = (uses: readonly ImageUse[]) => ({
  shown: uses.filter((use) => !use.inVersions).length,
  versions: uses.filter((use) => use.inVersions).length,
});

/** The card's badge; null for an image nothing holds. */
export function imageUseBadge(uses: readonly ImageUse[]): string | null {
  const { shown, versions } = split(uses);
  if (shown > 0) return `Used in ${counted(shown, 'document', 'documents')}`;
  return versions > 0 ? `In ${counted(versions, 'version history', 'version histories')}` : null;
}

/** What deleting the image breaks, for its confirmation. */
export function imageDeleteDetail(uses: readonly ImageUse[]): string {
  const { shown, versions } = split(uses);
  const lines = [
    ...(shown > 0
      ? [
          `It's still attached to ${counted(shown, 'document', 'documents')}: those tiles will render as broken images.`,
        ]
      : []),
    ...(versions > 0
      ? [
          `The version history of ${counted(versions, 'document', 'documents')} still shows it: restoring such a version won't bring it back.`,
        ]
      : []),
  ];
  return lines.length > 0
    ? lines.join(' ')
    : 'This image will be permanently removed from your gallery. This can’t be undone.';
}
