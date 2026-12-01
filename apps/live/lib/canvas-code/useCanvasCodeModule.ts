import { useSyncExternalStore } from 'react';
import { loadedCanvasCode, subscribeCanvasCode, type CanvasCodeModule } from './canvas-code';

const notLoaded = () => null;

// The canvas's code once it is in, else null (docs/specs/006-document/kinds-outside-the-canvas.md "The canvas's code").
export function useCanvasCodeModule(): CanvasCodeModule | null {
  return useSyncExternalStore(subscribeCanvasCode, loadedCanvasCode, notLoaded);
}
