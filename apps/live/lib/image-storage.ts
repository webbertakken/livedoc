// Whether this deployment stores images (docs/operations/self-hosting.md: R2 is optional), and how a control that
// would store one is dimmed where it does not: a spreadsheet's Insert image (docs/specs/029-sheets/inserted-objects.md)
// and a text document's Search the web and LiveDoc gallery (docs/specs/034-text-documents/objects.md "Inserting").
// Pure; the gallery's probe is hooks/ui/useImageStorage.ts.
import type { OfficeAction } from '@/lib/office/office-catalogue';

export const IMAGES_UNAVAILABLE_NOTE = 'Unavailable';
export const IMAGES_UNAVAILABLE_HINT = "Image uploads aren't enabled on this deployment";

/** `unavailable` where the gallery's probe answered 503; `ready` otherwise, a failed probe included. */
export type ImageStorage = 'ready' | 'unavailable';

/** An action that stores an image: as it is where images are stored, else dimmed with why. */
export function storingImages(storage: ImageStorage, action: OfficeAction): OfficeAction {
  if (storage === 'ready') return action;
  return {
    run: () => {},
    disabled: true,
    note: IMAGES_UNAVAILABLE_NOTE,
    hint: IMAGES_UNAVAILABLE_HINT,
  };
}
