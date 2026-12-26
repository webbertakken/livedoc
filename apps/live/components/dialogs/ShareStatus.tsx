import type { SharedTabReach } from '@livedoc/api-schema';
import { reachException, reachLines } from '@/lib/shared-tabs-reach';

// The Share dialog's status line (docs/specs/007-editor/live-app.md "Layout, top to bottom"): the
// document's exposure in one phrase, with a dot that is slate while only the
// owner can get in, and emerald once any pass is live or it sits in a team library. Under it, each tab
// that somebody else can open in another of the owner's documents.
export function ShareStatus({
  passes,
  password,
  team = false,
  reach = [],
}: {
  passes: number;
  password: boolean;
  // In a team library: every member can open it, so it is never "only you" (docs/specs/013-workspace/
  // team-shared-documents.md).
  team?: boolean;
  // Where somebody else can open one of its tabs (docs/specs/006-document/tab-document-many-to-many.md "Who else can
  // open a tab").
  reach?: readonly SharedTabReach[];
}) {
  const open = passes > 0 || team;
  const holders = passes === 1 ? 'the pass' : `one of the ${passes} passes`;
  const withPassword = password ? ', with the password' : '';
  const text = team
    ? passes > 0
      ? `Shared: every member of the team can open it, and anyone holding ${holders} can get in${withPassword}.`
      : 'Team: every member of the team can open it.'
    : open
      ? `Shared: anyone holding ${holders} can get in${withPassword}.`
      : `Private: only you can open it${reachException(reach)}.`;
  const dot = open ? 'bg-emerald-500' : 'bg-slate-400';
  return (
    <span className="flex flex-col gap-1" role="status">
      <span className="inline-flex items-center gap-2">
        <span aria-hidden className="relative flex h-2 w-2 shrink-0">
          {open ? (
            <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400 opacity-60" />
          ) : null}
          <span className={`relative h-2 w-2 rounded-full ${dot}`} />
        </span>
        {text}
      </span>
      {reachLines(reach).map((line) => (
        <span key={line} className="pl-4 break-words">
          {line}
        </span>
      ))}
    </span>
  );
}
