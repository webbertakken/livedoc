'use client';

// The page of an /explorer/<section> route (docs/specs/013-workspace/explorer-designs.md "Choosing one"): Classic draws
// its section here, inside its frame. A drawn design draws every section itself, from the state, and leaves this empty.
import dynamic from 'next/dynamic';
import { loadClassicPane } from './designs/design-code';
import { useExplorerDesign } from './designs/explorer-design';

const ClassicPane = dynamic(loadClassicPane, { ssr: false });

export function ExplorerPane() {
  return useExplorerDesign() === 'classic' ? <ClassicPane /> : null;
}
