// A write to a live tab's versions as the api asks its room for it (docs/specs/034-text-documents/
// live-editing-and-storage.md "The api"; docs/specs/035-pdf-documents/version-history.md "The api"): name one, name
// the current one, or restore one, of a text document's tab or a PDF document's. The route has gated it as an edit of
// the tab and made the sender's key; the room runs it on its write queue, on the kind's keeper.
import type { VersionAuthor } from './version-authors';
import type { RoomLiveTabVersions, VersionWrite } from './room-live-tab-versions';

/** The versioned kinds, by their frame. */
export const VERSIONED_FRAMES = ['text-document', 'pdf'] as const;
export type VersionedFrame = (typeof VERSIONED_FRAMES)[number];

type Place = {
  readonly documentId: string;
  readonly tabId: string;
  readonly frame: VersionedFrame;
};

export type LiveTabVersionWriteRequest =
  | (Place & {
      readonly action: 'name';
      readonly versionId: string;
      readonly name: string | null;
      readonly by: VersionAuthor;
    })
  | (Place & {
      readonly action: 'name-current';
      readonly name: string | null;
      readonly by: VersionAuthor;
    })
  | (Place & {
      readonly action: 'restore';
      readonly versionId: string;
      readonly by: VersionAuthor;
    });

const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const orNull = (v: unknown): string | null | undefined =>
  v === null ? null : typeof v === 'string' ? v : undefined;

function authorOf(v: unknown): VersionAuthor | null {
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  const key = orNull(o.key);
  const name = orNull(o.name);
  const color = orNull(o.color);
  if (key === undefined || name === undefined || color === undefined) return null;
  return { key, name, color };
}

/** The write a body asks for, or null when it is malformed. */
export function parseLiveTabVersionWrite(body: unknown): LiveTabVersionWriteRequest | null {
  if (typeof body !== 'object' || body === null) return null;
  const o = body as Record<string, unknown>;
  const by = authorOf(o.by);
  const frame = VERSIONED_FRAMES.find((known) => known === o.frame);
  if (!text(o.documentId) || !text(o.tabId) || !by || !frame) return null;
  const place = { documentId: o.documentId, tabId: o.tabId, frame };
  const name = orNull(o.name);
  if (o.action === 'name' && text(o.versionId) && name !== undefined)
    return { ...place, action: 'name', versionId: o.versionId, name, by };
  if (o.action === 'name-current' && name !== undefined)
    return { ...place, action: 'name-current', name, by };
  if (o.action === 'restore' && text(o.versionId))
    return { ...place, action: 'restore', versionId: o.versionId, by };
  return null;
}

/** Runs the write on the kind's keeper. */
export function applyLiveTabVersionWrite(
  versions: RoomLiveTabVersions,
  write: LiveTabVersionWriteRequest,
): Promise<VersionWrite> {
  const place = { documentId: write.documentId, tabId: write.tabId };
  switch (write.action) {
    case 'name':
      return versions.name(place, write.versionId, write.name, write.by);
    case 'name-current':
      return versions.nameCurrent(place, write.name, write.by);
    case 'restore':
      return versions.restore(place, write.versionId, write.by);
  }
}
