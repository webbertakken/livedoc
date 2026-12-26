'use client';

// A document's facts beside its picture (docs/specs/013-workspace/explorer-designs.md "Columns"): where it is, when it
// changed and by whom, how it was made, what is in it, its tags, and what happened to it lately.
import type { ReactNode } from 'react';
import { DocumentRowTags } from '@/components/tags/DocumentRowTags';
import { useRelativeNow } from '@/lib/relative-time';
import { actionDetail, personName, VERB_PHRASES } from '../../home/home-copy';
import { SHARED_CHIP, type PaneDocument } from '../../pane-document';
import { useDesignData } from './DesignData';
import { changedLine, contentsLine, generatedBy } from './facts';
import { usePlaceOf } from './places';
import { touchedLabel } from './time-groups';

const LATELY = 4;

export function DocumentFacts({ document: doc }: { document: PaneDocument }) {
  const now = useRelativeNow();
  const place = usePlaceOf()(doc);
  const { activityOf, historyOf } = useDesignData();
  const maker = generatedBy(doc);
  const contents = contentsLine(doc);
  const lately = historyOf(doc.id)
    .flatMap((group) => group.actions.map((action) => ({ group, action })))
    .slice(0, LATELY);
  return (
    <>
      <dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-body">
        <Fact name="Where">
          <button
            type="button"
            onClick={place.open}
            className="max-w-full truncate rounded-control text-left text-brand-700 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-brand-500 dark:text-brand-300"
          >
            {place.label}
          </button>
        </Fact>
        <Fact name="Changed">
          {changedLine(doc, activityOf(doc.id), now).replace(/^Changed /, '')}
        </Fact>
        {doc.createdAt ? (
          <Fact name="Made">
            {touchedLabel(doc.createdAt, now)}
            {maker ? `, by ${maker}` : ''}
          </Fact>
        ) : null}
        {contents ? <Fact name="Holds">{contents}</Fact> : null}
        {doc.shared ? <Fact name="Your role">{SHARED_CHIP[doc.shared.role]}</Fact> : null}
      </dl>
      <div className="mt-3 empty:hidden">
        <DocumentRowTags documentId={doc.id} line />
      </div>
      {lately.length > 0 ? (
        <section aria-label="Lately" className="mt-6">
          <h3 className="mb-2 text-supporting text-slate-600 dark:text-slate-400">Lately</h3>
          <ul className="flex flex-col gap-2">
            {lately.map(({ group, action }) => {
              const person = group.people.find((p) => p.id === action.personId);
              const detail = actionDetail(action);
              return (
                <li key={action.id} className="flex items-baseline gap-2 text-body">
                  <span className="min-w-0 flex-1">
                    {personName(person)} {VERB_PHRASES[action.verb]}
                    {detail ? (
                      <span className="block truncate text-supporting text-slate-600 dark:text-slate-400">
                        {detail}
                      </span>
                    ) : null}
                  </span>
                  <time
                    dateTime={new Date(action.occurredAt).toISOString()}
                    className="shrink-0 text-supporting tabular-nums text-slate-600 dark:text-slate-400"
                  >
                    {touchedLabel(action.occurredAt, now)}
                  </time>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </>
  );
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-slate-600 dark:text-slate-400">{name}</dt>
      <dd className="min-w-0 text-slate-900 dark:text-slate-50">{children}</dd>
    </>
  );
}
