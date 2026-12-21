'use client';

// Files dragged from the computer onto the Explorer (docs/specs/013-workspace/explorer-file-drop.md). The shell holds
// one controller for the page, so the sidebar's folders and the pane share it and the upload list outlives a
// navigation. A file dragged over the page is always taken here, never left to the browser, which would replace
// LiveDoc with its own viewer: a drop on no folder target lands in the place the pane shows, when it takes files.
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useToast } from '@/hooks/ui/useToast';
import { carriesFiles, filesTransfer } from '@/lib/explorer-file-drop/carries-files';
import { isTextEntryTarget } from '@/lib/typing-target';
import {
  useFileDropController,
  type FileDropController,
  type FileDropDeps,
  type FileDropPlace,
} from './useFileDropController';

/** (default) Said when files are dropped on a view that takes none. */
export const FILES_NOT_HERE = "Files can't be added here";

/** The place the pane shows and its name, or null where the view takes no files. */
export type PaneFilePlace = { place: FileDropPlace; label: string } | null;

export type FileDropValue = FileDropController & {
  /** Whether a file drag is over the page. */
  dragging: boolean;
  /** The folder target a file drag rests on, by name; null: none. */
  hovered: string | null;
  setHovered: (label: string | null) => void;
  pane: PaneFilePlace;
  setPane: (pane: PaneFilePlace) => void;
};

const FileDropContext = createContext<FileDropValue | null>(null);

export function useFileDrop(): FileDropValue | null {
  return useContext(FileDropContext);
}

export function FileDropProvider({ children, ...deps }: FileDropDeps & { children: ReactNode }) {
  const controller = useFileDropController(deps);
  const toast = useToast();
  const [dragging, setDragging] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);
  const [pane, setPane] = useState<PaneFilePlace>(null);
  const latest = useRef({ controller, pane, toast });
  useEffect(() => {
    latest.current = { controller, pane, toast };
  });

  useEffect(() => {
    // Enters minus leaves over the page: a drag crossing between elements fires both.
    let depth = 0;
    const end = () => {
      depth = 0;
      setDragging(false);
      setHovered(null);
    };
    const enter = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      depth += 1;
      setDragging(true);
    };
    const leave = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) end();
    };
    const over = (event: DragEvent) => {
      const transfer = filesTransfer(event);
      if (!transfer) return;
      event.preventDefault();
      transfer.dropEffect = latest.current.pane ? 'copy' : 'none';
    };
    // A folder target takes its drop and stops it; any other lands here.
    const drop = (event: DragEvent) => {
      const transfer = filesTransfer(event);
      if (!transfer) return;
      event.preventDefault();
      end();
      const files = [...transfer.files];
      const { controller: c, pane: here, toast: say } = latest.current;
      if (!here) return say.warning(FILES_NOT_HERE);
      const refused = c.drop(files, here.place, 'pane');
      if (refused) say.warning(refused);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    window.addEventListener('dragend', end);
    // explorer-file-drop.md "Pasting files": files pasted on the page land as a drop elsewhere on it; a field keeps its
    // own paste, and a paste with no file is left to the page.
    const paste = (event: ClipboardEvent) => {
      if (isTextEntryTarget(event.target)) return;
      const files = [...(event.clipboardData?.files ?? [])];
      if (files.length === 0) return;
      event.preventDefault();
      const { controller: c, pane: here, toast: say } = latest.current;
      if (!here) return say.warning(FILES_NOT_HERE);
      const refused = c.drop(files, here.place, 'paste');
      if (refused) say.warning(refused);
    };
    window.addEventListener('paste', paste);
    return () => {
      window.removeEventListener('paste', paste);
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
      window.removeEventListener('dragend', end);
    };
  }, []);

  // Whether a drop on the page lands now: the listeners above are attached and the pane has said its place. Read by
  // the end-to-end tests that drop files, so a drop never comes before the Explorer can take it.
  const takes = pane !== null;
  useEffect(() => {
    document.documentElement.toggleAttribute('data-explorer-takes-files', takes);
    return () => document.documentElement.removeAttribute('data-explorer-takes-files');
  }, [takes]);

  const value = useMemo<FileDropValue>(
    () => ({
      ...controller,
      // A drop refused whole is said at once, wherever it landed.
      drop: (files, place, on) => {
        const refused = controller.drop(files, place, on);
        if (refused) toast.warning(refused);
        return refused;
      },
      dragging,
      hovered,
      setHovered,
      pane,
      setPane,
    }),
    [controller, toast, dragging, hovered, pane],
  );
  return <FileDropContext.Provider value={value}>{children}</FileDropContext.Provider>;
}

/**
 * The pane says which place it shows, while it shows it: where a drop on no folder target lands. `label` null: the
 * view takes no files.
 */
export function usePaneFilePlace(label: string | null, folderId: string | undefined): void {
  const setPane = useFileDrop()?.setPane;
  useEffect(() => {
    if (!setPane) return undefined;
    setPane(label === null ? null : { place: folderId ? { folderId } : {}, label });
    return () => setPane(null);
  }, [setPane, label, folderId]);
}
