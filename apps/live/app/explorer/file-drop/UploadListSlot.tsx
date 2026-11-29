'use client';

// Where the upload list stands: its code loads with the first drop, never with the Explorer
// (docs/specs/016-platform/web-performance.md "A surface that is not on screen loads when it is").
import dynamic from 'next/dynamic';
import { useFileDrop } from './FileDropContext';

const UploadList = dynamic(() => import('./UploadList').then((m) => m.UploadList), { ssr: false });

export function UploadListSlot() {
  const listed = useFileDrop()?.queue.entries.length ?? 0;
  return listed > 0 ? <UploadList /> : null;
}
