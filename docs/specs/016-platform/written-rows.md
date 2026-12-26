# Written rows

Cloudflare asks one dollar for every million rows written, in D1 and in a room's SQLite alike.
An index, a key-value `put` and a `setAlarm` each count as a row.
Every row docs.nu writes is charged to somebody, and everybody has a ceiling for the day.
What a room costs beside its rows, its time awake and the frames sent to it, is counted in rows as well.
The numbers live in `apps/api/src/written-rows/ceilings.ts`.

## Vocabulary

- **Written rows**: what the database itself says it wrote, indexes included.
- **Payer**: whom a row is charged to.
- **Group**: which ceilings a payer falls under: `guest`, `new-account`, `account`, `operator` or `house`.
- **Ceiling**: the most rows a payer or a group may write in one UTC day.
- **Mark**: a number of rows of all of docs.nu in a day, past which a group writes no more.
- **Time awake**: how long a room stays in memory because something in it waits.
- **Frame**: one message a page sends over its connection to a room.
- **Growth**: the bytes a room holds more than it did, as its own database says it.
- **Paused**: what a payer is once a ceiling or mark refused it, until the next UTC midnight.

## Who pays

- A guest pays by network (`clientDayNetwork`: an IPv4 `/24`, an IPv6 `/48`), whatever guest ids it holds.
- A home or a free tunnel often holds a whole IPv6 `/48`, so anything narrower would be many networks for one stranger.
- A person signed in, an API token and a workbench session pay by the account.
- An account younger than 7 days is a `new-account`.
- The owner of the Bug Tracker (`BUG_REPORT_DOCUMENT_ID`) is the `operator`, whom no ceiling stops.
- The scheduled jobs and the webhooks are the `house`, whom no ceiling stops.
- The end of a room ticket is the house's too, used or not. Whoever asked for it paid as it was made, and the network he
  joins from may be past its grace.
- Whoever sends the change pays, never the document's owner.
- A room's after-work (its outbox, its notices) is charged to whoever wrote in it last.
- A payer is named by a salted hash, so no address or account id is stored for counting.

## Ceilings

| What                            | Rows a day | Dollars |
| ------------------------------- | ---------- | ------- |
| One guest network               | 1 million  | 1       |
| One new account                 | 1 million  | 1       |
| One older account               | 2 million  | 2       |
| All guests together             | 10 million | 10      |
| All new accounts together       | 10 million | 10      |
| Mark: guests stop               | 15 million | 15      |
| Mark: new accounts stop         | 25 million | 25      |
| Mark: every other account stops | 40 million | 40      |

- A ceiling is met when a change would pass it, so a payer stays at or under it.
- The fuller the day, the smaller one payer's share of it. Once half of his group's day is written, his ceiling is a
  quarter of the one above; once three quarters are, a tenth. What he wrote before counts.
- So it takes 40 networks to use up all guests' day, 40 new accounts to use up theirs, and 80 older accounts to reach
  the last mark, each writing all it may.
- A quarter and a tenth still hold a person's day: 100,000 rows are twice what all of docs.nu writes in a normal one.
- The marks are of everything docs.nu writes in a day, the operator's and the house's rows included.
- The most a day costs is 40 dollars, and beside it what the operator writes himself, the house's own work, the grace
  below and the changes already under way as a mark is met.
