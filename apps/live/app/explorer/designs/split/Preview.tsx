'use client';

// The preview of Split (docs/specs/013-workspace/explorer-designs.md "Split"): the document shown, large, with its facts;
// in a place that holds only folders, what it holds.
import Link from 'next/link';
import { Button } from '@livedoc/ui';
import { FolderSolidIcon, ShareIcon } from '@/components/primitives/explorer-icons';
import { assignAppLocation } from '@/lib/app-location';
import { documentEntryPropsFor } from '../../explorer-view-props';
import type { DocumentEntryProps } from '../../explorer-view-props';
import { hrefForDocument } from '../../document-row-shared';
import { NewDocumentButton } from '../../new-document/NewDocumentButton';
import { useExplorerDocumentsById } from '../../useDocumentEntryFor';
import type { PaneModel } from '../../usePaneModel';
import { DocumentFacts } from '../kit/DocumentFacts';
import { DocumentPicture, useDesignEntry } from '../kit/entry';
import { DocumentMarks } from '../kit/Marks';
import type { DesignList } from '../kit/useDesignList';
import { usePlaceCrumbs } from '../kit/usePlaceCrumbs';
import { useActiveDocument } from './active';

/** The picture's most, max-w-2xl. */
const PICTURE_WIDE_PX = 672;

export function Preview({ list, pane }: { list: DesignList; pane: PaneModel }) {
  const active = useActiveDocument();
  const byId = useExplorerDocumentsById();
  const doc = active === null ? undefined : byId.get(active);
  const onlyFolders = list.documents.length === 0 && list.folders.length > 0;
  if (!doc && !onlyFolders) return null;
  return (
    <aside
      aria-label="Preview"
      className="hidden min-w-[22rem] flex-1 overflow-y-auto bg-white px-6 py-6 lg:block dark:bg-slate-900"
    >
      {doc ? (
        <ShownDocument key={doc.id} entry={documentEntryPropsFor(pane.documentViewProps, doc)} />
      ) : (
        <ShownPlace list={list} pane={pane} />
      )}
    </aside>
  );
}

function ShownDocument({ entry }: { entry: DocumentEntryProps }) {
  const { document: doc, ownerId } = entry;
  const { menu, menuButton } = useDesignEntry(entry);
  const href = hrefForDocument(doc);
  return (
    <div className="split-preview-body mx-auto max-w-2xl">
      <Link href={href} aria-hidden="true" tabIndex={-1} className="block">
        <DocumentPicture
          document={doc}
          ownerId={ownerId}
          wide={PICTURE_WIDE_PX}
          className="flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-menu border border-slate-200 bg-white p-3 transition-colors hover:border-brand-500 dark:border-slate-700 dark:bg-slate-950 dark:hover:border-brand-400"
        />
      </Link>
      <div className="mb-5 mt-4 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-name text-slate-900 [overflow-wrap:anywhere] dark:text-slate-50">
            {doc.name}
            <span className="ml-2 inline-flex translate-y-px items-center gap-2 align-middle">
              <DocumentMarks document={doc} favourite={entry.favourite === true} words />
            </span>
          </h2>
        </div>
        {doc.shared ? null : (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => assignAppLocation(`${href}?share=1`)}
          >
            <ShareIcon />
            Share
          </Button>
        )}
        <Button size="sm" data-preview-open="" onClick={() => assignAppLocation(href)}>
          Open
        </Button>
        <span className="flex h-field items-center [&_button]:opacity-100!">{menuButton}</span>
      </div>
      <DocumentFacts document={doc} />
      {menu}
    </div>
  );
}

function ShownPlace({ list, pane }: { list: DesignList; pane: PaneModel }) {
  const { title } = usePlaceCrumbs(list);
  const lines: [string, number][] = [
    ['Folders', list.folders.length],
    ['By you', list.counts.you],
    ['Generated', list.counts.generated],
    ['By others', list.counts.others],
  ];
  return (
    <div className="split-preview-body mx-auto flex max-w-xs flex-col items-center pt-[18vh] text-center">
      <span aria-hidden className="mb-3 text-brand-700 dark:text-brand-400 [&_svg]:size-12">
        <FolderSolidIcon />
      </span>
      <h2 className="text-name">{title}</h2>
      <dl className="mb-6 mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-body">
        {lines
          .filter(([, n]) => n > 0)
          .map(([name, n]) => (
            <div key={name} className="contents">
              <dt className="text-right text-slate-600 dark:text-slate-400">{name}</dt>
              <dd className="text-left tabular-nums">{n}</dd>
            </div>
          ))}
      </dl>
      <div className="flex flex-col items-center gap-3">
        {pane.newDocumentPlace && list.lists ? (
          <NewDocumentButton place={pane.newDocumentPlace} />
        ) : null}
      </div>
    </div>
  );
}
