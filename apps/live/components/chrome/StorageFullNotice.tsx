'use client';

// Says what is full and what can be done when the api had no room for a write
// (docs/specs/016-platform/kept-bytes.md "What a person reads"), in the api's own words, whoever made the request.

import { useEffect } from 'react';
import { useToast } from '@/hooks/ui/useToast';
import { onStorageFull } from '@/lib/storage-full';

export function StorageFullNotice() {
  const toast = useToast();
  useEffect(() => onStorageFull((message) => void toast.warning(message)), [toast]);
  return null;
}
