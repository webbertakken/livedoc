'use client';

// One Recent Activity entry (docs/specs/013-workspace/explorer-home.md "Recent Activity"). A group
// with one person shows that person's actions (the reader's as You, an agent's with the Automation label), each a link that opens the document. A group with
// several people collapses into one summary: a disclosure button whose sentence names everyone
// and everything, expanding (collapsed by default, never remembered) to every action, newest first.

import { useId, useState } from 'react';
import type { HomeAction, HomeGroup } from '@livedoc/api-schema';
import { track } from '@/lib/telemetry';
import {
  actionDetail,
  actionPhrase,
  clockTime,
  HOME_COPY,
  locationLabel,
  personName,
  summarySentence,
  updatesLabel,
  VERB_PHRASES,
} from '@/app/explorer/home/home-copy';
import { homeDocumentHref } from '@/app/explorer/home/home-model';
import { AvatarStack, HomeAvatar } from './HomeAvatar';
import { ChevronGlyph, VerbGlyph } from './home-icons';
import { FOCUS_RING, MUTED, ROW } from './home-styles';
import { SOLID_BRAND_DARK } from '@livedoc/ui';

/** Newer than the person's last look: the Timeline card's New pill, words not colour. */
function NewPill() {
  return (
    <span
      className={`mr-1 inline-flex items-center rounded-full bg-brand-700 px-2 align-[1px] text-supporting text-white ${SOLID_BRAND_DARK}`}
    >
      <span className="text-optical-line">New</span>
    </span>
  );
}

/** An agent's action, after its person's name: the word, never colour alone (explorer-home.md "Automation speaks for
 *  its person"). */
export function AutomationLabel() {
  return (
    <span
      data-automation-label=""
      className="ml-1.5 inline-flex items-center rounded-full border border-slate-300 px-2 align-[1px] text-supporting text-slate-600 dark:border-slate-600 dark:text-slate-300"
    >
      <span className="text-optical-line">{HOME_COPY.automation}</span>
    </span>
  );
}

const openFromFeed = () => track('Home', 'Selected', 'WhatHappened');

/** One person's action: who, what, which document, where it lives, when. */
export function ActionEntry({
  group,
  action,
  isNew,
}: {
  group: HomeGroup;
  action: HomeAction;
  isNew: boolean;
}) {
  const person = group.people.find((p) => p.id === action.personId);
  const detail = actionDetail(action);
  return (
    <li>
      <a
        href={homeDocumentHref(group)}
        onClick={openFromFeed}
        className={`flex items-start gap-3 ${ROW} ${FOCUS_RING}`}
      >
        <HomeAvatar person={person} size={28} />
        <span className="min-w-0 flex-1">
          <span className="block text-body text-slate-700 dark:text-slate-300">
            <strong className="font-normal text-slate-900 dark:text-slate-100">
              {personName(person)}
            </strong>
            {action.automation ? <AutomationLabel /> : null} {actionPhrase(action.verb)}{' '}
            <strong className="font-normal text-slate-900 dark:text-slate-100">{group.name}</strong>
          </span>
          {detail ? (
            <span className={`mt-0.5 block truncate text-supporting ${MUTED}`}>{detail}</span>
          ) : null}
          <span className={`mt-0.5 block text-supporting ${MUTED}`}>
            {isNew ? <NewPill /> : null}
            {locationLabel(group)} ·{' '}
            <time dateTime={new Date(action.occurredAt).toISOString()} className="tabular-nums">
              {clockTime(action.occurredAt)}
            </time>
          </span>
        </span>
      </a>
    </li>
  );
}

/** Several people's actions on one document in one day: a summary that expands. */
export function SummaryEntry({ group, isNew }: { group: HomeGroup; isNew: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const sentence = summarySentence(group);
  return (
    <li>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={listId}
        onClick={() => {
          if (!expanded) track('Home', 'Opened', 'Group');
          setExpanded(!expanded);
        }}
        className={`flex w-full items-start gap-3 text-left ${ROW} ${FOCUS_RING}`}
      >
        <AvatarStack people={group.people} size={24} />
        <span className="min-w-0 flex-1">
          <span className="block text-body text-slate-700 dark:text-slate-300">
            <strong className="font-normal text-slate-900 dark:text-slate-100">
              {sentence.people}
            </strong>{' '}
            {sentence.verbs}
            {sentence.preposition ? ` ${sentence.preposition}` : ''}{' '}
            <strong className="font-normal text-slate-900 dark:text-slate-100">
              {sentence.document}
            </strong>
          </span>
          <span className={`mt-0.5 block text-supporting ${MUTED}`}>
            {isNew ? <NewPill /> : null}
            {locationLabel(group)} · {updatesLabel(group.total)} ·{' '}
            <time dateTime={new Date(group.latestAt).toISOString()} className="tabular-nums">
              {clockTime(group.latestAt)}
            </time>
          </span>
        </span>
        <span
          aria-hidden
          className={`mt-0.5 shrink-0 ${MUTED} motion-safe:transition-transform ${expanded ? 'rotate-180' : ''}`}
        >
          <ChevronGlyph />
        </span>
      </button>
      <ul id={listId} hidden={!expanded} className="ml-9 mt-1 flex flex-col gap-0.5">
        {expanded
          ? group.actions.map((action) => {
              const person = group.people.find((p) => p.id === action.personId);
              return (
                <li key={action.id}>
                  <a
                    href={homeDocumentHref(group)}
                    onClick={openFromFeed}
                    aria-label={`${personName(person)}${action.automation ? ` (${HOME_COPY.automation})` : ''} ${VERB_PHRASES[action.verb]}, ${group.name}, ${clockTime(action.occurredAt)}`}
                    className={`flex min-h-row items-center gap-2 rounded-control px-2 py-1 text-body transition hover:bg-slate-100 dark:hover:bg-slate-800/70 ${FOCUS_RING}`}
                  >
                    <HomeAvatar person={person} size={20} />
                    <span className="min-w-0 flex-1 truncate text-slate-700 dark:text-slate-300">
                      <strong className="font-normal text-slate-900 dark:text-slate-100">
                        {personName(person)}
                      </strong>
                      {action.automation ? <AutomationLabel /> : null} {VERB_PHRASES[action.verb]}
                    </span>
                    <span aria-hidden className={MUTED}>
                      <VerbGlyph verb={action.verb} />
                    </span>
                    <time
                      dateTime={new Date(action.occurredAt).toISOString()}
                      className={`shrink-0 text-supporting tabular-nums ${MUTED}`}
                    >
                      {clockTime(action.occurredAt)}
                    </time>
                  </a>
                </li>
              );
            })
          : null}
      </ul>
    </li>
  );
}