- What this bounds is rows, [time awake](#time-awake), [frames](#frames) and [what a room keeps](#what-a-room-keeps).
  Requests and reads are priced apart, and the bytes of D1 and of files have [ceilings of their own](./kept-bytes.md).

### Why these numbers

- A normal day of all of docs.nu writes some 50,000 rows, its busiest of a month 513,000 in one room.
- A person who types for an hour costs some 27,000 rows ([What a room gathers](#what-a-room-gathers)), time awake
  included: a network's ceiling is 37 such hours.
- One who moves a pointer for an hour without a stop costs some 1,100.
- A team of ten who type four hours each in one document on one network costs 820,000.
- The largest sheet of a Plan document (`SHEET_CELLS_MAX`) writes 100,000 rows as it is imported.
- A document at its limit of cells (`DOCUMENT_CELLS_MAX`) writes 400,000.
- A spreadsheet of more than 450,000 cells (a guest's) or 900,000 (an account's) is imported over several days; what
  is left goes in the next day.

## Counting

- The measure is the database's own: `rows_written` in D1's answers and `rowsWritten` of a room's statements.
- Each key-value `put` and `delete` of a room, and each alarm set or taken away, counts as one row.
- D1 is counted in the one binding every module writes through (`apps/api/src/written-rows/metered-d1.ts`).
- A room is counted in the one storage it works with (`meteredStorage` in `apps/api/src/written-rows/room-rows.ts`).
- Who pays travels with the work itself (`AsyncLocalStorage`), through every await, queue and timer it starts.
- A route, a table or a statement that comes later is therefore counted as it is written.
- The worker names the payer in every call to a room, and a room in its calls to other rooms.
- A session, or a call to a room, that names no payer is charged to one shared guest.

### Weighing

- A change is weighed before it runs and holds that many rows of its payer's.
- It gets all of them or is refused whole, so two changes never share the last rows.
- Its weight is 50 rows, 5 for each object in its JSON and one for each 400 bytes; a short body is weighed by its length.
- A brace inside a text is no object, and a tab is one row whatever is drawn on it.
- A change that weighs more than its payer's whole day is refused with `413`, and nothing is held for it.
- A payer's changes hold 250,000 rows at once at most, five of the largest writes of a sheet; a heavier one holds that.
- A copy of a document or a sheet is weighed by what it copies, since it is asked for in a few bytes. Its rows are
  known, so it may hold them all.
- What was held and not written is given back as soon as the change is answered, whatever the answer. What its
  background work writes is counted once that has ended.
- **Only written rows close a day.** Where rows that are merely held stand in the way, the answer is a minute, not
  midnight.

### In a room

- A room holds 1,000 rows in advance for each payer who changes something, so a frame is judged without waiting.
- The first change of a payer since the room woke waits for the counter's answer; those behind it wait with it, in order.
- It asks for more once they run out, and tells the counter the difference after 2 quiet seconds.
- 200 rows or more beyond what it holds are told at once.
- With 10,000 rows not yet counted, the next change in that room waits until they are.
- A paused session's changes are not stored or relayed; the room answers each with `writes-paused` and the moment.
- An answer to a poll is such a change, since the room stores it.
- Its pointer, selection and presence still reach the others; its selection is not stored, and its baton stays put.
- A refusal holds until the moment it names, for a day never has more room later on.
- It is kept on the payer's sessions, which outlive the room's sleep: a room forgets everything else it was told.
- The first change taken after that moment has the room say so to all his pages in it (`writes-paused`, until 0), and
  they send what they kept.

### What a room gathers

- A text document's and a PDF's updates from Editors are relayed at once and stored together, 400 ms after the first.
- They land as one merged row, with one round of what follows it: who wrote, the last edit, the room's own records.
- Whose a page's client id is ([Whose id a change is under](../006-document/kinds-outside-the-canvas.md#whose-id)) is
  one row, written once a page, before its first update is relayed.
- Each is confirmed to its sender only once that row has landed; what could not be stored is confirmed to nobody.
- A page sends again what was not confirmed, so a room that stops within those 400 ms loses nothing.
- Everything that reads or writes the document's content first has the gathered stored, a request of the api included.
- Anyone else's update is judged against the whole state, so it is stored as it comes, after the gathered.
- An update that changes nothing is confirmed and neither stored nor relayed.
- Gathered updates of 256 KiB together are stored at once.
- A selection is stored the same way: the last one within 400 ms.
- The order of ops is stored 64 ahead while they flow, and exactly after 2 quiet seconds.
- An alarm is set only when it has to come sooner; one that comes early finds nothing due and sets the next.

| A minute of ordinary typing (200 characters, 40 words) | Rows  | Confirmed after |
| ------------------------------------------------------ | ----- | --------------- |
| Every update stored by itself                          | 2,000 | 19 ms           |
| Gathered                                               | 600   | 229 ms          |
| Gathered, and the outbox queued once                   | 330   | 226 ms          |

### Time awake

- A room in which nothing waits costs nothing, also in the seconds before Cloudflare puts it to sleep.
- A timer, a request that is not answered yet, and a socket the room took to itself each keep it awake: 1.6 rows a second.
- It is counted as 2 rows a second, the room's calls to the counter included, for whoever is worked for.
- All timers of a room go through `RoomRows.after`, which charges the time nobody pays for yet.
- A room has one quiet moment, 2 seconds after the last thing that happened; what it left for later is done then.
- A request is charged for the time it takes (`RoomRows.serve`), so a slow answer of the AI or the web is paid for.
- A paused payer's spreadsheet fetches no page of the web: it is one of his own choice, and may be slow on purpose.
- What the room answers with a Response is asked by `fetch` (`apps/api/src/document-room/room-door.ts`). Asked by RPC,
  the call lasts until the visitor has read the answer to its end.
- The worker takes a body in whole before it asks a room, since a worker is not charged for waiting.
- A full room never takes the socket it turns away; the worker does, and closes it.
- Whatever waits by the clock in the api is named in `apps/api/src/written-rows/what-waits.test.ts`, with who pays.

Two designs for what a room leaves for later were weighed:

| Design    | It costs                                                     | Verdict                      |
| --------- | ------------------------------------------------------------ | ---------------------------- |
| An alarm  | A row each time it is set, and what is held has to be stored | Fits what is due hours ahead |
| One timer | 4 rows for the 2 seconds after the last change               | Taken                        |

### Frames

- Cloudflare asks for a request for every 20 frames, whatever the room makes of them. 100 frames are counted as a row.
- `hello`, `identity` and `sync` count for 100 each: the room answers them with all it holds.
- A connection pays for its first 1,000 frames as it opens, and for each next 1,000 as they are used up.
- The count stands in the socket's attachment, which is free to write and outlives the room's sleep.
- Frames that change nothing go on past a ceiling, within the grace.
- Past the grace the room closes that payer's connections (`1013`), and he opens none until the day ends.
- A socket the room closed lives on until its other side closes it too, and what it sends is dropped.
- After 1,000 such frames the room stores all that waits and starts anew, which ends every connection it has. The pages
  join again and catch up.
- A page's keepalive is answered by Cloudflare itself, which does not charge for it.

### What a room keeps

- A room's bytes cost money every month, 0.20 dollars for a GB. 400 of them cost in a year what a written row costs
  once, so a room's growth is counted as rows, 400 bytes each (`KEPT_BYTES_PER_ROW`).
- So the rooms of one guest network grow by 400 MB a day at most, those of all guests together by 4 GB.
- A room asks its database for its size after it wrote, once for all that is written in one go (`RoomRows`).
- What goes makes room again: only what takes a room past the most it held since it woke is counted.
- An update of a text document or a PDF is a row or two, whatever its size. Its bytes are reserved before the room takes
  it, so one that does not fit in the day is refused whole.
- A room's own empty tables are 0.7 MB and nobody's. How many documents a person makes has a ceiling of its own
  ([kept-bytes.md](./kept-bytes.md)).
- A cell holds some 70 bytes with its place in the index, so it counts for a fifth of a row beside those it writes.

### The counter

- `WrittenRowsLedger` is a Durable Object for each payer, and one more, `everyone`, for the groups and the marks.
- One writer each, so two requests at the same moment are answered one after the other.
- A payer's counter borrows rows from everyone's, up to 2,000 ahead of need. It gives back all beyond that at once, and
  the rest after 2 quiet seconds.
- It tells everyone's what was written at once when that is over 2,000 rows, else as it rests.
- It keeps its count of written rows in memory and stores a number 5,000 ahead of it, so 5,000 rows are counted for one
  written.
- One that loses its memory goes on from the stored number, which is never too low.

Two designs were weighed:

| Design                            | A change costs                                        | Verdict                                        |
| --------------------------------- | ----------------------------------------------------- | ---------------------------------------------- |
| A table in D1, as the emails' own | 2 more writes of 3 rows in the one database, and wait | Fits rare things; here it is a bill of its own |
| A counter object for each payer   | 2 small calls, and a row for every 5,000 counted      | Taken                                          |

- Cloudflare's rate limiter counts each location by itself, forgets after a minute and knows no weight.

### When the counter cannot be asked

- Guests and new accounts wait 30 seconds and try again: an outage must not open what the ceilings close.
- Older accounts and the operator go on uncounted, logged as `[written-rows] ledger.unreached`.
- A host without the `WRITTEN_ROWS_LEDGER` binding counts nothing and stops nobody.

## What one cell costs

- A cell is a row and an entry of its index: 2 rows new, 1 row written over.
- A change queues its tab for the database once, however many cells it writes: the queue's triggers leave a key that
  is waiting as it is, and queue it anew only once a drain has read it.
- Queued again by every cell, the same cell would write 5 rows new and 4 written over.
- A card writes 4 rows new, and its share of the outbox's drain.
- A table without a row id would save the index entry of a cell. It means writing every stored cell again, which is
  not worth it while a day of docs.nu writes 50,000 rows.

## What goes on

- Every read, and so opening, searching and exporting.
- Every `DELETE`.
- Signing in, room tickets, reports, declining an invite and signing a PDF, all named in
  `apps/api/src/written-rows/going-on.ts`.
- Opening a connection to a room, and the frames over it that change nothing.
- These have a grace of 200,000 rows a payer and 1 million a group beyond the ceilings, and stop at its end.
- A read past the grace is still answered; its own bookkeeping (an open, a visit) is left out.
- The visit counter is left out from the ceiling on, and never answered with an error.
- A route named nowhere stops with the rest.

## What a person reads

- The api answers `429 writes_paused` with `message`, `until`, `Retry-After` and `X-Livedoc-Writes-Paused-Until`.
- The editor says once, wherever it happens, that saving is paused, why, until when, and what still works.
- The canvas's banner and an office document's save status go on saying it.
- The page keeps every change and sends it when changes are taken again; a text document's and a PDF's also in the
  browser's local copy, so they outlive the page.
- It tries again every 5 minutes, and within a minute after the pause ends, each page at a moment of its own.
- A pause of under 2 minutes is not said; the save shows as one that is tried again.

## Webber hears of it

- The operator gets an email the moment a ceiling or mark is met, once a day for each of them.
- The first comes earlier: when all of docs.nu passes 5 million rows in a day, before anybody is stopped.
- It goes the way of a worker issue's email ([Worker issues](worker-issues.md#the-email)), to the Bug Tracker's owner.
- One that did not go is tried again at the next refusal, 5 minutes later at the earliest.
- `[written-rows] ceiling-met` is logged as an error, so Workers Issues reports it too.
- Minis.gg watches the cost of the whole Cloudflare account besides, once a night.

## The last line

- Cloudflare can stop Durable Objects at an amount for the billing period, for the whole account.
- It comes late, does not cover D1, and stops every Durable Object of the account, those of Minis.gg too.
- So it is the last line behind these ceilings, never the first: reached, both products are down.
- Its amount is 50 dollars a month, with an email alert at 5 `(default)`.
- A normal month of the whole account stays within what the plan includes, but for some 0.25 dollars of requests.
- The operator sets it in Cloudflare's billing page; nothing here reads it.

## Limits by the minute

- Every limit that goes by a guest's id has one for his network beside it, as new ids cost nothing
  (`apps/api/src/caller-limit.ts`).
- The network is the narrower one here (`clientNetwork`, an IPv6 `/56`): a mobile provider seats many people in a `/48`.
- A network may make 3,000 changes, and as many reads of a kind, in a minute; 120 where the worker fetches elsewhere.

## Share roles

- An Editor's and a Participant's changes are charged to them and paused with them, whoever owns the document.
- A Viewer changes nothing and is never paused; the others in a room go on while one of them is paused.
