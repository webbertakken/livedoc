'use client';

// Properties' Additional metadata (docs/specs/035-pdf-documents/document-tools.md "Additional metadata"): a closed
// disclosure last on Description; opened, the stored file's XMP is read once and shown as a read-only tree, a branch a
// schema, each property by name, arrays and structures as branches of their own. Native disclosures give the keyboard
// and the screen reader their reach.
import { useState } from 'react';
import type { PdfXmpRead, XmpNode } from '@livedoc/pdf-documents';
import { PDF_PROPERTIES_TABS_COPY as COPY } from '@/lib/pdf-document/pdf-properties-tabs';
import { useReadOnce, Waiting } from './PdfPropertiesTabs';

const SUMMARY =
  'cursor-pointer rounded-control outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus)';

export function PdfXmpDisclosure({ read }: { read: () => Promise<PdfXmpRead | null> }) {
  const [opened, setOpened] = useState(false);
  return (
    <details
      className="mt-4 text-body"
      data-pdf-properties-xmp=""
      onToggle={(event) => {
        if (event.currentTarget.open) setOpened(true);
      }}
    >
      <summary className={`${SUMMARY} font-medium`}>{COPY.xmp}</summary>
      {opened ? <XmpRead read={read} /> : null}
    </details>
  );
}

function XmpRead({ read }: { read: () => Promise<PdfXmpRead | null> }) {
  const state = useReadOnce(read, 'xmp');
  if (state.phase !== 'ready') return <Waiting state={state} />;
  const xmp = state.read;
  if (xmp.state !== 'read')
    return (
      <p className="mt-1 text-(--office-muted)">
        {xmp.state === 'none' ? COPY.xmpNone : COPY.xmpUnreadable}
      </p>
    );
  const { schemas, cut } = xmp.tree;
  return (
    <div className="mt-1 grid gap-1" data-pdf-properties-xmp-tree="">
      {schemas.length === 0 ? <p className="text-(--office-muted)">{COPY.xmpEmpty}</p> : null}
      {schemas.map(({ prefix, uri, properties }) => (
        <details key={uri} className="pl-1">
          <summary className={SUMMARY}>{prefix ? `${prefix} (${uri})` : uri}</summary>
          <Branch nodes={properties} />
        </details>
      ))}
      {cut ? <p className="text-supporting text-(--office-muted)">{COPY.xmpCut}</p> : null}
    </div>
  );
}

function Branch({ nodes }: { nodes: readonly XmpNode[] }) {
  if (nodes.length === 0) return <p className="pl-4 text-(--office-muted)">{COPY.xmpEmpty}</p>;
  return (
    <ul className="grid gap-0.5 pl-4">
      {nodes.map((node, at) => (
        // Names repeat across a structure's items; the place keeps each one apart.
        <li key={`${at}:${node.name}`} className="min-w-0 break-words">
          {'value' in node ? (
            <>
              <span className="text-(--office-muted)">{node.name}</span> {node.value}
            </>
          ) : (
            <details>
              <summary className={SUMMARY}>{node.name}</summary>
              <Branch nodes={node.children} />
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}
