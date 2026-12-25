'use client';

// What every drawn design reads beside the Explorer's own state (docs/specs/013-workspace/explorer-designs.md "One
// list, not three"): Home's read, kept for the whole visit, so a row can say what other people did to its document
// and a design can keep the documents used most at hand.
import { createContext, use, useMemo, type ReactNode } from 'react';
import type { HomeGroup } from '@livedoc/api-schema';
import { markExplorerSettled } from '../../explorer-settled';
import { useExplorer } from '../../ExplorerContext';
import { peopleList, verbList } from '../../home/home-copy';
import type { JumpBackInItem } from '../../home/home-model';
import { useHome } from '../../home/useHome';
import { useEffect } from 'react';

/** What other people did to a document lately. */
export type OthersActivity = {
  people: HomeGroup['people'];
  /** "Priya commented and edited". */
  sentence: string;
  /** The latest words worth quoting: a comment, or an action's name. */
  quote: string | null;
  at: number;
  /** Newer than the person's last look. */
  isNew: boolean;
};

type DesignData = {
  status: 'loading' | 'ready' | 'error';
  activityOf: (documentId: string) => OthersActivity | undefined;
  /** Everything that happened lately to a document, the person's own work included, newest first. */
  historyOf: (documentId: string) => readonly HomeGroup[];
  atHand: readonly JumpBackInItem[];
  /** Everything the read holds to reach for, each with how much and how lately it was used. */
  withinReach: readonly JumpBackInItem[];
  retry: () => void;
};

const DesignDataContext = createContext<DesignData | null>(null);

export function useDesignData(): DesignData {
  const data = use(DesignDataContext);
  if (!data) throw new Error('useDesignData outside DesignDataProvider');
  return data;
}

function othersIn(group: HomeGroup, lastSeenAt: number | undefined): OthersActivity | null {
  const you = new Set(group.people.filter((p) => p.you).map((p) => p.id));
  const actions = group.actions.filter((a) => !you.has(a.personId));
  const latest = actions[0];
  if (!latest) return null;
  const people = group.people.filter((p) => !p.you);
  const verbs = group.verbs
    .map(({ verb }) => ({ verb, count: actions.filter((a) => a.verb === verb).length }))
    .filter(({ count }) => count > 0);
  return {
    people,
    sentence: `${peopleList(people)} ${verbList(verbs)}`,
    quote: actions.find((a) => a.detail && a.verb !== 'shared')?.detail ?? null,
    at: latest.occurredAt,
    isNew: lastSeenAt !== undefined && latest.occurredAt > lastSeenAt,
  };
}

export function DesignDataProvider({ children }: { children: ReactNode }) {
  const { ownerId, timelineUnread } = useExplorer();
  const home = useHome(ownerId, timelineUnread.clear);
  const { status, jumpBackIn, withinReach, recentActivity, lastSeenAt, retry } = home;
  useEffect(() => {
    if (status !== 'loading') markExplorerSettled();
  }, [status]);
  const value = useMemo<DesignData>(() => {
    const others = new Map<string, OthersActivity>();
    const history = new Map<string, HomeGroup[]>();
    for (const group of recentActivity) {
      const groups = history.get(group.documentId);
      if (groups) groups.push(group);
      else history.set(group.documentId, [group]);
      if (others.has(group.documentId)) continue;
      const found = othersIn(group, lastSeenAt);
      if (found) others.set(group.documentId, found);
    }
    return {
      status,
      activityOf: (id) => others.get(id),
      historyOf: (id) => history.get(id) ?? [],
      atHand: [...jumpBackIn.mostUsed, ...jumpBackIn.recent],
      withinReach: [...withinReach.mostUsed, ...withinReach.recent],
      retry,
    };
  }, [status, jumpBackIn, withinReach, recentActivity, lastSeenAt, retry]);
  return <DesignDataContext value={value}>{children}</DesignDataContext>;
}
