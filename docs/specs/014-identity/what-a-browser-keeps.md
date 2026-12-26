# What a browser keeps of an account

A browser may be shared, lent or lost, so an account that leaves it takes along what it left there.
Whoever sits there next sees none of it, and none of it reaches their account.

## Whose browser it is

- The browser notes whose data it keeps, under `livedoc:v2:browser-account`: an account's id, or its guest.
- Every settled session writes the note; it says whose the copies are and never signs anyone in.
- A guest who signs in or up keeps the choices made as a guest: they are the account's from then on.
- An account never takes over another's: the one before is forgotten first, also when its ending went unseen.
- An answer, a list or a setting of an account that has left is refused by every page still open from before.
- A page that cannot ask who is here acts as a guest over the account's settings: a change made there waits for the
  account, and is never sent under the guest's id.
- A workbench frame's storage is its session's person's.
  Where a browser shares that storage with LiveDoc itself, whoever is signed in there keeps theirs.
- A browser's guest, its documents in This Browser and its [collab key](../012-collaboration/participant-responses.md)
  belong to the browser, whoever signs in.

[kept-stamps]: ../035-pdf-documents/custom-stamps.md#where-they-are-kept

## When it forgets

One function forgets (`forgetAccount` in `apps/live/lib/forget-account.ts`), and every ending calls it:

- **Signing out**, from the account menu or Settings.
- **Deleting the account.**
- **Learning that the session is over**: a session read that says so, on opening the app or while it is open, or a
  refused token. It ended in another browser, expired or was revoked.

An api that cannot be reached is no ending, and neither is being offline: nothing is forgotten then.
The code that forgets loads with every page, about 2 KiB: code fetched only at the ending could fail to arrive then.
The landing page asks the server nothing, so it learns of an ending elsewhere only once the app itself was opened.

## What goes

- **Settings**, but for the machine's own below; they come back from the server when the person signs in again.
- **The recent documents**: the landing page's note of them and their pictures
  ([Returning visitor](../019-marketing/returning-visitor.md)).
- **Files kept of cloud documents** ([Blob store](../006-document/blob-store.md)).
- **Share grants**, so a protected link asks for its password again
  ([Share password](../013-workspace/share-password.md#password-cache)).
- **PDF form entries it remembered** ([Fields](../035-pdf-documents/fields.md#remembered-entries)) `(default)`.
- **The names of default folders** ([Default folders](../013-workspace/default-folders.md)) `(default)`.
- **Pages cut or copied from a PDF document**, which carry its name and share code `(default)`.
- **Each browser tab's own memory** of the Explorer place it came from, a document just deleted, recent errors and
  which answer to a running poll or card of an open estimate was its own: every tab forgets its own as it learns that
  the account has left.
  A page still open never gives that answer again for whoever is here next, who is asked afresh.

## What stays

- **The machine's settings**: Reduce Motion, the interface's sizes, and telemetry when it was off.
  Leaving never turns telemetry on.
- **How the app looks and which tools are in hand**: panels, pens, recent fonts and emoji, the avatar.
- **Documents in This Browser**, with the [stamps and drawn signatures kept beside them][kept-stamps], and the browser's
  guest, in [its cookie](auth-and-guest-access.md#the-guest-cookie) too.
- **Marks by a random id** that name nothing and open nothing, such as a document's zoom or a dismissed tip.
- **Unsent work**, below, under its maker's id.
- What the browser itself caches of pages and pictures, by its own rules.

A name the app stores something under that is in neither list fails `account-keepings.test.ts`.

## Unsent work

Work the server does not hold yet is never thrown away without a word.

- **Changes to a text document, a PDF document or a sheet** that its room has not confirmed stay, as their maker's.
  They are sent only when that account opens the document here again; another person is neither shown nor sending them.
  The same holds for what an open page is still settling after
  [a refusal](../006-document/kinds-outside-the-canvas.md#a-change-the-room-refuses): once its maker has left it is sent
  no more, and waits in their copy.
- **An unsent bug report**, its screenshot included, stays as its writer's.
- Two people's unsent work on one document lies side by side; neither replaces the other's.
- What a guest left is taken over by the account that signs in.
- **Deleting the account** deletes its unsent work here too: nobody can send it any more.

### Settings the server has not confirmed

- Signing out sends them first, for `UNSENT_PREFERENCES_WAIT_MS` at most `(default)`.
- When that fails, nothing is ended yet and the person is asked: "Sign Out Without Saving Settings?", with
  **Sign Out** and **Stay Signed In**.
- When the session had ended elsewhere they cannot be sent, and a notice says that they are lost.

## Settings from before the note

A browser that never noted whose it is may hold the settings of somebody who signed out.

- With the signed-in hint set, they are the signed-in account's, and go with it when its session has ended.
- Without it, the stamp identity, the personal dictionary, the documents hidden from Recent and the choice of emails go;
  a guest's own come back from the server.
- Settings a guest has not had confirmed stay whole.
- Unsent changes to a document from before the note name nobody, so they are treated as a guest's: the next account to
  open that document here takes them over, rather than anybody's work being thrown away.

## Observability

- `[account] forgotten deleted=<true|false> settings-lost=<true|false>`: an account was forgotten here.
- `[account] unsent-changes-unforgotten`: a deleted account's unsent changes could not be reached.
- `[auth] settings_unsent dropped=<true|false>`: signing out found settings it could not send.
- `[preferences] write-refused reason=account-left`: a page still open tried to save an account's settings.
