# Kept bytes

Everything LiveDoc knows about everybody lies in one D1 database, and Cloudflare lets it hold 10 GB and no more.
Full, every write fails for everybody: no sign-in, no new document, no share link.
So what one person, one network and all guests together keep has a ceiling in bytes, and the database keeps room.
The numbers live in `apps/api/src/kept-bytes/kept-limits.ts`; what is written in a day, in rows, has ceilings of its
own.

## Vocabulary

- **Kept bytes**: what a person's rows cost now, less what they deleted.
- **Store**: where bytes are kept: `database` is D1, `files` the object storage behind blobs and images, `rooms` the
  database each document has of its own.
- **Large addition**: one of more than `SMALL_BYTES`; any other is **small**.
- **Asked** and **told**: a row that is refused past a ceiling, and one that is counted and never refused.
- **Mark**: a share of the 10 GB at which something changes, or the operator hears of it.

## The ceilings

| What                                   | Database | Files                      | Rooms  |
| -------------------------------------- | -------- | -------------------------- | ------ |
| One guest keeps                        | 10 MB    | `FILE_MAX_BYTES_PER_GUEST` | 200 MB |
| One account keeps                      | 100 MB   | `FILE_MAX_BYTES_PER_OWNER` | 10 GB  |
| The guests of one network add in a day | 20 MB    | 500 MB                     | 500 MB |
| All guests add in a day                | 200 MB   | 3 GB                       | 5 GB   |
| All accounts under a week add in a day | 500 MB   | 20 GB                      | 20 GB  |

- They were chosen from what people keep `(default)`: in December 2026 the largest account kept 4 MB, the largest
  guest under 20 KB, and the whole database 9 MB.
- A day is a UTC day, and what is deleted in it makes room in it again. A file deleted from storage does not.
- **A small addition may go to twice every ceiling**, so a rename, a share or a new empty document still works for
  someone whose storage is full.
- A guest's network is `clientDayNetwork`, an IPv6 address by its /48, so new guest ids and new addresses of one
  home share one day.
- Where nobody can sign in, a guest has an account's ceiling and no ceiling by the day.

## Counted by the database

- **Triggers count every row in the statement that writes it**, so no route can leave a table out, and two requests at
  the same moment cannot pass a ceiling together.
- `apps/api/src/kept-bytes/kept-tables.ts` is the one list of what each table counts; the triggers are written from it.
- A row costs its text and `ROW_OVERHEAD_BYTES` for its ids and indexes.
- A row of a document (a share link, a grant) is on the document's owner's account.
- The other way was a sum over a person's rows in each insert. It needs every author of an insert to think of it, and
  it reads all rows of a person for each write.
- Counting writes one row more for an account's row, and three more for a guest's.

### Every table has an answer

- Each table of D1 is either counted, or says in the list what else bounds it.
- `kept-tables.test.ts` fails for a table without an answer, and for one whose triggers were lost as it was rebuilt.
- `scripts/kept-migration.ts` writes the migration that brings the triggers up to the list.

### What a room tells

- A document's room tells D1 its words, comments, cards, images and files by the unit, and counts each unit as one row
  (`kept_units`).
- Words, comments and cards are asked for: a unit that does not fit leaves D1 as it was, and the document is safe in
  its room.
- Images and files in use are told: one that nothing says is in use would be swept.

## Rooms

Each document's content lies in its room, a database of its own, whose bytes cost money by the month.

- A room tells its size with its summary, in steps of 256 KB, and it counts for the document's owner.
- **A new document and a copy are asked for whole**, by the size of their content, before they are listed: a copy is a
  request of a few bytes that keeps as much as its source.
- **What is open grows, and no ceiling of bytes refuses it**: it is told. Past the ceiling the owner makes no further
  document until something goes. How much his rooms grow in a day has its end in
  [written rows](./written-rows.md#what-a-room-keeps).

## Copies

A copy adds its words to the search index, five times their length with the index of their trigrams.
What stops copies from filling it is **the ceiling of the person who makes them**.
Once a person's words no longer fit, those of the documents longest unsaved make way, and those documents are found by
their name until they are written again (`clearOldestSearchTexts`).

- **Words indexed only once a copy differs from its source** was not chosen: a copy of somebody else's document would
  not be found at all, for its source is not the person's.
- **Each distinct text indexed once, by its hash** was not chosen: one changed letter in each copy is a new text, so
  the ceiling is needed all the same, and every search would join through the hash and every delete count its users.

## Large bodies

- A slide deck, a type catalogue and all other content lie in the document's room, not in D1.
- **Shape libraries and custom themes stay in D1** `(default)`: they are listed with their contents in one read, the
  ceilings bound them, and nobody kept one in December 2026. In object storage each list would cost a read for each
  library, and each save two writes that can part ways.

## Becoming an account

What a guest keeps passes to the account whatever the account's ceilings, in the one batch that moves it, and counts
for no day: it was counted as it came.

## What a read writes

A read writes a little by the way: when somebody last looked, what they opened.
It counts as any other row, for a guest's network too, which is written down before the first of them
(`apps/api/src/kept-bytes/read-writes.ts`).
A row there is no room for is left out, and the read is answered: reading always goes on.

## A database that fills

The size comes with every answer of D1, and the scheduled run looks at it each minute.

| Past                       | What stops                          | What goes on                                           |
| -------------------------- | ----------------------------------- | ------------------------------------------------------ |
| `CLOSED_TO_GUESTS_SHARE`   | Large additions of guests           | Everything else                                        |
| `CLOSED_TO_EVERYONE_SHARE` | Large additions, whoever makes them | Signing in, saving, sharing, deleting, small additions |

## Webber hears of it

- An email to the operator when the size passes a mark (`SIZE_MARKS`), the first at 5 percent, each once on the way up.
- And once for a day that adds more than 50 MB and five times the busiest of the seven days before it.
- `database_sizes` keeps a row a day, for 90 days.
- To look closer: `kept_owners` by `bytes`, and the rows of `mail_allowance` whose bucket starts with `kept:`.

## What a person reads

A write there is no room for is `403 storage_full` with a `reason` and a `message` that says what is full and what
can be done; the editor shows it as a toast whichever request met it.

| `reason`   | What is full                           | What the person can do                     |
| ---------- | -------------------------------------- | ------------------------------------------ |
| `yours`    | Their own ceiling                      | Delete something, or sign in for more room |
| `network`  | The day of the guests of their network | Sign in, or try again tomorrow             |
| `crowd`    | The day of all guests, or new accounts | Sign in, or try again tomorrow             |
| `everyone` | The database, past a mark              | Wait; saving goes on                       |

- What an Editor's or a Participant's change adds counts for the document's owner; a Viewer adds only their own visit.
- A visit through a share link is never refused for it: the document opens, and only its line under Shared with you is
  left out.

## Privacy

- A guest's network is kept as a hash for two days.
- Nothing of what is counted names a document's contents.

## Observability

- `[kept-bytes] refused reason=<reason> guest=<bool> path=<path>`: a write there was no room for.
- `[kept-bytes] read_write_left_out reason=<reason>`: a read's own row there was no room for.
- `[kept-bytes] unit_refused id=<document> units=<units>`: what a room could not tell.
- `[kept-bytes] search_cleared document=<id> units=<n>`: older words made way.
- `[kept-bytes] limits_set store=<store> closed_to=<whom>`: the ceilings or a closing changed.
- `[kept-bytes] database_size bytes=<n> grown=<n> mark=<share>`: the size moved.
