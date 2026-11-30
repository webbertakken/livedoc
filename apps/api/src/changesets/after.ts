import type { Tab } from '@livedoc/document';
import { hasNewComments } from '../comments';
import { emailEnabled } from '../email/client';
import { notifyNewComment } from '../email/notifications';
import { reportServerEvent } from '../server-telemetry';
import { recordTabSave } from '../timeline';
import type { DocumentDTO, DocumentEnv } from '../types';
import type { FrontDoor } from './front-door';
import type { Author } from './write';

// What follows a written changeset, off the response path (docs/specs/024-agents/agent-changesets.md step
// 11): the Timeline and the new-comment email exactly as a
// save does, with the author as the actor (CS29), and the Agent telemetry for a token's changeset.
// Never for a dry run (CS12).

type AgentAction = 'Applied' | 'Conflicted' | 'Held' | 'Reverted';

// One literal emit per action, so the telemetry dashboard's emitter scan can see each event.
function telemetry(env: DocumentEnv, action: AgentAction, frontDoor: FrontDoor): Promise<void> {
  switch (action) {
    case 'Applied':
      return reportServerEvent(env, 'Agent', 'Applied', frontDoor);
    case 'Conflicted':
      return reportServerEvent(env, 'Agent', 'Conflicted', frontDoor);
    case 'Held':
      return reportServerEvent(env, 'Agent', 'Held', frontDoor);
    case 'Reverted':
      return reportServerEvent(env, 'Agent', 'Reverted', frontDoor);
  }
}

async function run(
  env: DocumentEnv,
  w: {
    document: DocumentDTO;
    author: Author;
    next: Tab;
    stored: Tab | null;
    agent: boolean;
    frontDoor: FrontDoor;
    action: 'Applied' | 'Reverted';
  },
): Promise<void> {
  const previous = w.stored?.elements ?? [];
  const work: Promise<unknown>[] = [
    recordTabSave(
      env,
      w.document,
      w.author.id,
      w.next.elements,
      previous,
      // Only a token makes a changeset an agent's: its writes carry the Automation label.
      w.agent ? 'automation' : 'person',
    ),
  ];
  if (
    emailEnabled(env) &&
    w.author.id !== w.document.ownerId &&
    hasNewComments(w.next.elements, previous, w.author.id)
  ) {
    work.push(
      notifyNewComment(
        env,
        { id: w.document.id, ownerId: w.document.ownerId, name: w.document.name },
        w.author.name,
      ),
    );
  }
  if (w.agent) work.push(telemetry(env, w.action, w.frontDoor));
  const settled = await Promise.allSettled(work);
  for (const s of settled) {
    if (s.status === 'rejected') {
      console.warn('[changeset] after-work failed', {
        documentId: w.document.id,
        error: String(s.reason),
      });
    }
  }
}

export const afterChangeset = { run, telemetry };
