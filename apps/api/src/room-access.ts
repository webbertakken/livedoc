// Which realtime sessions an access change ends (docs/specs/015-api/api.md "Access changes end
// the sessions they affect"). Pure, so every rule is tested without a socket; the room applies it
// to each session when the api calls its internal `POST /close-sessions`.
//
// The room holds no account id, so it matches only on what a session already carries:
//   - `share-code`: every session a share code admitted, with the code itself or with a ticket a
//     share-code visitor minted. A share password was set, so each must meet the gate again.
//     The owner and team members carry no code and stay.
//   - `person`: one person's sessions, by the per-document person tag (person-tag.ts) of a signed-in page or the
//     adder key (adder-key.ts) that every other way in carries too, an API token's among them. A member left or was
//     removed from the document's team.
//   - `people`: every session without a share code whose person is not among those named, which are all who may
//     open the document without a link now. It left its team, went to another, or the team is gone. The sessions
//     that stay learn whether they are the owner's now.
//   - `workbench`: the sockets one workbench pairing opened (docs/specs/013-workspace/workbench-embeds.md). The
//     pairing was removed or its token revoked; they close with WORKBENCH_ENDED_CLOSE.

import { ADDER_KEY_LENGTH } from '@livedoc/document';

// How a person is known in one document's room: never by an account id.
export type PersonKeys = { personTag: string; adderKey: string };
export type AdmittedPerson = PersonKeys & { owner: boolean };

export type AccessCloseMatch =
  | { match: 'share-code' }
  | ({ match: 'person' } & PersonKeys)
  | { match: 'people'; people: AdmittedPerson[] }
  | { match: 'workbench'; pairingId: string };

type SessionAccess = {
  shareCode?: string | null;
  personTag?: string | null;
  adderKey?: string | null;
  workbenchPairing?: string | null;
};

// A person tag is a SHA-256 hex digest (person-tag.ts).
const PERSON_TAG = /^[0-9a-f]{64}$/;
// The first characters of such a digest (adder-key.ts).
const ADDER_KEY = new RegExp(`^[0-9a-f]{${ADDER_KEY_LENGTH}}$`);
// A workbench pairing id is a UUID (crypto.randomUUID).
const PAIRING_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function personKeysOf(value: unknown): PersonKeys | null {
  if (!value || typeof value !== 'object') return null;
  const { personTag, adderKey } = value as { personTag?: unknown; adderKey?: unknown };
  if (typeof personTag !== 'string' || !PERSON_TAG.test(personTag)) return null;
  if (typeof adderKey !== 'string' || !ADDER_KEY.test(adderKey)) return null;
  return { personTag, adderKey };
}

// All of them, or null: a list with one unreadable name would close that person's session.
function admittedPeopleOf(value: unknown): AdmittedPerson[] | null {
  if (!Array.isArray(value)) return null;
  const people = value.flatMap((each: unknown) => {
    const keys = personKeysOf(each);
    return keys ? [{ ...keys, owner: (each as { owner?: unknown }).owner === true }] : [];
  });
  return people.length === value.length ? people : null;
}

// The match a request body names, or null when it names none the room knows.
export function parseAccessCloseMatch(body: unknown): AccessCloseMatch | null {
  if (!body || typeof body !== 'object') return null;
  const { match, people, pairingId } = body as {
    match?: unknown;
    people?: unknown;
    pairingId?: unknown;
  };
  if (match === 'share-code') return { match };
  if (match === 'person') {
    const keys = personKeysOf(body);
    return keys && { match, ...keys };
  }
  if (match === 'people') {
    const admitted = admittedPeopleOf(people);
    return admitted && { match, people: admitted };
  }
  if (match === 'workbench' && typeof pairingId === 'string' && PAIRING_ID.test(pairingId)) {
    return { match, pairingId };
  }
  return null;
}

const isPerson = (session: SessionAccess, keys: PersonKeys): boolean =>
  session.personTag === keys.personTag || session.adderKey === keys.adderKey;

/** Which of the people who may open the document without a link this session is; undefined for a link's session. */
export function admittedPersonOf(
  session: SessionAccess | null,
  people: readonly AdmittedPerson[],
): AdmittedPerson | undefined {
  if (!session || session.shareCode) return undefined;
  return people.find((person) => isPerson(session, person));
}

export function sessionMatchesAccessClose(
  session: SessionAccess | null,
  close: AccessCloseMatch,
): boolean {
  if (!session) return false;
  if (close.match === 'share-code') return !!session.shareCode;
  if (close.match === 'workbench')
    return !!session.workbenchPairing && session.workbenchPairing === close.pairingId;
  if (close.match === 'people')
    return !session.shareCode && !admittedPersonOf(session, close.people);
  return !session.shareCode && isPerson(session, close);
}
