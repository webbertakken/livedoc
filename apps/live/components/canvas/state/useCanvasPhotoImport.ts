'use client';

import type { DocumentCore } from '@/app/document/[id]/EditorContext';
import { usePhotoPicker } from '@/hooks/canvas/usePhotoPicker';
import { warmBoundaryModel } from '@/lib/photo-model/client';

// Add from Photo's entry points on the canvas (docs/specs/021-event-storming/event-storming.md Phases 8 and 9;
// docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state"): whether they may be offered, the photo
// dropped or pasted on the board, and the one hidden file input the palette row and the command palette's entry open.
// The draft they start is the core's: while one is open it owns the history.
export function useCanvasPhotoImport(core: DocumentCore) {
  const { createBlocked, photoDraft, photoImportAvailable } = core;
  // One draft at a time: while one is open the entry points say so rather
  // than starting a second import over the first.
  const photoImportBlocked = createBlocked || photoDraft.draftOpen;
  // A photo dropped or pasted on one of these boards is a piece of WALL, not
  // a picture element: it goes straight to the reader, and nothing on the
  // canvas becomes an image.
  const readPhotoFile =
    photoImportAvailable && !photoImportBlocked
      ? (file: File) => {
          void photoDraft.startFromFile(file);
        }
      : undefined;
  // One input, rendered once beside the canvas, so the camera-capture attribute
  // and the accepted-type list live in exactly one place. The picker guards the
  // dialog itself: a stray second click (a double-click in the file dialog)
  // must not replace the chooser that is already returning a file.
  const photoPicker = usePhotoPicker({
    canOpen: () => photoImportAvailable && !photoImportBlocked,
    onFiles: (files) => {
      if (photoImportAvailable && !photoImportBlocked) void photoDraft.startFromFiles(files);
    },
    onOpen: warmBoundaryModel,
  });
  return {
    photoImportBlocked,
    readPhotoFile,
    openPhotoImport: photoPicker.open,
    onPhotoPicked: photoPicker.onChange,
    photoPickerRef: photoPicker.inputRef,
  };
}

export type CanvasPhotoImport = ReturnType<typeof useCanvasPhotoImport>;
