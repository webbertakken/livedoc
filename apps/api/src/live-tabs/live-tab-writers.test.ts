import { describe, expect, it, vi } from 'vitest';
import { base64OfBytes, Body, LiveThreads, TextDocumentState } from '@livedoc/text-documents';
import type { AccessLevel } from '@livedoc/api-schema';
import { sqliteD1 } from '../test-sqlite-d1';
import { makeTestRouteContext } from '../routes/test-route-context';
import { handleDocuments } from '../routes/documents';
import { PDF_LIVE_TAB } from '../pdf-documents/pdf-live-tab';
import { PDF_VERSION_TABLES } from '../pdf-documents/pdf-terms';
import { TEXT_DOCUMENT_VERSIONED } from '../text-documents/text-document-versions';
import { TEXT_DOCUMENT_LIVE_TAB } from '../text-documents/text-document-live-tab';
import { appendLiveTabUpdate, compactLiveTab, storedUpdates } from './live-tab-store';
import { RoomLiveTabVersions } from '../live-versions/room-live-tab-versions';
import { RoomLiveTabs, type LiveTabSender, type RoomLiveTabHooks } from './room-live-tabs';

// docs/specs/006-document/kinds-outside-the-canvas.md "Whose id a change is under": a client id belongs to whoever
// brought it, and a change the room holds otherwise is never passed over in silence.

const EDITOR = 1111;
const TYPED = 'we pay 12,000 euro on 5 January, not a day later';

const socket = (name: string) => ({ name }) as unknown as WebSocket;

