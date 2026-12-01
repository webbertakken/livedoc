'use client';

import { useEffect, useMemo, useState } from 'react';
import { itemPersonId, type ItemPerson } from '@livedoc/items';

// This person as items and sheets name them (docs/specs/026-plan/items.md "Security and trust"): a one-way hash of
// the owner id, never the id itself, with the name and colour others see. Null until the hash is computed.
export function useItemPerson(ownerId: string, name: string, color: string): ItemPerson | null {
  const [personId, setPersonId] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void itemPersonId(ownerId).then((id) => live && setPersonId(id));
    return () => {
      live = false;
    };
  }, [ownerId]);
  return useMemo(() => (personId ? { id: personId, name, color } : null), [personId, name, color]);
}
