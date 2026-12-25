'use client';

// Nothing by that name (docs/specs/013-workspace/explorer-designs.md "Index"): the way on is to make it, or to let go
// of what narrows the list.
import { useState } from 'react';
import { newDocumentBlankOf } from '@livedoc/templates';
import { Button, EmptyState, SearchIcon } from '@livedoc/ui';
import { useToast } from '@/hooks/ui/useToast';
import { useLastBlank } from '@/lib/new-document/last-blank';
import { useExplorer } from '../../ExplorerContext';
import { startNewDocument, type NewDocumentRequest } from '../../new-document/start-new-document';

export function NothingCalled({
  name,
  place,
}: {
  name: string;
  place: NewDocumentRequest['place'];
}) {
  const { lens } = useExplorer();
  const { error: say } = useToast();
  const last = useLastBlank();
  const blank = newDocumentBlankOf(last)!;
  const [making, setMaking] = useState(false);
  return (
    <EmptyState
      icon={<SearchIcon size={20} />}
      title={`Nothing is called “${name}”`}
      description="Start it now, or clear the search to see every document again."
    >
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button
          size="sm"
          disabled={making}
          onClick={() => {
            setMaking(true);
            startNewDocument({
              choice: 'blank',
              blank: last,
              template: blank.blank,
              name,
              place,
              say: (message) => {
                setMaking(false);
                say(message);
              },
            });
          }}
        >
          {`New ${blank.name} Named “${name}”`}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => lens.setInput('')}>
          Clear Search
        </Button>
      </div>
    </EmptyState>
  );
}
