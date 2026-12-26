// Where a custom stamp or a drawn signature is kept (docs/specs/035-pdf-documents/custom-stamps.md "Where they are
// kept"): in this browser, or with the account on LiveDoc. The maker says which (`where`), and only the word `livedoc`
// sends it, so the ink of someone who has not signed in, or of a document in This Browser, stays here. What is kept here
// goes to the account when they move their documents there (`moveStampsToAccount`).
import {
  PDF_CUSTOM_STAMPS_MAX,
  PDF_KEPT_SIGNATURES,
  type CustomStampInput,
  type CustomStampPatch,
  type CustomStampRecord,
} from '@livedoc/pdf-documents';
import { ApiError } from '@/lib/api/core';
import {
  apiCreateCustomStamp,
  apiDeleteCustomStamp,
  apiUpdateCustomStamp,
} from '@/lib/api/custom-stamps';
import { sendBlob } from '@/lib/blob-store/send-blob';
import { debugLog } from '@/lib/debug-log';
import { thisBrowserBlobs } from '@/lib/offline/offline-blobs';
import { isOfflineStamp, offlineStamps, writeOfflineStamps } from '@/lib/offline/offline-stamps';
import { isOfflineLocation, type SaveLocationId } from '@/lib/save-locations';

/** What the dialogs that keep one say of where it goes, before it is kept (default). */
export const KEPT_WHERE_COPY: Readonly<Record<SaveLocationId, string>> = {
  browser: 'Kept in this browser only. It is not sent to LiveDoc.',
  livedoc: 'Kept on LiveDoc, for your other PDFs.',
};

/** Keeps the stamp and its picture `where` it is told; a refusal is thrown, an ApiError by its name. */
export async function keepStamp(
  ownerId: string,
  input: CustomStampInput,
  bytes: Uint8Array<ArrayBuffer>,
  where: SaveLocationId,
): Promise<CustomStampRecord> {
  if (isOfflineLocation(where)) return keepStampHere(input, bytes);
  await sendBlob(ownerId, input.picture.key, bytes);
  const stamp = await apiCreateCustomStamp(ownerId, input);
  // Kept here too, so placing it reads nothing back; a blocked keep only reads it back.
  await thisBrowserBlobs()
    .keepRead(input.picture.key, bytes)
    .catch((error: unknown) => debugLog('[pdf] custom-stamp-keep-skipped', String(error)));
  return stamp;
}

async function keepStampHere(
  input: CustomStampInput,
  bytes: Uint8Array<ArrayBuffer>,
): Promise<CustomStampRecord> {
  const alike = offlineStamps().filter((stamp) => stamp.signing === input.signing);
  if (alike.length >= (input.signing ? PDF_KEPT_SIGNATURES : PDF_CUSTOM_STAMPS_MAX))
    throw new ApiError(
      'keep stamp',
      409,
      input.signing ? 'too_many_kept_signatures' : 'too_many_custom_stamps',
    );
  const { key } = input.picture;
  const blobs = thisBrowserBlobs();
  await blobs.keepForDocument(key, bytes);
  const now = Date.now();
  const stamp: CustomStampRecord = { ...input, createdAt: now, updatedAt: now };
  try {
    writeOfflineStamps([stamp, ...offlineStamps()]);
  } catch (error) {
    // No stamp names it: unless a document does, the picture goes again.
    await blobs.forgetUnnamed([key]).catch(() => {});
    throw error;
  }
  debugLog(`[pdf] stamp-kept where=this-browser signing=${input.signing ?? 'none'}`);
  return stamp;
}

/** Renames a stamp or moves it to another category, where it is kept. */
export async function changeStamp(
  ownerId: string,
  id: string,
  patch: CustomStampPatch,
): Promise<CustomStampRecord> {
  if (!isOfflineStamp(id)) return apiUpdateCustomStamp(ownerId, id, patch);
  const stamps = offlineStamps().map((stamp) =>
    stamp.id === id ? { ...stamp, ...patch, updatedAt: Date.now() } : stamp,
  );
  writeOfflineStamps(stamps);
  return stamps.find((stamp) => stamp.id === id)!;
}

/** Forgets a stamp where it is kept; its marks already placed stay. */
export async function forgetStamp(ownerId: string, id: string): Promise<void> {
  if (!isOfflineStamp(id)) return apiDeleteCustomStamp(ownerId, id);
  await forgetStampsHere((stamp) => stamp.id === id);
}

/** Renames a category of the stamps kept here (signatures are in none a person names). */
export function renameCategoryHere(category: string, to: string): void {
  // None here writes nothing: a browser that refuses storage still renames what LiveDoc keeps.
  if (!offlineStamps().some((stamp) => !stamp.signing && stamp.category === category)) return;
  const now = Date.now();
  writeOfflineStamps(
    offlineStamps().map((stamp) =>
      !stamp.signing && stamp.category === category
        ? { ...stamp, category: to, updatedAt: now }
        : stamp,
    ),
  );
}

/** Forgets a category's stamps kept here. */
export const forgetCategoryHere = (category: string): Promise<void> =>
  forgetStampsHere((stamp) => !stamp.signing && stamp.category === category);

async function forgetStampsHere(goes: (stamp: CustomStampRecord) => boolean): Promise<void> {
  const stamps = offlineStamps();
  const gone = stamps.filter(goes);
  if (gone.length === 0) return;
  writeOfflineStamps(stamps.filter((stamp) => !goes(stamp)));
  // A picture nothing names any more takes room for nothing; one that cannot be forgotten now goes with the cache.
  await thisBrowserBlobs()
    .forgetUnnamed(gone.map((stamp) => stamp.picture.key))
    .catch((error: unknown) => debugLog('[pdf] stamp-picture-not-forgotten', String(error)));
}

/**
 * Moves every stamp kept here to the account, oldest first so they keep their order: the person moved their documents
 * there (docs/specs/014-identity/auth-and-guest-access.md "Moving documents in This Browser after signing in"). One the
 * account does not take stays here. Answers how many moved.
 */
export async function moveStampsToAccount(accountId: string): Promise<number> {
  let moved = 0;
  for (const { createdAt: _made, updatedAt: _changed, ...input } of [
    ...offlineStamps(),
  ].reverse()) {
    try {
      const bytes = await thisBrowserBlobs().read(input.picture.key);
      if (!bytes) throw new Error('picture missing');
      await keepStamp(accountId, input, bytes, 'livedoc').catch((error: unknown) => {
        // An earlier move made it and was cut off before it was forgotten here.
        if (error instanceof ApiError && error.code === 'custom_stamp_exists') return;
        throw error;
      });
      await forgetStampsHere((stamp) => stamp.id === input.id);
      moved += 1;
    } catch (error) {
      console.warn('[pdf] stamp stayed in this browser', { reason: String(error) });
    }
  }
  if (moved > 0) debugLog(`[pdf] stamps-moved count=${moved}`);
  return moved;
}