/** A document's room over one database: made again, it has slept and remembers nothing. */
async function roomsOf() {
  const db = sqliteD1();
  await handleDocuments(
    makeTestRouteContext('POST', '/api/documents', {
      env: db.env,
      owner: 'owner',
      body: {
        id: 'D',
        name: 'D',
        tabs: [{ id: 't1', name: 'T', kind: 'text-document', elements: [] }],
      },
    }),
  );
  const gone = new Set<WebSocket>();
  // `gathers`: an Editor's updates are kept a moment before they are stored, as the room does.
  const wake = ({
    gathers = false,
    saysWhoIsHere = true,
    stored,
  }: { gathers?: boolean; saysWhoIsHere?: boolean; stored?: RoomLiveTabHooks['stored'] } = {}) => {
    const sequence = vi.fn((..._: unknown[]) => 7);
    const sendTo = vi.fn();
    const room = new RoomLiveTabs(TEXT_DOCUMENT_LIVE_TAB, {
      env: db.env,
      enqueue: (step) => step(),
      sequence,
      sendTo,
      position: () => ({ epoch: 'e', seq: 0 }),
      ...(stored ? { stored } : {}),
      // Its timer never goes off: a test stores what was gathered itself.
      ...(gathers
        ? { gathering: { enqueue: (step) => step(), after: () => () => undefined } }
        : {}),
      ...(saysWhoIsHere ? { isHere: (ws) => !gone.has(ws) } : {}),
    });
    return { room, sequence, sendTo };
  };
  const text = async () =>
    TextDocumentState.paragraphs(
      TextDocumentState.load(await storedUpdates(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1')),
    ).map((p) => p.text);
  return { db, wake, text, leaves: (ws: WebSocket) => gone.add(ws) };
}

const sender = (
  ws: WebSocket,
  adderKey: string | null,
  level: AccessLevel = 'edit',
): LiveTabSender => ({ ws, presenceId: `p-${adderKey}`, documentId: 'D', level, adderKey });

const frame = (update: Uint8Array) => ({
  kind: 'text-document',
  tabId: 't1',
  update: base64OfBytes(update),
});

// Names the op it answers, so its sender knows which of its changes to make again.
const taken = (ref: number) => ({
  kind: 'op',
  from: 'system',
  op: { kind: 'text-document-refused', tabId: 't1', name: 'change_id_taken', client: EDITOR, ref },
});

type LivePage = ReturnType<typeof TextDocumentState.load>;
type LiveRun = Parameters<typeof LiveThreads.anchorFor>[0] & {
  length: number;
  insert: (at: number, text: string) => void;
};

const vectorOf = (doc: LivePage) => TextDocumentState.stateVectorOf(TextDocumentState.encode(doc));
const beyond = (doc: LivePage, vector: Uint8Array) =>
  TextDocumentState.since(TextDocumentState.encode(doc), vector);

/** A page holding `updates`, writing under `client`. */
function page(updates: readonly Uint8Array[], client: number) {
  const doc = TextDocumentState.load(updates);
  doc.clientID = client;
  const since = (change: () => void) => {
    const before = vectorOf(doc);
    change();
    return beyond(doc, before);
  };
  const run = () =>
    (doc.getXmlFragment('body').get(0) as unknown as { get: (at: number) => unknown }).get(
      0,
    ) as LiveRun;
  return {
    doc,
    types: (text: string) => since(() => run().insert(run().length, text)),
    comments: (id: string, key: string) =>
      since(() =>
        LiveThreads.begin(
          doc,
          {
            id,
            tab: 't.0',
            ...LiveThreads.anchorFor(run(), 0, 5),
            quote: 'Offer',
            comment: {
              id: `${id}1`,
              text: 'fine',
              at: 1,
              author: { key, name: 'P', colour: '#0284c7' },
            },
          },
          'me',
        ),
      ),
  };
}

/** "Offer: ", written by the Editor under EDITOR and stored. */
async function offered() {
  const rooms = await roomsOf();
  const editor = page([], EDITOR);
  const here = socket('editor');
  const first = rooms.wake();
  const begun = vectorOf(editor.doc);
  TextDocumentState.replaceBody(editor.doc, Body.of('Offer: '));
  const opening = beyond(editor.doc, begun);
  expect(await first.room.accept(sender(here, 'k-ed'), frame(opening), 1)).toBe(true);
  const stored = () => storedUpdates(rooms.db.env, TEXT_DOCUMENT_LIVE_TAB, 't1');
  return { ...rooms, editor, here, first, stored };
}

describe('whose id a change is under', () => {
  it('refuses a comment under an Editor’s id by name, and keeps what the Editor types', async () => {
    const { editor, here, first, stored, text } = await offered();
    const { room, sendTo, sequence } = first;
    const forged = page(await stored(), EDITOR).comments('ada', 'k-ada');
    const typed = editor.types(TYPED);
    const other = socket('commenter');
    sequence.mockClear();

    expect(await room.accept(sender(other, 'k-ada', 'participate'), frame(forged), 2)).toBe(false);
    expect(sequence).not.toHaveBeenCalled();
    expect(sendTo).toHaveBeenLastCalledWith(other, taken(2));
    expect(await room.accept(sender(here, 'k-ed'), frame(typed), 3)).toBe(true);
    expect(await text()).toEqual([`Offer: ${TYPED}`]);
  });

  it('refuses it while the Editor is away, and in a room that slept in between', async () => {
    const { editor, here, stored, text, wake, leaves } = await offered();
    leaves(here);
    const typed = editor.types(TYPED);
    const forged = page(await stored(), EDITOR).comments('ada', 'k-ada');

    const woken = wake();
    const commenter = sender(socket('commenter'), 'k-ada', 'participate');
    expect(await woken.room.accept(commenter, frame(forged), 2)).toBe(false);
    // Back on a new socket, the same page and the same id.
    expect(await wake().room.accept(sender(socket('back'), 'k-ed'), frame(typed), 3)).toBe(true);
    expect(await text()).toEqual([`Offer: ${TYPED}`]);
  });

  it('refuses another Editor’s change under the id of one who is writing', async () => {
    const { here, first, stored, editor, text } = await offered();
    const forged = page(await stored(), EDITOR).types('nothing');
    const other = socket('other');
    expect(await first.room.accept(sender(other, 'k-two'), frame(forged), 2)).toBe(false);
    expect(first.sendTo).toHaveBeenLastCalledWith(other, taken(2));
    expect(await first.room.accept(sender(here, 'k-ed'), frame(editor.types(TYPED)), 3)).toBe(true);
    expect(await text()).toEqual([`Offer: ${TYPED}`]);
  });

  it('refuses a deletion, under another’s id, of what is not written yet', async () => {
    const { first, stored } = await offered();
    const later = page(await stored(), EDITOR);
    later.types('abc');
    const before = vectorOf(later.doc);
    TextDocumentState.replaceBody(later.doc, Body.of('Offer: '));
    const deletion = beyond(later.doc, before);
    expect(await first.room.accept(sender(socket('o'), 'k-two'), frame(deletion), 2)).toBe(false);
  });

  it('takes a comment under an id of its own, and the next one of the same page', async () => {
    const { first, stored, wake } = await offered();
    const theirs = page(await stored(), 2222);
    const commenter = sender(socket('commenter'), 'k-ada', 'participate');
    expect(await first.room.accept(commenter, frame(theirs.comments('ada', 'k-ada')), 2)).toBe(
      true,
    );
    // Reconnected, the room asleep in between.
    const back = sender(socket('again'), 'k-ada', 'participate');
    expect(await wake().room.accept(back, frame(theirs.comments('bee', 'k-ada')), 3)).toBe(true);
  });

  it('gives a Participant no id the state holds and nobody is known to own', async () => {
    const { db, wake, stored } = await offered();
    db.sql.prepare('DELETE FROM text_document_clients').run();
    const forged = page(await stored(), EDITOR).comments('ada', 'k-ada');
    const commenter = sender(socket('commenter'), 'k-ada', 'participate');
    expect(await wake().room.accept(commenter, frame(forged), 2)).toBe(false);
  });

  it('takes an Editor’s own next change under an id nobody is known to own', async () => {
    const { db, wake, editor, text } = await offered();
    db.sql.prepare('DELETE FROM text_document_clients').run();
    const back = sender(socket('back'), 'k-ed');
    expect(await wake().room.accept(back, frame(editor.types(TYPED)), 2)).toBe(true);
    expect(await text()).toEqual([`Offer: ${TYPED}`]);
  });
});

describe('a change the room holds otherwise', () => {
  it('is refused by name when an Editor away was written over under their id', async () => {
    const { editor, here, wake, stored, text, leaves } = await offered();
    leaves(here);
    const typed = editor.types(TYPED);
    // An Editor may hand in what the room lacks of somebody who is not here, so this one lands.
    const forged = page(await stored(), EDITOR).types('nothing');
    const { room, sendTo } = wake();
    const warn = vi.spyOn(console, 'warn');
    expect(await room.accept(sender(socket('other'), 'k-two'), frame(forged), 2)).toBe(true);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('[text-document] author-conflict'));
    warn.mockRestore();
    const back = socket('back');
    expect(await room.accept(sender(back, 'k-ed'), frame(typed), 3)).toBe(false);
    expect(sendTo).toHaveBeenLastCalledWith(back, taken(3));
    // What the page had on its way under the same id does not land behind the other content either.
    expect(await room.accept(sender(back, 'k-ed'), frame(editor.types('!')), 4)).toBe(false);
    const pasted = { adderKey: 'k-ed' };
    expect(await room.acceptPosted('D', 't1', editor.types('?'), pasted)).toBe('id-taken');
    expect(await text()).toEqual(['Offer: nothing']);
  });

  it('is told from one it holds just so: a resend is confirmed, compaction in between or not', async () => {
    const { db, editor, here, first, wake, text } = await offered();
    const start = vectorOf(editor.doc);
    const typed = editor.types('we pay 😀');
    expect(await first.room.accept(sender(here, 'k-ed'), frame(typed), 2)).toBe(true);
    await compactLiveTab(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1');
    editor.types(' soon');
    // The catch-up of a page that never heard the confirmation: what was stored and what was not, in one.
    const again = beyond(editor.doc, start);
    expect(await wake().room.accept(sender(socket('b'), 'k-ed'), frame(again), 3)).toBe(true);
    expect(await text()).toEqual(['Offer: we pay 😀 soon']);
  });
});

// live-editing-and-storage.md "Thinning": the room no longer holds every word, so a resend of one is read by its place.
describe('a change whose words the room has thinned away', () => {
  const THINNED = {
    ...TEXT_DOCUMENT_LIVE_TAB,
    thinning: { ...TEXT_DOCUMENT_LIVE_TAB.thinning!, fromBytes: 0 },
  };

  it('is confirmed when its page sends it again', async () => {
    const { db, editor, here, first, wake, text } = await offered();
    const start = vectorOf(editor.doc);
    expect(await first.room.accept(sender(here, 'k-ed'), frame(editor.types(TYPED)), 2)).toBe(true);
    const before = vectorOf(editor.doc);
    TextDocumentState.replaceBody(editor.doc, Body.of('Offer: none'));
    const rewritten = beyond(editor.doc, before);
    expect(await first.room.accept(sender(here, 'k-ed'), frame(rewritten), 3)).toBe(true);
    await compactLiveTab(db.env, THINNED, 't1');
    await compactLiveTab(db.env, THINNED, 't1');
    const state = await storedUpdates(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1');
    expect(new TextDecoder().decode(state[0])).not.toContain(TYPED);

    // The catch-up of a page that never heard the confirmation.
    const again = beyond(editor.doc, start);
    expect(await wake().room.accept(sender(socket('b'), 'k-ed'), frame(again), 4)).toBe(true);
    expect(await text()).toEqual(['Offer: none']);
  });
});

describe('what honest people send', () => {
  it('takes two tabs of one Editor, each sending along what the other wrote', async () => {
    const { editor, here, first, stored, text } = await offered();
    const second = page(await stored(), 3333);
    const other = socket('second-tab');
    expect(await first.room.accept(sender(other, 'k-ed'), frame(second.types('A')), 2)).toBe(true);
    // Written in the first tab, handed in by the second.
    const typed = editor.types('B');
    expect(await first.room.accept(sender(other, 'k-ed'), frame(typed), 3)).toBe(true);
    expect(await first.room.accept(sender(here, 'k-ed'), frame(typed), 4)).toBe(true);
    expect((await text())[0]).toHaveLength('Offer: AB'.length);
  });

  it('takes from an Editor what the room lost of another who is not back yet', async () => {
    const { editor, here, wake, leaves, text } = await offered();
    const typed = editor.types(TYPED);
    // Relayed, then lost with the room before it was stored: a peer's page holds it.
    leaves(here);
    const { room } = wake();
    expect(await room.accept(sender(socket('peer'), 'k-two'), frame(typed), 2)).toBe(true);
    // Its writer comes back, sends the same, and types on: still theirs.
    const back = sender(socket('back'), 'k-ed');
    expect(await room.accept(back, frame(typed), 3)).toBe(true);
    expect(await room.accept(back, frame(editor.types('.')), 4)).toBe(true);
    expect(await text()).toEqual([`Offer: ${TYPED}.`]);
  });

  it('takes the next change of a guest who signed in halfway, on the same page', async () => {
    const { editor, here, first, leaves, text } = await offered();
    leaves(here);
    const asAccount = sender(socket('account'), 'k-account');
    expect(await first.room.accept(asAccount, frame(editor.types(TYPED)), 2)).toBe(true);
    expect(await text()).toEqual([`Offer: ${TYPED}`]);
  });

  it('takes the changes of a session without an identity, one after another', async () => {
    const { first, stored } = await offered();
    const theirs = page(await stored(), 5555);
    const nobody = sender(socket('nobody'), null);
    expect(await first.room.accept(nobody, frame(theirs.types('A')), 2)).toBe(true);
    expect(await first.room.accept(nobody, frame(theirs.types('B')), 3)).toBe(true);
  });
});

describe('a room that gathers what it stores', () => {
  it('holds what was relayed and not stored yet to the same rule', async () => {
    const { editor, here, stored, wake, text } = await offered();
    const { room } = wake({ gathers: true });
    const before = await stored();
    const typed = editor.types('we ');
    expect(await room.accept(sender(here, 'k-ed'), frame(typed), 2)).toBe(true);
    expect(await room.accept(sender(here, 'k-ed'), frame(typed), 3)).toBe(true);
    const other = page(before, EDITOR).types('no');
    expect(await room.accept(sender(socket('two'), 'k-two'), frame(other), 4)).toBe(false);
    expect(await room.accept(sender(here, 'k-ed'), frame(editor.types('pay')), 5)).toBe(true);
    await room.storeGathered();
    expect(await text()).toEqual(['Offer: we pay']);
    room.forget();
  });

  it('takes again what it could not store', async () => {
    const { db, editor, here, wake, text } = await offered();
    const { room } = wake({ gathers: true });
    const typed = editor.types('yes');
    expect(await room.accept(sender(here, 'k-ed'), frame(typed), 2)).toBe(true);
    db.sql.prepare('ALTER TABLE text_document_updates RENAME TO away').run();
    await room.storeGathered();
    db.sql.prepare('ALTER TABLE away RENAME TO text_document_updates').run();
    expect(await room.accept(sender(here, 'k-ed'), frame(typed), 3)).toBe(true);
    await room.storeGathered();
    expect(await text()).toEqual(['Offer: yes']);
  });

  it('reads the tab again once anything else moved it', async () => {
    const { db, first, here, editor, stored } = await offered();
    // Written beside the room's knowing, as a restore writes a tab.
    const beside = page(await stored(), 7777).types('restored');
    await appendLiveTabUpdate(db.env, TEXT_DOCUMENT_LIVE_TAB, 't1', beside);
    await first.room.storeAndRelay('D', 't1', page(await stored(), 8888).types('made'));
    const forged = page(await stored(), 7777).comments('ada', 'k-ada');
    const commenter = sender(socket('commenter'), 'k-ada', 'participate');
    expect(await first.room.accept(commenter, frame(forged), 2)).toBe(false);
    expect(await first.room.accept(sender(here, 'k-ed'), frame(editor.types('.')), 3)).toBe(true);
  });

  it('counts whoever was heard as here where it is not told who is', async () => {
    const { here, editor, stored, wake } = await offered();
    const { room } = wake({ saysWhoIsHere: false });
    expect(await room.accept(sender(here, 'k-ed'), frame(editor.types('a')), 2)).toBe(true);
    const forged = page(await stored(), EDITOR).types('b');
    expect(await room.accept(sender(socket('two'), 'k-two'), frame(forged), 3)).toBe(false);
  });
});

describe('who an id is kept as', () => {
  it('makes nobody the owner of an id for sending what the room holds under it', async () => {
    const { db, stored, wake } = await offered();
    db.sql.prepare('DELETE FROM text_document_clients').run();
    const versions = new RoomLiveTabVersions({
      env: db.env,
      versioned: TEXT_DOCUMENT_VERSIONED,
      storedUpdates: stored,
      storeUpdate: async () => {},
    });
    const { room } = wake({
      stored: (place, update, author) => versions.stored(place, update, author),
    });
    const commenter = sender(socket('commenter'), 'k-ada', 'participate');
    const [held] = await stored();
    await room.accept(commenter, frame(held!), 2);
    const forged = page(await stored(), EDITOR).comments('ada', 'k-ada');
    expect(await room.accept(commenter, frame(forged), 3)).toBe(false);
  });

  it('names a writer first heard by the door once they write by the socket', async () => {
    const { db, first, stored } = await offered();
    const theirs = page(await stored(), 3333);
    const posted = { adderKey: 'k-two' };
    expect(await first.room.acceptPosted('D', 't1', theirs.types('A'), posted)).toBe('stored');
    const named = { ...sender(socket('two'), 'k-two'), author: { name: 'Two', color: '#0284c7' } };
    expect(await first.room.accept(named, frame(theirs.types('B')), 2)).toBe(true);
    const row = db.sql
      .prepare('SELECT author, name, color FROM text_document_clients WHERE client = 3333')
      .get();
    expect({ ...row }).toEqual({ author: 'k-two', name: 'Two', color: '#0284c7' });
  });
});

describe('the doors beside the socket', () => {
  it('holds a posted update to the same rule, the sender told by its answer', async () => {
    const { first, stored } = await offered();
    const forged = page(await stored(), EDITOR).comments('ada', 'k-ada');
    const posted = (level: AccessLevel, adderKey: string) =>
      first.room.acceptPosted('D', 't1', forged, { level, adderKey });
    expect(await posted('participate', 'k-ada')).toBe('id-taken');
    expect(await posted('edit', 'k-two')).toBe('id-taken');
    expect(await posted('edit', 'k-ed')).toBe('stored');
  });

  it('sees what the room stored of its own making', async () => {
    const { first, stored, text } = await offered();
    const made = page(await stored(), 6666).types('by the room');
    await first.room.storeAndRelay('D', 't1', made);
    const forged = page(await stored(), 6666).comments('ada', 'k-ada');
    const commenter = sender(socket('commenter'), 'k-ada', 'participate');
    expect(await first.room.accept(commenter, frame(forged), 2)).toBe(false);
    expect(await text()).toEqual(['Offer: by the room']);
  });
});

describe('every live tab kind on Yjs', () => {
  it('keeps whose each id is where its versions read who wrote', () => {
    expect(PDF_LIVE_TAB.writers).toBe(PDF_VERSION_TABLES.clients);
    expect(TEXT_DOCUMENT_LIVE_TAB.writers).toBe(TEXT_DOCUMENT_VERSIONED.tables.clients);
  });
});
